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
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    self as token, Mint, TokenAccount, TokenInterface, TransferChecked,
};

pub mod attest;
pub mod errors;
pub mod events;
pub mod math;
pub mod merkle;
pub mod state;
pub mod token_policy;

pub use errors::PrizeError;
pub(crate) use errors::PrizeError as EscrowError;
use events::*;
use math::{add, add_i64, fee_for, held, sub, sub_i64, withdrawable_now};
use state::*;
use token_policy::{admitted_mint, admitted_token_account};

declare_id!("Cvp9JyLxb6SS4CNiMn389QxAJnGo9a2GB2oo5z5cwTej");

/// A proposed key takes effect this long after it is proposed.
pub const ROTATION_DELAY: i64 = 7 * 86_400;
/// Whether this is a rehearsal build, made with the `rehearsal` cargo feature for a devnet dress
/// rehearsal. It shortens only `SPLIT_REVIEW` and `MIN_PAYOUT_PERIOD` to 60 seconds and logs
/// `REHEARSAL_MARKER` in `initialize_config`. Never deployed to mainnet.
pub const REHEARSAL: bool = cfg!(feature = "rehearsal");
/// The log line a rehearsal build writes in `initialize_config`. Its bytes are in a rehearsal
/// build's ELF and in no default build, so a deployment check can refuse a rehearsal build.
pub const REHEARSAL_MARKER: &str =
    "slop-prize rehearsal build: 60-second review and payout periods";
