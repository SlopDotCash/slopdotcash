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
use anchor_spl::token_interface::{
    self as token, Mint, TokenAccount, TokenInterface, TransferChecked,
};

pub mod errors;
pub mod events;
pub mod math;
pub mod merkle;
pub mod state;
pub mod token_policy;

pub use errors::PrizeError;
pub(crate) use errors::PrizeError as EscrowError;
use events::*;
use math::{add, add_i64, fee_for, held, sub, withdrawable_now};
use state::*;
use token_policy::{admitted_mint, admitted_token_account};

declare_id!("Cvp9JyLxb6SS4CNiMn389QxAJnGo9a2GB2oo5z5cwTej");

/// A proposed key takes effect this long after it is proposed.
pub const ROTATION_DELAY: i64 = 7 * 86_400;
/// Shortest time between a prize's window end and its payout deadline.
pub const MIN_PAYOUT_PERIOD: i64 = 14 * 86_400;
/// Longest time between a prize's window end and its payout deadline.
pub const MAX_PAYOUT_PERIOD: i64 = 90 * 86_400;
/// Longest binding delay `initialize_config` accepts.
pub const MAX_BINDING_DELAY: i64 = 14 * 86_400;
/// From a prize's window end plus this, its owner may withdraw free funds whatever its rule.
pub const BACKSTOP: i64 = 90 * 86_400;
/// Most entries a split's award list may hold.
pub const MAX_SPLIT_ENTRIES: usize = 500;

#[program]
pub mod slop_prize {
    use super::*;

    /// Writes the four keys, the network domain and the binding delay once. Only the program's
    /// upgrade authority can sign it, so it must run before the upgrade authority is removed.
    /// The four keys must be non-zero and pairwise distinct; the network non-zero; the binding
    /// delay 0 to 14 days.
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
        require!(network != [0u8; 32], PrizeError::InvalidInput);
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

    /// The registrar allows or disallows a mint for new prizes. A mint being allowed must pass
    /// the token policy; disallowing skips it. Existing prizes are unaffected.
    pub fn set_allowed_mint(ctx: Context<SetAllowedMint>, allowed: bool) -> Result<()> {
        if allowed {
            require!(
                admitted_mint(&ctx.accounts.mint.to_account_info())?,
                PrizeError::WrongMint
            );
        }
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

    /// The signer becomes the owner of a new prize and its token vault. Prize IDs are per
    /// owner. The mint must be allowed now; the window end must be in the future and after the
    /// window start; the payout deadline 14 to 90 days after the window end; the stated amount
    /// positive. The owner may not be any Config key.
    pub fn create_prize(
        ctx: Context<CreatePrize>,
        prize_id: [u8; 32],
        window_start: i64,
        window_end: i64,
        payout_deadline: i64,
        rule: AwardRule,
        stated_amount: u64,
    ) -> Result<()> {
        let c = &ctx.accounts.config;
        let owner = ctx.accounts.owner.key();
        require!(
            [
                c.registrar,
                c.identity_authority,
                c.split_signer,
                c.fee_recipient
            ]
            .iter()
            .all(|k| *k != owner),
            PrizeError::InvalidKey
        );
        require!(
            ctx.accounts.allowed_mint.allowed,
            PrizeError::MintNotAllowed
        );
        let now = Clock::get()?.unix_timestamp;
        let earliest = add_i64(window_end, MIN_PAYOUT_PERIOD)?;
        let latest = add_i64(window_end, MAX_PAYOUT_PERIOD)?;
        add_i64(window_end, BACKSTOP)?;
        require!(
            prize_id != [0u8; 32]
                && window_end > window_start
                && window_end > now
                && stated_amount > 0
                && payout_deadline >= earliest
                && payout_deadline <= latest,
            PrizeError::InvalidInput
        );
        let p = &mut ctx.accounts.prize;
        p.owner = owner;
        p.prize_id = prize_id;
        p.mint = ctx.accounts.mint.key();
        p.rule = rule;
        p.window_start = window_start;
        p.window_end = window_end;
        p.payout_deadline = payout_deadline;
        p.stated_amount = stated_amount;
        p.free = 0;
        p.reserved_lists = 0;
        p.reserved_principal = 0;
        p.reserved_fees = 0;
        p.accrued_fees = 0;
        p.total_deposited = 0;
        p.total_paid = 0;
        p.total_payout_fees = 0;
        p.total_withdrawn = 0;
        p.total_withdrawal_fees = 0;
        p.picks_batches = 0;
        p.last_pick_source = [0u8; 32];
        p.objection_used = false;
        p.bump = ctx.bumps.prize;
        p.vault_bump = ctx.bumps.vault;
        emit!(PrizeCreated {
            prize: p.key(),
            owner,
            prize_id,
            mint: p.mint,
            window_start,
            window_end,
            payout_deadline,
            rule,
            stated_amount
        });
        Ok(())
    }

    /// Anyone deposits into a prize until its window ends. Only this instruction credits free
    /// funds; a plain transfer to the vault is never counted. Depositors get no refund right.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, PrizeError::InvalidInput);
        require!(
            Clock::get()?.unix_timestamp < ctx.accounts.prize.window_end,
            PrizeError::WindowClosed
        );
        let before = ctx.accounts.vault.amount;
        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.source.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.depositor.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        ctx.accounts.vault.reload()?;
        require!(
            ctx.accounts.vault.amount == add(before, amount)?,
            PrizeError::TransferFailed
        );
        let p = &mut ctx.accounts.prize;
        p.free = add(p.free, amount)?;
        p.total_deposited = add(p.total_deposited, amount)?;
        emit!(Deposited {
            prize: p.key(),
            depositor: ctx.accounts.depositor.key(),
            amount
        });
        Ok(())
    }

