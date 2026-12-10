//! Split signer attestations of splits and of sponsor picks: the signed message layouts and the
//! Ed25519 instruction check.
use crate::errors::PrizeError;
use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::instructions::{
    load_current_index_checked, load_instruction_at_checked,
};

/// The native Ed25519 signature verification program.
pub const ED25519_PROGRAM: Pubkey =
    anchor_lang::solana_program::pubkey::pubkey!("Ed25519SigVerify111111111111111111111111111");

/// First bytes of every split attestation message.
pub const SPLIT_PREFIX: &[u8] = b"slop-prize-split-v1";

/// First bytes of every sponsor picks attestation message.
pub const PICKS_PREFIX: &[u8] = b"slop-prize-picks-v1";

/// The message the split signer signs to attest a split: the prefix, this program, the prize,
/// the Config network, the award root, the total (u64 LE), the entry count (u32 LE) and the
/// round (u32 LE).
pub fn split_message(
    prize: &Pubkey,
    network: &[u8; 32],
    root: &[u8; 32],
    total: u64,
    count: u32,
    round: u32,
) -> Vec<u8> {
    message(SPLIT_PREFIX, prize, network, root, total, count, round)
}

/// The message the split signer signs to attest a batch of sponsor picks: the picks prefix,
/// then the same fields as a split message with the batch number (u32 LE) in place of the
/// round.
pub fn picks_message(
    prize: &Pubkey,
    network: &[u8; 32],
    root: &[u8; 32],
    total: u64,
    count: u32,
    batch: u32,
) -> Vec<u8> {
    message(PICKS_PREFIX, prize, network, root, total, count, batch)
}

fn message(
    prefix: &[u8],
    prize: &Pubkey,
    network: &[u8; 32],
    root: &[u8; 32],
    total: u64,
    count: u32,
    number: u32,
) -> Vec<u8> {
    [
        prefix,
        crate::ID.as_ref(),
        prize.as_ref(),
        network,
        root,
        &total.to_le_bytes(),
        &count.to_le_bytes(),
        &number.to_le_bytes(),
    ]
    .concat()
}

/// Requires that the instruction just before the current one is an Ed25519 program check of
/// exactly one signature by `signer` over exactly `message`, with every offset inside that
/// instruction's own data. The Ed25519 program fails the transaction if the signature is bad.
/// Same logic as `verify_attestation` in `slop-escrow`.
pub fn verify(instructions: &UncheckedAccount, signer: &Pubkey, message: &[u8]) -> Result<()> {
    let info = instructions.to_account_info();
    let current = load_current_index_checked(&info)?;
    require!(current > 0, PrizeError::InvalidAttestation);
    let check = load_instruction_at_checked(current as usize - 1, &info)?;
    let data = &check.data;
    require!(
        check.program_id == ED25519_PROGRAM
            && check.accounts.is_empty()
            && data.len() >= 16
            && data[0] == 1,
        PrizeError::InvalidAttestation
    );
    let field = |at: usize| u16::from_le_bytes([data[at], data[at + 1]]) as usize;
    let (public_key, message_at, size) = (field(6), field(10), field(12));
    require!(
        field(4) == u16::MAX as usize
            && field(8) == u16::MAX as usize
            && field(14) == u16::MAX as usize
            && public_key + 32 <= data.len()
            && message_at + size <= data.len()
            && &data[public_key..public_key + 32] == signer.as_ref()
            && &data[message_at..message_at + size] == message,
        PrizeError::InvalidAttestation
    );
    Ok(())
}