/// Shortest time between a prize's window end and its payout deadline.
#[cfg(not(feature = "rehearsal"))]
pub const MIN_PAYOUT_PERIOD: i64 = 14 * 86_400;
/// Shortest time between a prize's window end and its payout deadline, in a rehearsal build.
#[cfg(feature = "rehearsal")]
pub const MIN_PAYOUT_PERIOD: i64 = 60;
/// Longest time between a prize's window end and its payout deadline.
pub const MAX_PAYOUT_PERIOD: i64 = 90 * 86_400;
/// Longest binding delay `initialize_config` accepts.
pub const MAX_BINDING_DELAY: i64 = 14 * 86_400;
/// From a prize's window end plus this, its owner may withdraw free funds whatever its rule.
pub const BACKSTOP: i64 = 90 * 86_400;
/// Most entries a split's award list may hold.
pub const MAX_SPLIT_ENTRIES: usize = 500;
/// Most entries one batch of sponsor picks may hold.
pub const MAX_PICKS_ENTRIES: u32 = 50;
/// How long a proposed split waits for the owner's objection before anyone may commit it.
#[cfg(not(feature = "rehearsal"))]
pub const SPLIT_REVIEW: i64 = 72 * 3_600;
/// How long a proposed split waits for the owner's objection, in a rehearsal build.
#[cfg(feature = "rehearsal")]
pub const SPLIT_REVIEW: i64 = 60;
/// From its split's or batch's commit time, how long an award stays reserved before the owner
/// may take it, or the uncommitted rest, back.
pub const UNCLAIMED_AFTER: i64 = 365 * 86_400;
/// From the same commit time, how long until the owner may take an unpaid award, or the
/// uncommitted rest, back even while the program is frozen.
pub const FROZEN_LONG_STOP: i64 = 2 * UNCLAIMED_AFTER;
/// A replacement binding becomes payable this long after it is written.
pub const REBIND_DELAY: i64 = 3 * 86_400;
/// Most binding cancels the owner may make for one actor between two payments to that actor.
pub const MAX_CANCELS_BETWEEN_PAYMENTS: u8 = 3;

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
        #[cfg(feature = "rehearsal")]
        msg!(REHEARSAL_MARKER);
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
    /// the token policy and have 6 decimals; disallowing skips both checks. Existing prizes
    /// are unaffected.
    pub fn set_allowed_mint(ctx: Context<SetAllowedMint>, allowed: bool) -> Result<()> {
        if allowed {
            require!(
                admitted_mint(&ctx.accounts.mint.to_account_info())?,
                PrizeError::WrongMint
            );
            require!(ctx.accounts.mint.decimals == 6, PrizeError::WrongDecimals);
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

    /// The registrar freezes bindings, split proposals and commits, picks, payments, and until
    /// `FROZEN_LONG_STOP` after their commit time award reclaims and releases of uncommitted
    /// remainders.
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
        s.first_source = [0u8; 32];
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

    /// The stager appends at least one entry to its list. Each needs a positive actor ID and
    /// gross and a source strictly greater than the one before; the list holds at most 500
    /// entries. The program folds each entry into the list's count, total and Merkle frontier,
    /// and keeps the first entry's source.
    pub fn stage_entries(ctx: Context<StageEntries>, entries: Vec<Entry>) -> Result<()> {
        require!(!entries.is_empty(), PrizeError::InvalidInput);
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
            if count == 0 {
                s.first_source = e.source_digest;
            }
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

    /// The signer proposes the list in its own staging account as the prize's split, with the
    /// split signer's attestation of the list's root, total, count and next round in the
    /// instruction just before this one. Allowed from the window end until `SPLIT_REVIEW` before
    /// the backstop, while not frozen, when no proposal exists or the last one was objected or
    /// voided, and never once a split is committed. The list must be non-empty and its total
    /// within free funds. The staging account is closed to the proposer, who also pays the Split
    /// account's rent the first time.
    pub fn propose_split(ctx: Context<ProposeSplit>) -> Result<()> {
        let config = &ctx.accounts.config;
        let p = &ctx.accounts.prize;
        require!(p.rule == AwardRule::Split, PrizeError::InvalidInput);
        require!(!config.frozen, PrizeError::Frozen);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= p.window_end, PrizeError::TooEarly);
        let last = sub_i64(add_i64(p.window_end, BACKSTOP)?, SPLIT_REVIEW)?;
        require!(now < last, PrizeError::WindowClosed);
        let split = &ctx.accounts.split;
        if split.round != 0 {
            require!(!split.committed, PrizeError::InvalidInput);
            require!(split.objected || split.voided, PrizeError::SplitPending);
        }
        let staging = &ctx.accounts.staging;
        let root = merkle::root(&staging.frontier, staging.count)
            .ok_or(error!(PrizeError::InvalidInput))?;
        require!(staging.total <= p.free, PrizeError::InsufficientFreeBalance);
        let round = split
            .round
            .checked_add(1)
            .ok_or(error!(PrizeError::Arithmetic))?;
        let prize = p.key();
        let (total, count) = (staging.total, staging.count);
        let message = attest::split_message(&prize, &config.network, &root, total, count, round);
        attest::verify(&ctx.accounts.instructions, &config.split_signer, &message)?;
        let s = &mut ctx.accounts.split;
        s.prize = prize;
        s.root = root;
        s.total = total;
        s.count = count;
        s.round = round;
        s.proposed_at = now;
        s.committed_at = 0;
        s.awarded = 0;
        s.objected = false;
        s.voided = false;
        s.committed = false;
        s.released = false;
        s.bump = ctx.bumps.split;
        emit!(SplitProposed {
            prize,
            round,
            root,
            total,
            count,
            proposer: ctx.accounts.proposer.key()
        });
        Ok(())
    }

    /// The owner objects to the pending split during its review period, once per prize. An
    /// objection never opens the lock early. Allowed while frozen.
    pub fn object_split(ctx: Context<ObjectSplit>) -> Result<()> {
        let s = &mut ctx.accounts.split;
        require!(
            s.round != 0 && !s.objected && !s.committed && !s.voided,
            PrizeError::InvalidInput
        );
        let p = &mut ctx.accounts.prize;
        require!(!p.objection_used, PrizeError::ObjectionUsed);
        require!(
            Clock::get()?.unix_timestamp < add_i64(s.proposed_at, SPLIT_REVIEW)?,
            PrizeError::WindowClosed
        );
        p.objection_used = true;
        s.objected = true;
        emit!(SplitObjectionRecorded {
            prize: p.key(),
            round: s.round
        });
        Ok(())
    }

    /// While frozen, the registrar voids the pending split before it is committed, so a new
    /// round can be proposed once unfrozen. Voiding uses no objection and opens no lock.
    pub fn void_split(ctx: Context<VoidSplit>) -> Result<()> {
        require!(ctx.accounts.config.frozen, PrizeError::NotFrozen);
        let s = &mut ctx.accounts.split;
        require!(
            s.round != 0 && !s.objected && !s.committed && !s.voided,
            PrizeError::InvalidInput
        );
        s.voided = true;
        emit!(SplitVoided {
            prize: s.prize,
            round: s.round
        });
        Ok(())
    }

    /// Anyone commits the pending split once its review period has passed without an objection
    /// or a void, while not frozen. Its total moves from free funds into the split's
    /// reservation, and the split's commit time is now.
    pub fn commit_split(ctx: Context<CommitSplit>) -> Result<()> {
        require!(!ctx.accounts.config.frozen, PrizeError::Frozen);
        let s = &mut ctx.accounts.split;
        require!(s.round != 0 && !s.committed, PrizeError::InvalidInput);
        require!(!s.objected, PrizeError::SplitObjected);
        require!(!s.voided, PrizeError::SplitVoided);
        let now = Clock::get()?.unix_timestamp;
        require!(
            now >= add_i64(s.proposed_at, SPLIT_REVIEW)?,
            PrizeError::SplitPending
        );
        let p = &mut ctx.accounts.prize;
        require!(s.total <= p.free, PrizeError::InsufficientFreeBalance);
        p.free = sub(p.free, s.total)?;
        p.reserved_lists = add(p.reserved_lists, s.total)?;
        s.committed = true;
        s.committed_at = now;
        emit!(SplitCommitted {
            prize: p.key(),
            round: s.round,
            root: s.root,
            total: s.total,
            committed_at: now
        });
        Ok(())
    }

    /// Anyone commits one entry of the committed split, at `index` with its Merkle `proof`,
    /// while not frozen and before the uncommitted remainder is released. The Award account at
    /// the entry's source is created, paid for by the caller, so each source is awarded once.
    pub fn commit_split_award(
        ctx: Context<CommitSplitAward>,
        entry: Entry,
        index: u32,
        proof: Vec<[u8; 32]>,
    ) -> Result<()> {
        require!(!ctx.accounts.config.frozen, PrizeError::Frozen);
        let s = &mut ctx.accounts.split;
        require!(s.committed, PrizeError::SplitNotCommitted);
        require!(!s.released, PrizeError::SplitReleased);
        require!(
            merkle::root_from_proof(merkle::leaf(&entry), index, s.count, &proof)? == s.root,
            PrizeError::InvalidProof
        );
        s.awarded = add(s.awarded, entry.gross)?;
        require!(s.awarded <= s.total, PrizeError::Arithmetic);
        commit_award(
            &mut ctx.accounts.prize,
            &mut ctx.accounts.award,
            ctx.bumps.award,
            &entry,
            s.committed_at,
        )
    }

    /// The owner takes back, once, the part of a committed split whose awards were never
    /// committed, from `UNCLAIMED_AFTER` after the split's commit time while not frozen, and
    /// from `FROZEN_LONG_STOP` after it even while frozen. Later award commits of that split
    /// are refused.
    pub fn release_uncommitted_split(ctx: Context<ReleaseUncommittedSplit>) -> Result<()> {
        let s = &mut ctx.accounts.split;
        require!(s.committed, PrizeError::SplitNotCommitted);
        require!(!s.released, PrizeError::SplitReleased);
        unfrozen_or_long_stopped(&ctx.accounts.config, s.committed_at)?;
        require!(
            Clock::get()?.unix_timestamp >= add_i64(s.committed_at, UNCLAIMED_AFTER)?,
            PrizeError::TooEarly
        );
        let amount = sub(s.total, s.awarded)?;
        let p = &mut ctx.accounts.prize;
        p.reserved_lists = sub(p.reserved_lists, amount)?;
        p.free = add(p.free, amount)?;
        s.released = true;
        emit!(UncommittedSplitReleased {
            prize: p.key(),
            round: s.round,
            amount
        });
        Ok(())
    }

    /// The owner commits the list in its own staging account as the next batch of sponsor picks,
    /// with the split signer's attestation of the list's root, total, count and batch number in
    /// the instruction just before this one. Allowed for a sponsor-picks prize from the window
    /// end until the payout deadline, while not frozen. Batches are numbered from 1 in order;
    /// a batch holds 1 to 50 entries, its total within free funds, and its first source above
    /// every source of earlier batches. The total moves from free funds into the batch's
    /// reservation at once; the staging account is closed to the owner, who pays the batch
    /// account's rent.
    pub fn commit_picks(ctx: Context<CommitPicks>, batch: u32) -> Result<()> {
        let config = &ctx.accounts.config;
        require!(!config.frozen, PrizeError::Frozen);
        let p = &ctx.accounts.prize;
        require!(p.rule == AwardRule::SponsorPicks, PrizeError::InvalidInput);
        let now = Clock::get()?.unix_timestamp;
        require!(now >= p.window_end, PrizeError::TooEarly);
        require!(now < p.payout_deadline, PrizeError::WindowClosed);
        let next = p
            .picks_batches
            .checked_add(1)
            .ok_or(error!(PrizeError::Arithmetic))?;
        require!(batch == next, PrizeError::InvalidInput);
        let staging = &ctx.accounts.staging;
        let (total, count) = (staging.total, staging.count);
        require!(
            (1..=MAX_PICKS_ENTRIES).contains(&count),
            PrizeError::InvalidInput
        );
        let root =
            merkle::root(&staging.frontier, count).ok_or(error!(PrizeError::InvalidInput))?;
        require!(total <= p.free, PrizeError::InsufficientFreeBalance);
        require!(
            staging.first_source > p.last_pick_source,
            PrizeError::SourceNotIncreasing
        );
        let prize = p.key();
        let message = attest::picks_message(&prize, &config.network, &root, total, count, batch);
        attest::verify(&ctx.accounts.instructions, &config.split_signer, &message)?;
        let last_source = staging.last_source;
        let b = &mut ctx.accounts.picks_batch;
        b.prize = prize;
        b.batch = batch;
        b.root = root;
        b.total = total;
        b.count = count;
        b.committed_at = now;
        b.awarded = 0;
        b.released = false;
        b.bump = ctx.bumps.picks_batch;
        let p = &mut ctx.accounts.prize;
        p.free = sub(p.free, total)?;
        p.reserved_lists = add(p.reserved_lists, total)?;
        p.picks_batches = batch;
        p.last_pick_source = last_source;
        emit!(PicksCommitted {
            prize,
            batch,
            root,
            total,
            count,
            committed_at: now
        });
        Ok(())
    }

    /// Anyone commits one entry of a committed picks batch, at `index` with its Merkle `proof`,
    /// while not frozen and before the batch's uncommitted remainder is released. The Award
    /// account at the entry's source is created, paid for by the caller.
    pub fn commit_pick_award(
        ctx: Context<CommitPickAward>,
        batch: u32,
        entry: Entry,
        index: u32,
        proof: Vec<[u8; 32]>,
    ) -> Result<()> {
        require!(!ctx.accounts.config.frozen, PrizeError::Frozen);
        let b = &mut ctx.accounts.picks_batch;
        require!(b.batch == batch, PrizeError::InvalidInput);
        require!(!b.released, PrizeError::PicksReleased);
        require!(
            merkle::root_from_proof(merkle::leaf(&entry), index, b.count, &proof)? == b.root,
            PrizeError::InvalidProof
        );
        b.awarded = add(b.awarded, entry.gross)?;
        require!(b.awarded <= b.total, PrizeError::Arithmetic);
        commit_award(
            &mut ctx.accounts.prize,
            &mut ctx.accounts.award,
            ctx.bumps.award,
            &entry,
            b.committed_at,
        )
    }

    /// The owner takes back, once, the part of a picks batch whose awards were never committed,
    /// from `UNCLAIMED_AFTER` after the batch's commit time while not frozen, and from
    /// `FROZEN_LONG_STOP` after it even while frozen. Later award commits of that batch are
    /// refused.
    pub fn release_uncommitted_picks(
        ctx: Context<ReleaseUncommittedPicks>,
        batch: u32,
    ) -> Result<()> {
        let b = &mut ctx.accounts.picks_batch;
        require!(!b.released, PrizeError::PicksReleased);
        unfrozen_or_long_stopped(&ctx.accounts.config, b.committed_at)?;
        require!(
            Clock::get()?.unix_timestamp >= add_i64(b.committed_at, UNCLAIMED_AFTER)?,
            PrizeError::TooEarly
        );
        let amount = sub(b.total, b.awarded)?;
        let p = &mut ctx.accounts.prize;
        p.reserved_lists = sub(p.reserved_lists, amount)?;
        p.free = add(p.free, amount)?;
        b.released = true;
        emit!(UncommittedPicksReleased {
            prize: p.key(),
            batch,
            amount
        });
        Ok(())
    }

    /// The identity authority binds `destination`, which signs this transaction too, as the
    /// wallet of `actor_id` in this prize, while not frozen. `expected_version` must be the
    /// actor's latest binding version (0 for none) and `expires_at` not in the past. An actor's
    /// first binding is payable at once; a replacement becomes payable `REBIND_DELAY` later, and
    /// until then the binding in force before it stays payable. The identity authority pays the
    /// Binding account's rent the first time.
    pub fn bind_wallet(
        ctx: Context<BindWallet>,
        actor_id: u64,
        expected_version: u64,
        claim_digest: [u8; 32],
        expires_at: i64,
    ) -> Result<()> {
        require!(!ctx.accounts.config.frozen, PrizeError::Frozen);
        let now = Clock::get()?.unix_timestamp;
        let prize = &ctx.accounts.prize;
        let prize_key = prize.key();
        let vault = Pubkey::create_program_address(
            &[b"vault", prize_key.as_ref(), &[prize.vault_bump]],
            &crate::ID,
        )
        .map_err(|_| error!(PrizeError::InvalidInput))?;
        let destination = ctx.accounts.destination.key();
        let b = &mut ctx.accounts.binding;
        require!(
            actor_id != 0
                && destination != Pubkey::default()
                && destination != prize_key
                && destination != vault
                && destination != ctx.accounts.identity_authority.key()
                && claim_digest != [0u8; 32]
                && expires_at >= now
                && b.latest.version == expected_version,
            PrizeError::InvalidBinding
        );
        let version = expected_version
            .checked_add(1)
            .ok_or(error!(PrizeError::Arithmetic))?;
        let mut activates_at = now;
        if expected_version != 0 {
            if now >= b.latest.activates_at {
                b.prior = if b.latest.cancelled {
                    BindingSlot::default()
                } else {
                    b.latest
                };
            }
            activates_at = add_i64(now, REBIND_DELAY)?;
        }
        b.prize = prize_key;
        b.actor_id = actor_id;
        b.bump = ctx.bumps.binding;
        b.latest = BindingSlot {
            destination,
            version,
            claim_digest,
            activates_at,
            cancelled: false,
        };
        emit!(DestinationBound {
            prize: prize_key,
            actor_id,
            destination,
            version,
            claim_digest,
            activates_at
        });
        Ok(())
    }

    /// The owner cancels the actor's latest binding at `expected_version`. A replacement that
    /// has not activated yet is cancelled at any time and the cancel is counted; while the
    /// binding before it is live, that binding stays payable. An active binding is cancelled
    /// only from the payout deadline, during its wallet review window (activation plus the
    /// binding delay) or the commit window of the optional `award` to this actor (its commit
    /// time plus the binding delay). Counted cancels are limited to
    /// `MAX_CANCELS_BETWEEN_PAYMENTS` between payments; none is counted while an identity
    /// authority rotation is pending.
    pub fn cancel_binding(
        ctx: Context<CancelBinding>,
        actor_id: u64,
        expected_version: u64,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        let now = Clock::get()?.unix_timestamp;
        let payout_deadline = ctx.accounts.prize.payout_deadline;
        let award_committed_at = ctx.accounts.award.as_ref().map(|a| a.committed_at);
        let b = &mut ctx.accounts.binding;
        require!(
            b.latest.version != 0
                && b.latest.version == expected_version
                && !b.latest.cancelled
                && b.latest.version != b.paid_version,
            PrizeError::InvalidBinding
        );
        if now < b.latest.activates_at {
            count_cancel(config, b)?;
            b.latest.cancelled = true;
            b.latest.activates_at = i64::MAX;
        } else {
            require!(now >= payout_deadline, PrizeError::Locked);
            let review = now < add_i64(b.latest.activates_at, config.binding_delay)?;
            let commit = match award_committed_at {
                Some(at) => now < add_i64(at, config.binding_delay)?,
                None => false,
            };
            require!(review || commit, PrizeError::InvalidBinding);
            count_cancel(config, b)?;
            b.latest.cancelled = true;
        }
        emit!(BindingCancelled {
            prize: b.prize,
            actor_id,
            version: expected_version
        });
        Ok(())
    }

    /// While frozen, the registrar voids the actor's latest binding, active or waiting, and the
    /// binding in force before it, so nothing is payable to the actor until a new binding,
    /// which is a replacement and activates `REBIND_DELAY` after it is written. Awards stay
    /// committed and unpaid.
    pub fn void_binding(ctx: Context<VoidBinding>, actor_id: u64) -> Result<()> {
        require!(ctx.accounts.config.frozen, PrizeError::NotFrozen);
        let b = &mut ctx.accounts.binding;
        require!(
            b.latest.version != 0 && !(b.latest.cancelled && b.prior.version == 0),
            PrizeError::InvalidInput
        );
        b.latest.cancelled = true;
        b.latest.activates_at = Clock::get()?.unix_timestamp;
        b.prior = BindingSlot::default();
        emit!(BindingVoided {
            prize: b.prize,
            actor_id,
            version: b.latest.version
        });
        Ok(())
    }

    /// Anyone pays an award, while not frozen, once its commit time plus the binding delay has
    /// passed, to the wallet of its actor's payable binding, which must be at
    /// `expected_version`. The net amount goes to that wallet's associated token account for
    /// the prize's mint, created at the caller's cost when missing; the fee accrues in the
    /// vault until `claim_fees`.
    pub fn pay(ctx: Context<Pay>, expected_version: u64) -> Result<()> {
        require!(!ctx.accounts.config.frozen, PrizeError::Frozen);
        let a = &ctx.accounts.award;
        require!(!a.paid && !a.reclaimed, PrizeError::InvalidInput);
        let now = Clock::get()?.unix_timestamp;
        require!(
            now >= add_i64(a.committed_at, ctx.accounts.config.binding_delay)?,
            PrizeError::AwardPending
        );
        let (destination, version) =
            payable(&ctx.accounts.binding, now).ok_or(error!(PrizeError::InvalidBinding))?;
        require!(version == expected_version, PrizeError::InvalidBinding);
        require!(
            ctx.accounts.destination.key() == destination,
            PrizeError::WrongDestination
        );
        require!(
            admitted_token_account(&ctx.accounts.destination_token.to_account_info())?,
            PrizeError::UnsupportedTokenExtension
        );
        let (gross, fee, actor_id) = (a.gross, a.fee, a.actor_id);
        let net = sub(gross, fee)?;
        send(
            &ctx.accounts.token_program,
            &mut ctx.accounts.vault,
            &ctx.accounts.destination_token,
            &ctx.accounts.mint,
            &ctx.accounts.prize,
            net,
        )?;
        let p = &mut ctx.accounts.prize;
        p.reserved_principal = sub(p.reserved_principal, net)?;
        p.reserved_fees = sub(p.reserved_fees, fee)?;
        p.total_paid = add(p.total_paid, net)?;
        p.total_payout_fees = add(p.total_payout_fees, fee)?;
        p.accrued_fees = add(p.accrued_fees, fee)?;
        let b = &mut ctx.accounts.binding;
        b.paid_version = version;
        b.cancel_count = 0;
        ctx.accounts.award.paid = true;
        emit!(Paid {
            prize: p.key(),
            award: ctx.accounts.award.key(),
            actor_id,
            destination,
            version,
            gross,
            net,
            fee
        });
        Ok(())
    }

    /// The owner returns an unpaid award to free funds, from `UNCLAIMED_AFTER` after its
    /// commit time while not frozen, and from `FROZEN_LONG_STOP` after it even while frozen. It
    /// can never be paid afterwards. The Award account stays.
    pub fn reclaim_award(ctx: Context<ReclaimAward>) -> Result<()> {
        let a = &ctx.accounts.award;
        unfrozen_or_long_stopped(&ctx.accounts.config, a.committed_at)?;
        require!(!a.paid && !a.reclaimed, PrizeError::InvalidInput);
        require!(
            Clock::get()?.unix_timestamp >= add_i64(a.committed_at, UNCLAIMED_AFTER)?,
            PrizeError::TooEarly
        );
        let (gross, fee) = (a.gross, a.fee);
        let p = &mut ctx.accounts.prize;
        p.reserved_principal = sub(p.reserved_principal, sub(gross, fee)?)?;
        p.reserved_fees = sub(p.reserved_fees, fee)?;
        p.free = add(p.free, gross)?;
        ctx.accounts.award.reclaimed = true;
        emit!(AwardReclaimed {
            prize: p.key(),
            award: ctx.accounts.award.key(),
            gross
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

/// Refuses while the program is frozen, until `FROZEN_LONG_STOP` has passed since
/// `committed_at`; a program that is not frozen always passes.
fn unfrozen_or_long_stopped(config: &Config, committed_at: i64) -> Result<()> {
    if config.frozen {
        require!(
            Clock::get()?.unix_timestamp >= add_i64(committed_at, FROZEN_LONG_STOP)?,
            PrizeError::Frozen
        );
    }
    Ok(())
}

/// Counts one owner cancel of an actor's binding, unless an identity authority rotation is
/// pending; refused once `MAX_CANCELS_BETWEEN_PAYMENTS` have been counted since the last payment.
fn count_cancel(config: &Config, binding: &mut Binding) -> Result<()> {
    if config.pending_identity_authority != Pubkey::default() {
        return Ok(());
    }
    require!(
        binding.cancel_count < MAX_CANCELS_BETWEEN_PAYMENTS,
        PrizeError::CancelLimit
    );
    binding.cancel_count += 1;
    Ok(())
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

/// Writes one award of `entry` committed at `committed_at` (its split's or batch's commit time)
/// and moves its gross from the prize's reserved lists into reserved principal and fee.
pub(crate) fn commit_award(
    prize: &mut Account<Prize>,
    award: &mut Account<Award>,
    bump: u8,
    entry: &Entry,
    committed_at: i64,
) -> Result<()> {
    let fee = fee_for(entry.gross);
    prize.reserved_lists = sub(prize.reserved_lists, entry.gross)?;
    prize.reserved_principal = add(prize.reserved_principal, sub(entry.gross, fee)?)?;
    prize.reserved_fees = add(prize.reserved_fees, fee)?;
    award.prize = prize.key();
    award.source_digest = entry.source_digest;
    award.actor_id = entry.actor_id;
    award.gross = entry.gross;
    award.fee = fee;
    award.committed_at = committed_at;
    award.paid = false;
    award.reclaimed = false;
    award.bump = bump;
    emit!(AwardCommitted {
        prize: award.prize,
        award: award.key(),
        source_digest: entry.source_digest,
        actor_id: entry.actor_id,
        gross: entry.gross,
        fee,
        committed_at
    });
    Ok(())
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

/// Accounts of `propose_split`. `staging` is the proposer's own staging account for the prize,
/// closed to the proposer. The proposer pays the Split rent the first time.
#[derive(Accounts)]
pub struct ProposeSplit<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,close=proposer,seeds=[b"staging",prize.key().as_ref(),proposer.key().as_ref()],bump=staging.bump)]
    pub staging: Box<Account<'info, Staging>>,
    #[account(init_if_needed,payer=proposer,space=8+Split::INIT_SPACE,seeds=[b"split",prize.key().as_ref()],bump)]
    pub split: Box<Account<'info, Split>>,
    /// CHECK: the instructions sysvar, read for the Ed25519 signature check.
    #[account(address=anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `object_split`. Only the prize's owner objects.
#[derive(Accounts)]
pub struct ObjectSplit<'info> {
    pub owner: Signer<'info>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"split",prize.key().as_ref()],bump=split.bump)]
    pub split: Box<Account<'info, Split>>,
}

/// Accounts of `void_split`. Only the registrar voids.
#[derive(Accounts)]
pub struct VoidSplit<'info> {
    pub registrar: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump,has_one=registrar @ PrizeError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,seeds=[b"split",split.prize.as_ref()],bump=split.bump)]
    pub split: Box<Account<'info, Split>>,
}

/// Accounts of `commit_split`. Anyone commits.
#[derive(Accounts)]
pub struct CommitSplit<'info> {
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"split",prize.key().as_ref()],bump=split.bump)]
    pub split: Box<Account<'info, Split>>,
}

