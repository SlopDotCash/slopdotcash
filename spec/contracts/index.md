# On-chain escrow contracts

The contracts of `packages/contracts`: the EVM escrow factory and vaults
and the non-upgradeable prize factory and vaults under `evm/`, and the
Solana Anchor escrow and prize programs under `solana/`. Each specification models the contract's own state from its source, every
revert as a refused event, and the invariants the code maintains. Off-chain
settlement, evidence and signer rules stay in [settlement](../settlement/);
the referral distributor is [its own contract model](../settlement/referralDistributor.md).

- [Escrow ledger shared by both chains](./ledger.md)
- [EVM project escrow](./evmEscrow.md)
- [EVM prize vaults](./evmPrize.md)
- [EVM human-check deposits](./humanCheckDeposits.md)
- [Solana project escrow program](./solanaEscrow.md)
- [Solana prize program](./solanaPrize.md)
