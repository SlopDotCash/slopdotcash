use crate::errors::PrizeError;
use crate::state::{AwardRule, Prize};
use crate::BACKSTOP;
use anchor_lang::prelude::*;

/// Each award and each withdrawal pays 1/50 (2%) of its gross to the fee recipient.
pub const FEE_DIVISOR: u64 = 50;

/// The 2% fee on one award or one withdrawal of `gross`, rounded up, so splitting an amount
/// into pieces never lowers the fee.
pub fn fee_for(gross: u64) -> u64 {
    gross.div_ceil(FEE_DIVISOR)
}

/// Checked `a + b` for token amounts.
pub fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b)
        .ok_or_else(|| error!(PrizeError::Arithmetic))
}

/// Checked `a - b` for token amounts.
pub fn sub(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b)
        .ok_or_else(|| error!(PrizeError::Arithmetic))
}

/// Checked `a + b` for timestamps and durations.
pub fn add_i64(a: i64, b: i64) -> Result<i64> {
    a.checked_add(b)
        .ok_or_else(|| error!(PrizeError::Arithmetic))
}

/// Checked `a - b` for timestamps and durations.
pub fn sub_i64(a: i64, b: i64) -> Result<i64> {
    a.checked_sub(b)
        .ok_or_else(|| error!(PrizeError::Arithmetic))
}

/// Whether the owner may withdraw free funds at `now`: always from the window end plus
/// `BACKSTOP`; before that, from the payout deadline for a sponsor-picks prize, and for a split
/// prize only once its split is committed. Same rule as `withdrawableNow` on EVM.
pub fn withdrawable_now(prize: &Prize, split_committed: bool, now: i64) -> bool {
    if (now as i128) >= prize.window_end as i128 + BACKSTOP as i128 {
        return true;
    }
    if now < prize.payout_deadline {
        return false;
    }
    prize.rule == AwardRule::SponsorPicks || split_committed
}

/// Everything the vault must hold for a prize: free funds, reserved lists, reserved principal
/// and fees of committed awards, and accrued fees.
pub fn held(prize: &Prize) -> Result<u64> {
    add(
        add(
            add(prize.free, prize.reserved_lists)?,
            prize.reserved_principal,
        )?,
        add(prize.reserved_fees, prize.accrued_fees)?,
    )
}