/// Accounts of `commit_split_award`. The payer creates the Award account at the entry's
/// source.
#[derive(Accounts)]
#[instruction(entry: Entry)]
pub struct CommitSplitAward<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"split",prize.key().as_ref()],bump=split.bump)]
    pub split: Box<Account<'info, Split>>,
    #[account(init,payer=payer,space=8+Award::INIT_SPACE,seeds=[b"award",prize.key().as_ref(),&entry.source_digest],bump)]
    pub award: Box<Account<'info, Award>>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `release_uncommitted_split`. Only the prize's owner releases. `config` is read
/// for the freeze.
#[derive(Accounts)]
pub struct ReleaseUncommittedSplit<'info> {
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"split",prize.key().as_ref()],bump=split.bump)]
    pub split: Box<Account<'info, Split>>,
}

/// Accounts of `commit_picks`. `staging` is the owner's own staging account for the prize,
/// closed to the owner. The owner pays the batch account's rent.
#[derive(Accounts)]
#[instruction(batch: u32)]
pub struct CommitPicks<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,close=owner,seeds=[b"staging",prize.key().as_ref(),owner.key().as_ref()],bump=staging.bump)]
    pub staging: Box<Account<'info, Staging>>,
    #[account(init,payer=owner,space=8+PicksBatch::INIT_SPACE,seeds=[b"batch",prize.key().as_ref(),&batch.to_le_bytes()],bump)]
    pub picks_batch: Box<Account<'info, PicksBatch>>,
    /// CHECK: the instructions sysvar, read for the Ed25519 signature check.
    #[account(address=anchor_lang::solana_program::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `commit_pick_award`. The payer creates the Award account at the entry's source.
