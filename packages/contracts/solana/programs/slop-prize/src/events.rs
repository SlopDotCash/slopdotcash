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
