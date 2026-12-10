//! Sponsor-funded prizes for open-source work: the Solana counterpart of
//! `contracts/evm/src/PrizeVault.sol`. A separate program from `slop-escrow`; it shares no state
//! with it.
//!
//! One Config holds four pairwise distinct keys: the registrar (allows mints, freezes, proposes
//! rotations), the identity authority (binds wallets), the split signer (attests splits and
//! picks) and the fee recipient, which never changes. The registrar proposes a replacement for
//! itself, the identity authority or the split signer; each takes effect `ROTATION_DELAY` after
//! it is proposed. Anyone executes an identity authority or split signer rotation; a registrar
//! transfer must be accepted by the new registrar.
use anchor_lang::prelude::*;
use anchor_spl::token_interface::Mint;

pub mod errors;
pub mod events;
pub mod math;
pub mod state;
pub mod token_policy;

pub use errors::PrizeError;
pub(crate) use errors::PrizeError as EscrowError;
use events::*;
use math::add_i64;
use state::*;
use token_policy::admitted_mint;

declare_id!("Cvp9JyLxb6SS4CNiMn389QxAJnGo9a2GB2oo5z5cwTej");

/// A proposed key takes effect this long after it is proposed.
pub const ROTATION_DELAY: i64 = 7 * 86_400;
/// Shortest time between a prize's window end and its payout deadline.
pub const MIN_PAYOUT_PERIOD: i64 = 14 * 86_400;
/// Longest time between a prize's window end and its payout deadline.
pub const MAX_PAYOUT_PERIOD: i64 = 90 * 86_400;
/// Longest binding delay `initialize_config` accepts.
pub const MAX_BINDING_DELAY: i64 = MIN_PAYOUT_PERIOD;

#[program]
pub mod slop_prize {
    use super::*;

