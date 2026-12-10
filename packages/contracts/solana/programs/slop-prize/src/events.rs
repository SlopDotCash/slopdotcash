use crate::state::AwardRule;
use anchor_lang::prelude::*;

/// The Config was written by the upgrade authority.
#[event]
pub struct ConfigInitialized {
    pub registrar: Pubkey,
    pub identity_authority: Pubkey,
    pub split_signer: Pubkey,
    pub fee_recipient: Pubkey,
    pub network: [u8; 32],
    pub binding_delay: i64,
}

/// The registrar allowed or disallowed a mint for new prizes.
#[event]
pub struct MintAllowed {
    pub mint: Pubkey,
    pub allowed: bool,
}

/// The registrar froze the program.
#[event]
pub struct ProgramFrozen {}

/// The registrar lifted the freeze.
#[event]
pub struct ProgramUnfrozen {}

/// The registrar proposed its successor.
#[event]
pub struct RegistrarTransferProposed {
    pub current: Pubkey,
    pub proposed: Pubkey,
    pub effective_at: i64,
}

/// The registrar withdrew its pending successor.
#[event]
pub struct RegistrarTransferCancelled {
    pub proposed: Pubkey,
}

/// The proposed registrar accepted.
#[event]
pub struct RegistrarTransferred {
    pub previous: Pubkey,
    pub next: Pubkey,
}

/// The registrar proposed a new identity authority.
#[event]
pub struct IdentityAuthorityRotationProposed {
    pub current: Pubkey,
    pub proposed: Pubkey,
    pub effective_at: i64,
}

/// The registrar withdrew its pending identity authority.
#[event]
pub struct IdentityAuthorityRotationCancelled {
    pub proposed: Pubkey,
}

/// The identity authority changed.
#[event]
pub struct IdentityAuthorityRotated {
    pub previous: Pubkey,
    pub next: Pubkey,
}

/// The registrar proposed a new split signer.
#[event]
pub struct SplitSignerRotationProposed {
    pub current: Pubkey,
    pub proposed: Pubkey,
    pub effective_at: i64,
}

/// The registrar withdrew its pending split signer.
#[event]
pub struct SplitSignerRotationCancelled {
    pub proposed: Pubkey,
}

/// The split signer changed.
#[event]
pub struct SplitSignerRotated {
    pub previous: Pubkey,
    pub next: Pubkey,
}

/// An owner created a prize and its token vault.
#[event]
pub struct PrizeCreated {
    pub prize: Pubkey,
    pub owner: Pubkey,
    pub prize_id: [u8; 32],
    pub mint: Pubkey,
    pub window_start: i64,
    pub window_end: i64,
    pub payout_deadline: i64,
    pub rule: AwardRule,
    pub stated_amount: u64,
}

/// A funder deposited into a prize. Depositors get no refund right.
#[event]
pub struct Deposited {
    pub prize: Pubkey,
    pub depositor: Pubkey,
    pub amount: u64,
}

/// The owner withdrew free funds; `fee` stays in the vault as accrued fees.
#[event]
pub struct UnusedWithdrawn {
    pub prize: Pubkey,
    pub destination: Pubkey,
    pub gross: u64,
    pub net: u64,
    pub fee: u64,
}

/// Accrued fees moved to a token account of the fee recipient.
#[event]
pub struct FeesClaimed {
    pub prize: Pubkey,
    pub fee_account: Pubkey,
    pub amount: u64,
}

/// A stager opened a staging account for a prize.
#[event]
pub struct StagingOpened {
    pub staging: Pubkey,
    pub prize: Pubkey,
    pub stager: Pubkey,
}

/// Entries were appended to a staging account; `count` and `total` are the new totals.
#[event]
pub struct EntriesStaged {
    pub staging: Pubkey,
    pub prize: Pubkey,
    pub stager: Pubkey,
    pub added: u32,
    pub count: u32,
    pub total: u64,
}

/// A staging account was closed and its rent returned to its stager.
#[event]
pub struct StagingClosed {
    pub staging: Pubkey,
    pub prize: Pubkey,
    pub stager: Pubkey,
}

/// A split was proposed with the split signer's attestation.
#[event]
pub struct SplitProposed {
    pub prize: Pubkey,
    pub round: u32,
    pub root: [u8; 32],
    pub total: u64,
    pub count: u32,
    pub proposer: Pubkey,
}

/// The owner objected to the pending split; the prize's one objection is used.
#[event]
pub struct SplitObjectionRecorded {
    pub prize: Pubkey,
    pub round: u32,
}

/// The registrar voided the pending split while frozen.
#[event]
pub struct SplitVoided {
    pub prize: Pubkey,
    pub round: u32,
}

/// The split was committed: its total moved from free funds into its reservation.
#[event]
pub struct SplitCommitted {
    pub prize: Pubkey,
    pub round: u32,
    pub root: [u8; 32],
    pub total: u64,
    pub committed_at: i64,
}

/// One award was committed from a split or a picks batch.
#[event]
pub struct AwardCommitted {
    pub prize: Pubkey,
    pub award: Pubkey,
    pub source_digest: [u8; 32],
    pub actor_id: u64,
    pub gross: u64,
    pub fee: u64,
    pub committed_at: i64,
}

/// The owner took back the part of a committed split whose awards were never committed.
#[event]
pub struct UncommittedSplitReleased {
    pub prize: Pubkey,
    pub round: u32,
    pub amount: u64,
}

/// The owner committed a batch of sponsor picks: its total moved from free funds into the
/// batch's reservation.
#[event]
pub struct PicksCommitted {
    pub prize: Pubkey,
    pub batch: u32,
    pub root: [u8; 32],
    pub total: u64,
    pub count: u32,
    pub committed_at: i64,
}

/// The owner took back the part of a picks batch whose awards were never committed.
#[event]
pub struct UncommittedPicksReleased {
    pub prize: Pubkey,
    pub batch: u32,
    pub amount: u64,
}

/// The identity authority bound a wallet for an actor in a prize, accepted by the wallet's own
/// signature. It is payable from `activates_at`.
#[event]
pub struct DestinationBound {
    pub prize: Pubkey,
    pub actor_id: u64,
    pub destination: Pubkey,
    pub version: u64,
    pub claim_digest: [u8; 32],
    pub activates_at: i64,
}

/// The owner cancelled an actor's binding.
#[event]
pub struct BindingCancelled {
    pub prize: Pubkey,
    pub actor_id: u64,
    pub version: u64,
}

/// While frozen, the registrar voided an actor's latest binding and the one before it.
#[event]
pub struct BindingVoided {
    pub prize: Pubkey,
    pub actor_id: u64,
    pub version: u64,
}

/// An award was paid to its actor's binding.
#[event]
pub struct Paid {
    pub prize: Pubkey,
    pub award: Pubkey,
    pub actor_id: u64,
    pub destination: Pubkey,
    pub version: u64,
    pub gross: u64,
    pub net: u64,
    pub fee: u64,
}

/// The owner returned an unpaid award to free funds.
#[event]
pub struct AwardReclaimed {
    pub prize: Pubkey,
    pub award: Pubkey,
    pub gross: u64,
}
