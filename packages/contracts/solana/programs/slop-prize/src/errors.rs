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
    #[msg("The mint is not allowed for new prizes")]
    MintNotAllowed,
    #[msg("The prize window has ended")]
    WindowClosed,
    #[msg("Free funds are locked until the payout deadline or the backstop")]
    Locked,
    #[msg("Not enough free funds, or the vault holds less than the prize accounts for")]
    InsufficientFreeBalance,
    #[msg("The token transfer did not move the exact amount")]
    TransferFailed,
    #[msg("A source is not strictly greater than the one staged before it")]
    SourceNotIncreasing,
    #[msg("A list may hold at most 500 entries")]
    TooManyEntries,
    #[msg("The Merkle proof does not fit the tree")]
    InvalidProof,
    #[msg("The vault did not fall by exactly the amount sent")]
    SendMismatch,
    #[msg("The attestation is not one Ed25519 signature by the expected key over the expected message in the previous instruction")]
    InvalidAttestation,
    #[msg("Too early")]
    TooEarly,
    #[msg("A split proposal is pending or still in its review period")]
    SplitPending,
    #[msg("The prize's one objection has been used")]
    ObjectionUsed,
    #[msg("The split proposal was objected to")]
    SplitObjected,
    #[msg("The split proposal was voided")]
    SplitVoided,
    #[msg("The split is not committed")]
    SplitNotCommitted,
    #[msg("The split's uncommitted remainder was released")]
    SplitReleased,
    #[msg("The batch's uncommitted remainder was released")]
    PicksReleased,
    #[msg("The binding is missing, stale, cancelled or not accepted")]
    InvalidBinding,
    #[msg("The award's commit delay has not passed")]
    AwardPending,
    #[msg("The owner has cancelled the most bindings allowed between payments")]
    CancelLimit,
    #[msg("The destination is not the wallet of the binding that pays")]
    WrongDestination,
    #[msg("An allowed mint must have 6 decimals")]
    WrongDecimals,
}