    /// Writes the four keys, the network domain and the binding delay once. Only the program's
    /// upgrade authority can sign it, so it must run before the upgrade authority is removed.
    /// The four keys must be non-zero and pairwise distinct; the binding delay 0 to 14 days.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        registrar: Pubkey,
        identity_authority: Pubkey,
        split_signer: Pubkey,
        fee_recipient: Pubkey,
        network: [u8; 32],
        binding_delay: i64,
    ) -> Result<()> {
        let keys = [registrar, identity_authority, split_signer, fee_recipient];
        require!(
            keys.iter().all(|k| *k != Pubkey::default())
                && (0..4).all(|i| ((i + 1)..4).all(|j| keys[i] != keys[j])),
            PrizeError::InvalidKey
        );
        require!(
            (0..=MAX_BINDING_DELAY).contains(&binding_delay),
            PrizeError::InvalidDelay
        );
        let c = &mut ctx.accounts.config;
        c.registrar = registrar;
        c.identity_authority = identity_authority;
        c.split_signer = split_signer;
        c.fee_recipient = fee_recipient;
        c.network = network;
        c.binding_delay = binding_delay;
        c.frozen = false;
        c.pending_registrar = Pubkey::default();
        c.pending_identity_authority = Pubkey::default();
        c.pending_split_signer = Pubkey::default();
        c.registrar_at = 0;
        c.identity_authority_at = 0;
        c.split_signer_at = 0;
        c.bump = ctx.bumps.config;
        emit!(ConfigInitialized {
            registrar,
            identity_authority,
            split_signer,
            fee_recipient,
            network,
            binding_delay
        });
        Ok(())
    }

    /// The registrar allows or disallows a mint for new prizes. The mint must pass the token
    /// policy. Existing prizes are unaffected.
    pub fn set_allowed_mint(ctx: Context<SetAllowedMint>, allowed: bool) -> Result<()> {
        let a = &mut ctx.accounts.allowed_mint;
        a.mint = ctx.accounts.mint.key();
        a.allowed = allowed;
        a.bump = ctx.bumps.allowed_mint;
        emit!(MintAllowed {
            mint: a.mint,
            allowed
        });
        Ok(())
    }

    /// The registrar freezes bindings, split proposals and commits, picks and payments.
    pub fn freeze(ctx: Context<RegistrarOnly>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        require!(!c.frozen, PrizeError::Frozen);
        c.frozen = true;
        emit!(ProgramFrozen {});
        Ok(())
    }

    /// The registrar lifts a freeze, only once no identity authority or split signer rotation
    /// is pending.
    pub fn unfreeze(ctx: Context<RegistrarOnly>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        require!(c.frozen, PrizeError::NotFrozen);
        require!(
            c.pending_identity_authority == Pubkey::default()
                && c.pending_split_signer == Pubkey::default(),
            PrizeError::RotationPending
        );
        c.frozen = false;
        emit!(ProgramUnfrozen {});
        Ok(())
    }

    /// The registrar proposes its successor, distinct from every key and pending key. One
    /// proposal at a time.
    pub fn propose_registrar(ctx: Context<RegistrarOnly>, next: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        require!(distinct_key(c, &next), PrizeError::InvalidKey);
        require!(
            c.pending_registrar == Pubkey::default(),
            PrizeError::RotationPending
        );
        let effective_at = add_i64(Clock::get()?.unix_timestamp, ROTATION_DELAY)?;
        c.pending_registrar = next;
        c.registrar_at = effective_at;
        emit!(RegistrarTransferProposed {
            current: c.registrar,
            proposed: next,
            effective_at
        });
        Ok(())
    }

    /// The registrar withdraws its pending successor.
    pub fn cancel_registrar(ctx: Context<RegistrarOnly>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let proposed = c.pending_registrar;
        require!(proposed != Pubkey::default(), PrizeError::NoRotationPending);
        c.pending_registrar = Pubkey::default();
        c.registrar_at = 0;
        emit!(RegistrarTransferCancelled { proposed });
        Ok(())
    }

    /// The proposed registrar takes over, signing itself, once the delay has passed.
    pub fn accept_registrar(ctx: Context<AcceptRegistrar>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let next = c.pending_registrar;
        require!(
            next != Pubkey::default() && ctx.accounts.next.key() == next,
            PrizeError::Unauthorized
        );
        require!(
            Clock::get()?.unix_timestamp >= c.registrar_at,
            PrizeError::RotationNotReady
        );
        let previous = c.registrar;
        c.registrar = next;
        c.pending_registrar = Pubkey::default();
        c.registrar_at = 0;
        emit!(RegistrarTransferred { previous, next });
        Ok(())
    }

    /// The registrar proposes a new identity authority, distinct from every key and pending
    /// key. One proposal at a time.
    pub fn propose_identity_authority(ctx: Context<RegistrarOnly>, next: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        require!(distinct_key(c, &next), PrizeError::InvalidKey);
        require!(
            c.pending_identity_authority == Pubkey::default(),
            PrizeError::RotationPending
        );
        let effective_at = add_i64(Clock::get()?.unix_timestamp, ROTATION_DELAY)?;
        c.pending_identity_authority = next;
        c.identity_authority_at = effective_at;
        emit!(IdentityAuthorityRotationProposed {
            current: c.identity_authority,
            proposed: next,
            effective_at
        });
        Ok(())
    }

    /// The registrar withdraws its pending identity authority.
    pub fn cancel_identity_authority(ctx: Context<RegistrarOnly>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let proposed = c.pending_identity_authority;
        require!(proposed != Pubkey::default(), PrizeError::NoRotationPending);
        c.pending_identity_authority = Pubkey::default();
        c.identity_authority_at = 0;
        emit!(IdentityAuthorityRotationCancelled { proposed });
        Ok(())
    }

    /// Anyone executes a pending identity authority rotation once its delay has passed.
    pub fn execute_identity_authority(ctx: Context<ExecuteRotation>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let next = c.pending_identity_authority;
        require!(next != Pubkey::default(), PrizeError::NoRotationPending);
        require!(
            Clock::get()?.unix_timestamp >= c.identity_authority_at,
            PrizeError::RotationNotReady
        );
        let previous = c.identity_authority;
        c.identity_authority = next;
        c.pending_identity_authority = Pubkey::default();
        c.identity_authority_at = 0;
        emit!(IdentityAuthorityRotated { previous, next });
        Ok(())
    }

    /// The registrar proposes a new split signer, distinct from every key and pending key. One
    /// proposal at a time.
    pub fn propose_split_signer(ctx: Context<RegistrarOnly>, next: Pubkey) -> Result<()> {
        let c = &mut ctx.accounts.config;
        require!(distinct_key(c, &next), PrizeError::InvalidKey);
        require!(
            c.pending_split_signer == Pubkey::default(),
            PrizeError::RotationPending
        );
        let effective_at = add_i64(Clock::get()?.unix_timestamp, ROTATION_DELAY)?;
        c.pending_split_signer = next;
        c.split_signer_at = effective_at;
        emit!(SplitSignerRotationProposed {
            current: c.split_signer,
            proposed: next,
            effective_at
        });
        Ok(())
    }

    /// The registrar withdraws its pending split signer.
    pub fn cancel_split_signer(ctx: Context<RegistrarOnly>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let proposed = c.pending_split_signer;
        require!(proposed != Pubkey::default(), PrizeError::NoRotationPending);
        c.pending_split_signer = Pubkey::default();
        c.split_signer_at = 0;
        emit!(SplitSignerRotationCancelled { proposed });
        Ok(())
    }

    /// Anyone executes a pending split signer rotation once its delay has passed.
    pub fn execute_split_signer(ctx: Context<ExecuteRotation>) -> Result<()> {
        let c = &mut ctx.accounts.config;
        let next = c.pending_split_signer;
        require!(next != Pubkey::default(), PrizeError::NoRotationPending);
        require!(
            Clock::get()?.unix_timestamp >= c.split_signer_at,
            PrizeError::RotationNotReady
        );
        let previous = c.split_signer;
        c.split_signer = next;
        c.pending_split_signer = Pubkey::default();
        c.split_signer_at = 0;
        emit!(SplitSignerRotated { previous, next });
        Ok(())
    }
}

