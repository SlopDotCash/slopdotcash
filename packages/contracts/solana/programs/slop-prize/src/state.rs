use anchor_lang::prelude::*;

/// The program's one set of keys, created once by the upgrade authority. The four keys are
/// pairwise distinct and never zero; the fee recipient, network and binding delay never change.
/// Each of registrar, identity authority and split signer has at most one pending replacement,
/// zero when none, effective at the matching `_at` time.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub registrar: Pubkey,
    pub identity_authority: Pubkey,
    pub split_signer: Pubkey,
    pub fee_recipient: Pubkey,
    pub network: [u8; 32],
    pub binding_delay: i64,
    pub frozen: bool,
    pub pending_registrar: Pubkey,
    pub pending_identity_authority: Pubkey,
    pub pending_split_signer: Pubkey,
    pub registrar_at: i64,
    pub identity_authority_at: i64,
    pub split_signer_at: i64,
    pub bump: u8,
}

/// Whether new prizes may use `mint`. Set and cleared by the registrar; existing prizes are
/// unaffected by a change.
#[account]
#[derive(InitSpace)]
pub struct AllowedMint {
    pub mint: Pubkey,
    pub allowed: bool,
    pub bump: u8,
}

/// How a prize's money is awarded: an attested merged-work split, or the sponsor's own picks.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum AwardRule {
    Split,
    SponsorPicks,
}

/// One prize and its accounting. Facts above `free` are fixed at creation.
#[account]
#[derive(InitSpace)]
pub struct Prize {
    pub owner: Pubkey,
    pub prize_id: [u8; 32],
    pub mint: Pubkey,
    pub rule: AwardRule,
    pub window_start: i64,
    pub window_end: i64,
    pub payout_deadline: i64,
    pub stated_amount: u64,
    pub free: u64,
    pub reserved_lists: u64,
    pub reserved_principal: u64,
    pub reserved_fees: u64,
    pub accrued_fees: u64,
    pub total_deposited: u64,
    pub total_paid: u64,
    pub total_payout_fees: u64,
    pub total_withdrawn: u64,
    pub total_withdrawal_fees: u64,
    pub picks_batches: u32,
    pub last_pick_source: [u8; 32],
    pub objection_used: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

/// A list of award entries being streamed in by one stager, folded into a Merkle frontier.
/// `first_source` and `last_source` are the sources of the first and last entries staged.
#[account]
#[derive(InitSpace)]
pub struct Staging {
    pub prize: Pubkey,
    pub stager: Pubkey,
    pub count: u32,
    pub total: u64,
    pub first_source: [u8; 32],
    pub last_source: [u8; 32],
    pub frontier: [[u8; 32]; 9],
    pub bump: u8,
}

/// The current split round of a split prize. `released` is set once the owner has taken back
/// the part of a committed split whose awards were never committed.
#[account]
#[derive(InitSpace)]
pub struct Split {
    pub prize: Pubkey,
    pub root: [u8; 32],
    pub total: u64,
    pub count: u32,
    pub round: u32,
    pub proposed_at: i64,
    pub committed_at: i64,
    pub awarded: u64,
    pub objected: bool,
    pub voided: bool,
    pub committed: bool,
    pub released: bool,
    pub bump: u8,
}

/// One committed batch of sponsor picks. `released` is set once the owner has taken back the
/// part of the batch whose awards were never committed.
#[account]
#[derive(InitSpace)]
pub struct PicksBatch {
    pub prize: Pubkey,
    pub batch: u32,
    pub root: [u8; 32],
    pub total: u64,
    pub count: u32,
    pub committed_at: i64,
    pub awarded: u64,
    pub released: bool,
    pub bump: u8,
}

/// One award to one actor for one source. `committed_at` is that of its Split or PicksBatch.
#[account]
#[derive(InitSpace)]
pub struct Award {
    pub prize: Pubkey,
    pub source_digest: [u8; 32],
    pub actor_id: u64,
    pub gross: u64,
    pub fee: u64,
    pub committed_at: i64,
    pub paid: bool,
    pub reclaimed: bool,
    pub bump: u8,
}

/// One wallet binding of an actor.
#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, Default, InitSpace,
)]
pub struct BindingSlot {
    pub destination: Pubkey,
    pub version: u64,
    pub claim_digest: [u8; 32],
    pub activates_at: i64,
    pub cancelled: bool,
}

/// An actor's wallet in one prize: the latest binding and the one in force before it.
#[account]
#[derive(InitSpace)]
pub struct Binding {
    pub prize: Pubkey,
    pub actor_id: u64,
    pub latest: BindingSlot,
    pub prior: BindingSlot,
    pub paid_version: u64,
    pub cancel_count: u8,
    pub bump: u8,
}

/// One award entry of a split or a picks batch.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub struct Entry {
    pub actor_id: u64,
    pub gross: u64,
    pub source_digest: [u8; 32],
}

/// The binding a payment to this actor would use at `now`, as `(destination, version)`: the
/// latest binding once active and uncancelled, or while it waits to activate, the binding in
/// force before it. `None` when that binding is missing or cancelled.
pub fn payable(binding: &Binding, now: i64) -> Option<(Pubkey, u64)> {
    let slot = if now < binding.latest.activates_at {
        &binding.prior
    } else {
        &binding.latest
    };
    (slot.version != 0 && !slot.cancelled).then_some((slot.destination, slot.version))
}