#[derive(Accounts)]
#[instruction(batch: u32, entry: Entry)]
pub struct CommitPickAward<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"batch",prize.key().as_ref(),&batch.to_le_bytes()],bump=picks_batch.bump)]
    pub picks_batch: Box<Account<'info, PicksBatch>>,
    #[account(init,payer=payer,space=8+Award::INIT_SPACE,seeds=[b"award",prize.key().as_ref(),&entry.source_digest],bump)]
    pub award: Box<Account<'info, Award>>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `release_uncommitted_picks`. Only the prize's owner releases. `config` is read
/// for the freeze.
#[derive(Accounts)]
#[instruction(batch: u32)]
pub struct ReleaseUncommittedPicks<'info> {
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"batch",prize.key().as_ref(),&batch.to_le_bytes()],bump=picks_batch.bump)]
    pub picks_batch: Box<Account<'info, PicksBatch>>,
}

/// Accounts of `bind_wallet`. The identity authority signs and pays the Binding rent the first
/// time; the destination wallet signs to accept the binding.
#[derive(Accounts)]
#[instruction(actor_id: u64)]
pub struct BindWallet<'info> {
    #[account(mut)]
    pub identity_authority: Signer<'info>,
    pub destination: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump,has_one=identity_authority @ PrizeError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    pub prize: Box<Account<'info, Prize>>,
    #[account(init_if_needed,payer=identity_authority,space=8+Binding::INIT_SPACE,seeds=[b"binding",prize.key().as_ref(),&actor_id.to_le_bytes()],bump)]
    pub binding: Box<Account<'info, Binding>>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `cancel_binding`. Only the prize's owner cancels. `award` is optional: an award