/// Whether `next` may become a Config key: non-zero and equal to no key or pending key.
fn distinct_key(c: &Config, next: &Pubkey) -> bool {
    *next != Pubkey::default()
        && [
            c.registrar,
            c.identity_authority,
            c.split_signer,
            c.fee_recipient,
            c.pending_registrar,
            c.pending_identity_authority,
            c.pending_split_signer,
        ]
        .iter()
        .all(|k| k != next)
}

/// Accounts of `initialize_config`. The signer must be the program's upgrade authority.
#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init,payer=authority,space=8+Config::INIT_SPACE,seeds=[b"config"],bump)]
    pub config: Account<'info, Config>,
    #[account(constraint=program.programdata_address()?==Some(program_data.key()) @ PrizeError::NotUpgradeAuthority)]
    pub program: Program<'info, crate::program::SlopPrize>,
    #[account(constraint=program_data.upgrade_authority_address==Some(authority.key()) @ PrizeError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `set_allowed_mint`. `payer` pays the AllowedMint rent the first time.
#[derive(Accounts)]
pub struct SetAllowedMint<'info> {
    pub registrar: Signer<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump,has_one=registrar @ PrizeError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(constraint=admitted_mint(&mint.to_account_info())?)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(init_if_needed,payer=payer,space=8+AllowedMint::INIT_SPACE,seeds=[b"mint",mint.key().as_ref()],bump)]
    pub allowed_mint: Account<'info, AllowedMint>,
    pub system_program: Program<'info, System>,
}

/// Accounts of every registrar-only Config instruction.
#[derive(Accounts)]
pub struct RegistrarOnly<'info> {
    pub registrar: Signer<'info>,
    #[account(mut,seeds=[b"config"],bump=config.bump,has_one=registrar @ PrizeError::Unauthorized)]
    pub config: Account<'info, Config>,
}

/// Accounts of `accept_registrar`. `next` must be the pending registrar.
#[derive(Accounts)]
pub struct AcceptRegistrar<'info> {
    pub next: Signer<'info>,
    #[account(mut,seeds=[b"config"],bump=config.bump)]
    pub config: Account<'info, Config>,
}

/// Accounts of the two permissionless rotation executions.
#[derive(Accounts)]
pub struct ExecuteRotation<'info> {
    #[account(mut,seeds=[b"config"],bump=config.bump)]
    pub config: Account<'info, Config>,
}
