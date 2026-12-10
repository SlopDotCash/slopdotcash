use anchor_lang::prelude::*;

/// Every refusal the program makes. New variants are only ever appended, so existing codes
/// never move.
#[error_code]
pub enum PrizeError {
    #[msg("The signer is not allowed to do this")]
    Unauthorized,
    #[msg("An input is outside what the program accepts")]
    InvalidInput,
    #[msg("A key is zero or equal to another Config key")]
    InvalidKey,
    #[msg("The binding delay must be 0 to 14 days")]
    InvalidDelay,
    #[msg("Only the program upgrade authority can initialize the Config")]
    NotUpgradeAuthority,
    #[msg("A rotation of this key is already proposed")]
    RotationPending,
    #[msg("No rotation of this key is proposed")]
    NoRotationPending,
    #[msg("The rotation delay has not passed")]
    RotationNotReady,
    #[msg("The program is frozen")]
    Frozen,
    #[msg("The program is not frozen")]
    NotFrozen,
    #[msg("Mint or token program is not supported")]
    WrongMint,
    #[msg("Token extension or authority is outside the approved metadata-only policy")]
    UnsupportedTokenExtension,
    #[msg("Arithmetic overflow")]
    Arithmetic,
}