/// of this prize to this actor, whose commit window may allow the cancel.
#[derive(Accounts)]
#[instruction(actor_id: u64)]
pub struct CancelBinding<'info> {
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"binding",prize.key().as_ref(),&actor_id.to_le_bytes()],bump=binding.bump)]
    pub binding: Box<Account<'info, Binding>>,
    #[account(constraint=award.prize==prize.key() @ PrizeError::InvalidInput,constraint=award.actor_id==actor_id @ PrizeError::InvalidInput)]
    pub award: Option<Box<Account<'info, Award>>>,
}

/// Accounts of `void_binding`. Only the registrar voids.
#[derive(Accounts)]
#[instruction(actor_id: u64)]
pub struct VoidBinding<'info> {
    pub registrar: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump,has_one=registrar @ PrizeError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,seeds=[b"binding",binding.prize.as_ref(),&actor_id.to_le_bytes()],bump=binding.bump)]
    pub binding: Box<Account<'info, Binding>>,
}

/// Accounts of `pay`. `destination` is the wallet of the actor's payable binding and
/// `destination_token` its associated token account for the prize's mint under the mint's token
/// program, created by `payer` when missing.
#[derive(Accounts)]
pub struct Pay<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=mint @ PrizeError::WrongMint)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"award",prize.key().as_ref(),&award.source_digest],bump=award.bump)]
    pub award: Box<Account<'info, Award>>,
    #[account(mut,seeds=[b"binding",prize.key().as_ref(),&award.actor_id.to_le_bytes()],bump=binding.bump)]
    pub binding: Box<Account<'info, Binding>>,
    #[account(constraint=*mint.to_account_info().owner==token_program.key() @ PrizeError::WrongMint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut,seeds=[b"vault",prize.key().as_ref()],bump=prize.vault_bump,token::mint=mint,token::authority=prize,token::token_program=token_program)]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    /// CHECK: the wallet of the payable binding; the handler compares it to the binding.
    pub destination: UncheckedAccount<'info>,
    #[account(init_if_needed,payer=payer,associated_token::mint=mint,associated_token::authority=destination,associated_token::token_program=token_program)]
    pub destination_token: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Accounts of `reclaim_award`. Only the prize's owner reclaims.