    /// The owner withdraws `gross` of free funds less the 2% fee, rounded up, once the lock
    /// allows it. The optional `split` account is the prize's Split; absent or not created
    /// means no split is committed.
    pub fn withdraw_unused(ctx: Context<WithdrawUnused>, gross: u64) -> Result<()> {
        require!(gross > 0, PrizeError::InvalidInput);
        let prize_key = ctx.accounts.prize.key();
        let committed = split_committed(ctx.accounts.split.as_ref(), &prize_key)?;
        let p = &ctx.accounts.prize;
        require!(
            withdrawable_now(p, committed, Clock::get()?.unix_timestamp),
            PrizeError::Locked
        );
        require!(
            gross <= p.free && ctx.accounts.vault.amount >= held(p)?,
            PrizeError::InsufficientFreeBalance
        );
        let fee = fee_for(gross);
        let net = sub(gross, fee)?;
        send(
            &ctx.accounts.token_program,
            &mut ctx.accounts.vault,
            &ctx.accounts.destination,
            &ctx.accounts.mint,
            p,
            net,
        )?;
        let p = &mut ctx.accounts.prize;
        p.free = sub(p.free, gross)?;
        p.accrued_fees = add(p.accrued_fees, fee)?;
        p.total_withdrawn = add(p.total_withdrawn, gross)?;
        p.total_withdrawal_fees = add(p.total_withdrawal_fees, fee)?;
        emit!(UnusedWithdrawn {
            prize: prize_key,
            destination: ctx.accounts.destination.key(),
            gross,
            net,
            fee
        });
        Ok(())
    }

    /// The signer opens its own staging account for an existing prize. One per prize and
    /// stager, so nobody can spoil another's list.
    pub fn open_staging(ctx: Context<OpenStaging>) -> Result<()> {
        let prize = ctx.accounts.prize.key();
        let stager = ctx.accounts.stager.key();
        let s = &mut ctx.accounts.staging;
        s.prize = prize;
        s.stager = stager;
        s.count = 0;
        s.total = 0;
        s.last_source = [0u8; 32];
        s.frontier = [[0u8; 32]; merkle::LEVELS];
        s.bump = ctx.bumps.staging;
        emit!(StagingOpened {
            staging: s.key(),
            prize,
            stager
        });
        Ok(())
    }

