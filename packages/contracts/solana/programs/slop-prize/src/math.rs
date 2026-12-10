use crate::errors::PrizeError;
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