#[derive(Accounts)]
pub struct ReclaimAward<'info> {
    pub owner: Signer<'info>,
    #[account(seeds=[b"config"],bump=config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut,has_one=owner @ PrizeError::Unauthorized)]
    pub prize: Box<Account<'info, Prize>>,
    #[account(mut,seeds=[b"award",prize.key().as_ref(),&award.source_digest],bump=award.bump)]
    pub award: Box<Account<'info, Award>>,
}

#[cfg(test)]
mod build_tests {
    use super::*;

    #[cfg(not(feature = "rehearsal"))]
    #[test]
    fn default_build_keeps_the_full_review_and_payout_periods() {
        assert_eq!(SPLIT_REVIEW, 259_200);
        assert_eq!(MIN_PAYOUT_PERIOD, 1_209_600);
        assert!(!REHEARSAL);
    }

    #[cfg(feature = "rehearsal")]
    #[test]
    fn rehearsal_build_shortens_only_the_review_and_payout_periods() {
        assert_eq!(SPLIT_REVIEW, 60);
        assert_eq!(MIN_PAYOUT_PERIOD, 60);
        assert!(REHEARSAL);
    }

    #[test]
    fn every_other_period_is_the_same_in_both_builds() {
        assert_eq!(ROTATION_DELAY, 604_800);
        assert_eq!(MAX_PAYOUT_PERIOD, 7_776_000);
        assert_eq!(MAX_BINDING_DELAY, 1_209_600);
        assert_eq!(BACKSTOP, 7_776_000);
        assert_eq!(UNCLAIMED_AFTER, 31_536_000);
        assert_eq!(FROZEN_LONG_STOP, 63_072_000);
        assert_eq!(REBIND_DELAY, 259_200);
    }
}