    /// The stager appends entries to its list. Each needs a positive actor ID and gross and a
    /// source strictly greater than the one before; the list holds at most 500 entries. The
    /// program folds each entry into the list's count, total and Merkle frontier.
    pub fn stage_entries(ctx: Context<StageEntries>, entries: Vec<Entry>) -> Result<()> {
        let s = &mut ctx.accounts.staging;
        for e in &entries {
            require!(e.actor_id != 0 && e.gross != 0, PrizeError::InvalidInput);
            require!(
                e.source_digest > s.last_source,
                PrizeError::SourceNotIncreasing
            );
            require!(
                (s.count as usize) < MAX_SPLIT_ENTRIES,
                PrizeError::TooManyEntries
            );
            s.total = add(s.total, e.gross)?;
            let count = s.count;
            merkle::append(&mut s.frontier, count, merkle::leaf(e))?;
            s.count = count + 1;
            s.last_source = e.source_digest;
        }
        emit!(EntriesStaged {
            staging: s.key(),
            prize: s.prize,
            stager: s.stager,
            added: entries.len() as u32,
            count: s.count,
            total: s.total
        });
        Ok(())
    }

    /// The stager closes its staging account and takes back the rent.
    pub fn close_staging(ctx: Context<CloseStaging>) -> Result<()> {
        let s = &ctx.accounts.staging;
        emit!(StagingClosed {
            staging: s.key(),
            prize: s.prize,
            stager: s.stager
        });
        Ok(())
    }

    /// Anyone moves a prize's accrued fees to a token account the fee recipient owns.
    pub fn claim_fees(ctx: Context<ClaimFees>) -> Result<()> {
        let p = &ctx.accounts.prize;
        let amount = p.accrued_fees;
        require!(amount > 0, PrizeError::InvalidInput);
        send(
            &ctx.accounts.token_program,
            &mut ctx.accounts.vault,
            &ctx.accounts.fee_account,
            &ctx.accounts.mint,
            p,
            amount,
        )?;
        let p = &mut ctx.accounts.prize;
        p.accrued_fees = 0;
        emit!(FeesClaimed {
            prize: p.key(),
            fee_account: ctx.accounts.fee_account.key(),
            amount
        });
        Ok(())
    }
}

/// Whether the prize's Split account, if given and created, holds a committed split.
fn split_committed(split: Option<&UncheckedAccount>, prize: &Pubkey) -> Result<bool> {
    let Some(account) = split else {
        return Ok(false);
    };
    if account.owner != &crate::ID || account.data_is_empty() {
        return Ok(false);
    }
    let data = account.try_borrow_data()?;
    let s = Split::try_deserialize(&mut &data[..])?;
    Ok(s.committed && s.prize == *prize)
}

/// Sends `amount` from a prize vault, signed by the prize, and requires the vault to fall by
/// exactly `amount`. A zero amount sends nothing.
fn send<'info>(
    program: &Interface<'info, TokenInterface>,
    vault: &mut InterfaceAccount<'info, TokenAccount>,
    destination: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    prize: &Account<'info, Prize>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let before = vault.amount;
    let bump = [prize.bump];
    let seeds: &[&[u8]] = &[b"prize", prize.owner.as_ref(), &prize.prize_id, &bump];
    token::transfer_checked(
        CpiContext::new_with_signer(
            program.to_account_info(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: destination.to_account_info(),
                authority: prize.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )?;
    vault.reload()?;
    require!(
        vault.amount == sub(before, amount)?,
        PrizeError::SendMismatch
    );
    Ok(())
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

/// Accounts of `create_prize`. The prize and its vault are created at their canonical
/// addresses; the owner pays both rents.
#[derive(Accounts)]
#[instruction(prize_id: [u8; 32])]
pub struct CreatePrize<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(seeds=[b"mint",mint.key().as_ref()],bump=allowed_mint.bump)]
    pub allowed_mint: Box<Account<'info, AllowedMint>>,
    #[account(constraint=*mint.to_account_info().owner==token_program.key() @ PrizeError::WrongMint, constraint=admitted_mint(&mint.to_account_info())?)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(init,payer=owner,space=8+Prize::INIT_SPACE,seeds=[b"prize",owner.key().as_ref(),&prize_id],bump)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(init,payer=owner,seeds=[b"vault",prize.key().as_ref()],bump,token::mint=mint,token::authority=prize,token::token_program=token_program,constraint=admitted_token_account(&vault.to_account_info())?)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `deposit`. `source` is a token account of the prize's mint that the depositor
/// controls.
#[derive(Accounts)]
pub struct Deposit<'info> {
    pub depositor: Signer<'info>,
    #[account(mut,has_one=mint @ PrizeError::WrongMint)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(constraint=*mint.to_account_info().owner==token_program.key() @ PrizeError::WrongMint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut,token::mint=mint,token::authority=depositor,token::token_program=token_program,constraint=admitted_token_account(&source.to_account_info())?)]
    pub source: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut,seeds=[b"vault",prize.key().as_ref()],bump=prize.vault_bump,token::mint=mint,token::authority=prize,token::token_program=token_program)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// Accounts of `withdraw_unused`. `destination` is a token account of the prize's mint that
