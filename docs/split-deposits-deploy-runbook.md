# Split deposits: mainnet deployment runbook

Slopbot's card gate can offer a refundable US$5 stablecoin deposit beside a saved
card. `packages/contracts/evm/src/SplitDeposits.sol` holds it: a refund returns all
of it, and a kept deposit pays 75% to the project's wallet and the rest to the fee
wallet in one transaction. Since 26 December 2026 every new ask names the fee wallet
as its kept-to address, so the whole deposit reaches the fee wallet and Slop
plans to pay a sharing project its part. Payouts have not started. The repository owner signs every transaction here; no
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

If the fee wallet ever moves, settle or send back the open deposits, then deploy new
contracts on both chains and follow "Move to a new contract" below for both in one
release: an ask has one kept-to address for every chain, so a deposit with no project
part would otherwise pay 75% to the old fee wallet, which never counts as fee income.

## Deploy

From the merged commit, in `packages/contracts/evm`. Leave out `--broadcast` for a
dry run that sends nothing. The keystore password prompt is hidden.

```sh
forge script script/DeploySplitDepositsBase.s.sol:DeploySplitDepositsBase --rpc-url https://base-rpc.publicnode.com --account slop-deployer --sender 0x5d9823205961809c02ddeb9e736254367706eEDe --broadcast
```

```sh
forge script script/DeploySplitDepositsRobinhood.s.sol:DeploySplitDepositsRobinhood --rpc-url https://rpc.mainnet.chain.robinhood.com --account slop-deployer --sender 0x5d9823205961809c02ddeb9e736254367706eEDe --broadcast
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
block together in `spec/fees/cardDeposits.md`, checking `feeWallet` is the
contract's own. The start block is the deployment block, never 0: an entry with one
of the two missing is left out and logged as unset. Before each send the Worker
reads the contract's fee wallet, project part and resolver, and stops that ledger
alone if one differs.

## Move to a new contract

A ledger name belongs to one contract for good, because its scan position and
deposit ids are kept under that name. Never edit the contract of an existing entry
and never empty it: deposits already paid there would stop settling.

1. Deploy and check the new contract as above.
2. In `spec/fees/cardDeposits.md`, set `closed: true` on the old entry and leave
   the rest of it as it is.
3. Add an entry with a new name (`base-split-2`), the same chain, the new contract,
   its deployment block and its own fee wallet.
4. Run `pnpm gen` and release.

The pages then offer only the new contract. The old one keeps settling, a late
deposit included, and its income is still counted with its own fee wallet.

## Stop taking deposits

Set `closed: true` on the entry and release; what it holds keeps settling. To stop
the contract itself, the owner calls `pauseDeposits(true)`; refunds, kept deposits
and reclaims go on. To stop the whole card gate, see below.

## Order and emergency stop

Publish the addresses in a later release than the one that brought migration
`0280_card_deposits.sql` and the matching Slopbot and card service. After that, never
roll the card service back past it: an older one could charge a card for a pull request
whose deposit was kept.

Never roll the fee converter (`slop-fee-converter`) back past the release of
26 December 2026 that counts only Slop's quarter of a shared deposit, once Slopbot
has asked for one. An older converter counts the whole deposit as Slop's income, so
the buyback could spend the project's part. Pause instead.

Never roll the fee converter back once it has signed a payment to a project
(`project_payments` has a row with a `tx_id`). An older converter does not know that
payment: it would not follow it, could take its place in line with another send, and
does not keep the projects' part apart from the money the buyback spends. To stop
payments, set `PROJECT_PAYMENT_MODE` to `record` or `off` and release. A signed payment
is still followed. While the switch has only ever been `record`, nothing was signed
and the paragraph above is the only limit.

To stop, set `CARD_MODE` to `paused` and release. Paused offers nothing and keeps
nothing, and deposits still go back. Do not use `off` once an address is published: it
settles nothing, and payers would have to wait 45 days to take their deposits back
themselves.

## Decide a payment

An email says when a payment to a project does not match its record, or is held. Its
network pays nobody else until it settles. Nothing is ever sent twice, so there is
time to look.

1. Find the row in `project_payments` by the number in the email, and its `tx_id` on
   the network's explorer (`https://basescan.org/tx/...`,
   `https://robinhoodchain.blockscout.com/tx/...`).
2. If the explorer shows the transfer and our node does not, fix the node's endpoint.
   The payment then settles by itself. Decide nothing.
3. Otherwise add one line to `paymentDecisions` in
   `apps/fees/src/projectPayments/decisions.ts`, have it reviewed, and release it:

```ts
{ payment: 12, txId: "0x...", outcome: "paid", reason: "What was seen, where, and who looked." },
```

- `paid`: the project has its money. The deposits are closed and the person's yearly
  total counts the recorded amount.
- `failed`: the project does not have it. The deposits go into a new payment a day
  later, so be sure. For a payment that is missing, `usedBy` must also name the
  other transaction of the fee wallet that used the same nonce; the Worker checks it
  on chain and does nothing if it is wrong.

The reason needs at least 20 characters and is kept with the payment. A line stays in
the file; it can act only once.
