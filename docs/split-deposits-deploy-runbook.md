# Split deposits: mainnet deployment runbook

Slopbot's card gate can offer a refundable US$5 stablecoin deposit beside a saved
card. `packages/contracts/evm/src/SplitDeposits.sol` holds it: a refund returns all
of it, and a kept deposit pays 75% to the project's wallet and the rest to the fee
wallet in one transaction. The repository owner signs every transaction here; no
agent and no Slop service does. The contract is not upgradeable, and its review was
AI-assisted, not an independent audit.

A deployment moves no tokens and activates nothing. No service reads the contract
until its address is recorded in a separate change. The scripts fix every value:

| Value | Address or amount | Can change later |
| --- | --- | --- |
| Owner | `0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7` | Yes, in two steps |
| Resolver | `0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525` | Yes, by the owner |
| Fee wallet | `0x8f77C37D8650776bFe73c9b12B15209eE15D9b86` | No |
| Project part | 75% | No |
| Reclaim delay | 45 days | No |

If the fee wallet ever moves, deploy a new contract with the new address and record
it. Deposits in the old one still settle there, to the old fee wallet.

## Deploy

From the merged commit, in `packages/contracts/evm`. Leave out `--broadcast` for a
dry run that sends nothing. The keystore password prompt is hidden.

```sh
forge script script/DeploySplitDepositsBase.s.sol:DeploySplitDepositsBase --rpc-url https://base-rpc.publicnode.com --account slop-deployer --broadcast
```

```sh
forge script script/DeploySplitDepositsRobinhood.s.sol:DeploySplitDepositsRobinhood --rpc-url https://rpc.mainnet.chain.robinhood.com --account slop-deployer --broadcast
```

## Check

With `ADDR` and `RPC` for each chain: `owner()`, `resolver()`, `pendingOwner()` (zero),
`feeWallet()`, `PROJECT_BPS()` (7500), `reclaimDelay()` (3888000), `depositCount()` (0),
`depositsPaused()` (false), and

```sh
cast keccak $(cast code $ADDR --rpc-url $RPC)
```

which must be `0xb1dd8da808c78a37773abb6c4b26abda68684e8f9da8d11c9cc033f2128851fc` on both chains. Stop if it
differs. Then publish the source:

```sh
forge verify-contract $ADDR src/SplitDeposits.sol:SplitDeposits --chain-id <8453 or 4663> --verifier sourcify --watch --constructor-args $(cast abi-encode "constructor(address,address,address,uint64)" 0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7 0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86 3888000)
```

Record both addresses, transactions, blocks and the hash in
`packages/contracts/DEPLOY-MAINNET.md`, and set each ledger's contract and start
block in `spec/fees/cardDeposits.md`.