/// the owner controls. `split` is optional: the prize's Split account, or absent.
#[derive(Accounts)]
pub struct WithdrawUnused<'info> {
    pub owner: Signer<'info>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized,has_one=mint @ PrizeError::WrongMint)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(constraint=*mint.to_account_info().owner==token_program.key() @ PrizeError::WrongMint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut,seeds=[b"vault",prize.key().as_ref()],bump=prize.vault_bump,token::mint=mint,token::authority=prize,token::token_program=token_program)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut,token::mint=mint,token::authority=owner,token::token_program=token_program,constraint=destination.key()!=vault.key() @ PrizeError::InvalidInput,constraint=admitted_token_account(&destination.to_account_info())?)]
    pub destination: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    /// CHECK: the prize's Split PDA; read only when it is a created account of this program.
    #[account(seeds=[b"split",prize.key().as_ref()],bump)]
    pub split: Option<UncheckedAccount<'info>>,
}

/// Accounts of `claim_fees`. `fee_account` is any token account of the prize's mint that the
/// fee recipient owns.
#[derive(Accounts)]
pub struct ClaimFees<'info> {
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=mint @ PrizeError::WrongMint)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(constraint=*mint.to_account_info().owner==token_program.key() @ PrizeError::WrongMint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut,seeds=[b"vault",prize.key().as_ref()],bump=prize.vault_bump,token::mint=mint,token::authority=prize,token::token_program=token_program)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut,token::mint=mint,token::token_program=token_program,constraint=fee_account.owner==config.fee_recipient @ PrizeError::Unauthorized,constraint=fee_account.key()!=vault.key() @ PrizeError::InvalidInput,constraint=admitted_token_account(&fee_account.to_account_info())?)]
    pub fee_account: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

/// Accounts of `open_staging`. The stager pays the rent.
#[derive(Accounts)]
pub struct OpenStaging<'info> {
    #[account(mut)]
    pub stager: Signer<'info>,
    pub prize: Box<Account<'info, Prize>>,
    #[account(init,payer=stager,space=8+Staging::INIT_SPACE,seeds=[b"staging",prize.key().as_ref(),stager.key().as_ref()],bump)]
    pub staging: Box<Account<'info, Staging>>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `stage_entries`. Only the staging account's own stager may append.
#[derive(Accounts)]
pub struct StageEntries<'info> {
    pub stager: Signer<'info>,
    #[account(mut,seeds=[b"staging",staging.prize.as_ref(),staging.stager.as_ref()],bump=staging.bump,has_one=stager @ PrizeError::Unauthorized)]
    pub staging: Box<Account<'info, Staging>>,
}

/// Accounts of `close_staging`. The rent goes back to the stager.
#[derive(Accounts)]
pub struct CloseStaging<'info> {
    #[account(mut)]
    pub stager: Signer<'info>,
    #[account(mut,close=stager,seeds=[b"staging",staging.prize.as_ref(),staging.stager.as_ref()],bump=staging.bump,has_one=stager @ PrizeError::Unauthorized)]
    pub staging: Box<Account<'info, Staging>>,
}
