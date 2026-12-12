# SLOP buyback and burn: design, review and evidence

Owner decision, 10 November 2026 ([PRD section 6](slop-product-requirements.md#slop-buyback-and-burn)).
The original policy used half of fee income to buy SLOP on Robinhood Chain
and burned half of what it bought. The 5 December 2026 owner decision
(#4066) allocates all verified fee income to SLOP, burns a quarter of all
acquired SLOP and keeps three quarters for the treasury. The 6 December 2026
owner decision replaces that burn: the quarter, less every burn committed,
is the contributor share, computed for each closed UTC month by project
weight and Points
([PRD section 6, "SLOP contributor distribution"](slop-product-requirements.md#slop-contributor-distribution)),
and no new burn is signed. The share never falls below zero. While committed
burns stay within the quarter, the three quarters stay treasury-held SLOP;
burns beyond the quarter are possible only under the half rule still running
from `main`, and how they are attributed is an open owner decision. Under
the owner decisions of 11 December 2026 each month's filing is stored from
December 2026, the first distributed month, which includes the unburned
quarter acquired since 12 November 2026. The fee-wallet key funds only the
pinned contributor distributor and a separate distribution root-posting key
posts its roots ("Approve both, dry_run"); both stay in dry run, and no SLOP
moves, until the owner's activation (PRD BUY-13 to BUY-16). The deployed production Worker, released from
`main`, keeps its released behaviour (the 10 November rule, including its
burn of half of the acquired SLOP) until this change is promoted to `main`.
The pool that release deploys starts with burns ended
([the pool specification](../spec/fees/buybackPool.md) models that release
boundary as `endBurns`; no workflow step sends it); from then the Worker
decides and signs no new burn. A burn signed
before that may still land and settles from its finalized receipt.
[The buyback pool specification](../spec/fees/buybackPool.md) and the buyback
distribution specification (`spec/fees/buybackDistribution.md`) define the
current rule. Sections below that describe halves record the original design
and its evidence.
This document records the original research, the contract review, the design,
the state models and the local evidence. The operating instructions are in the
[fee-converter guide at revision 264744380](https://github.com/SlopDotCash/slopdotcash/blob/264744380dd5ca98fbeffb394b98711be07f4e9b/workers/fee-converter/README.md#slop-buyback),
the last revision that carries it.

`BUYBACK_MODE` is `live` in the production Worker configuration from
`2026-11-12T00:00:00.000Z`, by operator decision of 12 November 2026, and `off`
on staging. This records the configured mode, not completed operational
qualification. The dry-run period and the small verified first order were not
run: no fee income existed to run them. The first real order still has to be
verified (fee-converter guide, "Turn on the buyback", step 5).

### Qualification review, 12 November 2026

Read-only checks on 13 November UTC (12 November in New York) used
source `c394539682694b634586f83da3bb727d7f7cf095`, the published fee wallet and
no signing key. TLS verification remained enabled.

- The locally configured Robinhood Chain endpoint returned chain 4663 and
  contract state at finalized block `0x6bcc0a8`, hash
  `0x525e652db8b0eae162586ee1f2c3c1904afda287af226f6844060a14ad64ffb8`.
  The fee wallet held 0.01 ETH, zero USDG and zero SLOP at that block. This
  proves that endpoint's read capability, not the endpoint installed in the
  deployed Worker.
- Prospective 500-USDC bridge quotes from Base and Ethereum named the fee
  wallet as receiver on chain 4663. Quoted costs were below the 1.5% limit.
  A prospective 25-USDG purchase quote stayed below the 3% price-impact limit.
  These quotes were not submitted and were not entered as fee income.
- A burn simulation refused with the wallet's zero SLOP balance. No approval,
  bridge order, purchase or burn was signed or broadcast.
- Cloudflare reported deployment `6c818831-1d58-481c-a937-6e2ed8a7932c`,
  with version `9b96ccab-bb7f-4438-aab7-e4cab1cce05f` at 100%, annotated as
  release `d53738061e8fef8275d0acacfd2f7fb60fa215d1`. Its buyback mode,
  activation instant, limits and enabled networks matched the reviewed
  configuration. This checked settings and deployment metadata; it was not
  an independent comparison of the deployed program bytes.
- The authenticated production admin report returned no recorded
  fee-conversion or buyback rows and no totals. This is an empty recorded
  journal, not proof that no unrecorded chain activity occurred. The installed
  endpoint's finalized-state capability was unverified at this check. No
  eligible fee income was established for a live qualification order.

### Production readiness check, 15 November 2026 UTC

- The production Worker matched the reviewed buyback settings. Its normal
  01:00 UTC recovery tick read the deBridge destination at finalized Robinhood
  Chain block `114570998`. Two independent public endpoints confirmed that
  block and its hash. One also confirmed the destination read.
- Finalized balances showed 0.01 ETH in each enabled fee wallet on Base,
  Ethereum, and Robinhood Chain. These balances covered the configured native
  ceilings for one Base or Ethereum approval and bridge, and one Robinhood
  claim, approval, purchase, and burn. The Base and Ethereum fixed bridge fees
  both equaled the approved 0.001 ETH cap.
- The production journal and scoped finalized checks showed no eligible first
  order, fill, purchase, or burn. A live order still needs a current quote and
  a check of the journal reservations.

Qualification remains pending. Reconcile the production journal and deployed
configuration first. Use only verified eligible fee income for the first
order. Do not seed production fee records or use an unrelated deposit as
income. Keep the approved activation instant and limits unless a reviewed
change explicitly changes them. Check the first live deposit, actual taker
fill, purchase and burn against finalized chain evidence before reporting
success; prospective quotes and fork fills do not replace those checks.

## What the decision means in numbers

| Fee                                      | Fee rate | Buyback share (#4066) | Under the 10 November rule |
| ---------------------------------------- | -------- | --------------------- | -------------------------- |
| Ordinary award or unused-fund withdrawal | 2%       | 2% of gross           | 1% of gross                |
| Private security bounty (75/25 split)    | 25%      | 25% of gross          | 12.5% of gross             |

The #4066 share applies to cumulative income from the activation instant, so
it also reaches income received before 5 December 2026 once its release
ships; whether it should is an open owner decision (PRD section 9). Under
the 6 December 2026 decision, a quarter of all acquired SLOP, less every burn
committed and never below zero, is the contributor share and the rest is
treasury-held; how burns beyond the quarter under the half rule are
attributed is an open owner decision. The
5 December rule recorded a burn of a quarter; the 10 November rule burns
half, and the deployed production Worker keeps that rule until this change is
promoted to `main`, whose released pool starts with burns ended.

Every fee reaches a network fee wallet the same way: a vault's `claimFees`
(EVM) or `claim_fees` (Solana) for ordinary and bounty vaults, or the fee leg
of a direct award. The contracts already take the right amount, so the buyback
is one rule on what the fee wallet receives: all of it under #4066, half of it
under the 10 November rule.

## Facts established before the design

Each fact was read on chain through a public RPC, or from the named primary
source, on 10 November 2026.

| Fact                                                                                                                                                                                                     | How it was established                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| SLOP is `0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae` on chain 4663: "Slop Cash", 18 decimals, supply 100,000,000, not a proxy.                                                                           | `eth_getCode`, `name`, `symbol`, `decimals`, `totalSupply`, ERC-1967 slot.                                                                  |
| SLOP has `mint(address,uint256)`, `burn(address,uint256)`, `pause`, `unpause` and an owner. It has no `burn(uint256)` and no permit.                                                                     | Selector scan of the runtime bytecode.                                                                                                      |
| `burn(address,uint256)` is owner-only. A holder's call reverts with `OwnableUnauthorizedAccount`.                                                                                                        | `eth_call` from a holder.                                                                                                                   |
| A transfer to the zero address reverts. A transfer to `0x…dEaD` succeeds.                                                                                                                                | `eth_call`; and the fork test, which also shows `totalSupply` unchanged.                                                                    |
| The owner `0x9602…d1a2` is a beacon proxy that holds SLOP and USDG. Its source is not published.                                                                                                         | `eth_getCode`, beacon and implementation reads.                                                                                             |
| Paxos USDG on chain 4663 is `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, 6 decimals. A second token named "Paxos USDG" exists and is not it.                                                            | [Paxos USDG mainnet addresses](https://docs.paxos.com/guides/stablecoin/usdg/mainnet); on-chain `decimals`.                                 |
| Robinhood Chain has no Circle USDC and no CCTP.                                                                                                                                                          | [Circle CCTP supported chains](https://developers.circle.com/cctp/cctp-supported-blockchains).                                              |
| The deepest SLOP liquidity is a Uniswap v4 SLOP/USDG pool with a 1% fee and a hook; smaller v4 and v3 pools exist. A 1,000 USDG purchase moved the price about 1.4% including the fee; 5,000 about 2.9%. | Uniswap v4 Quoter calls; the pools were hours old.                                                                                          |
| KyberSwap routes USDG to SLOP on chain 4663 through the router `0x6131…37b5` already pinned for Base and Ethereum, and prices both tokens in USD.                                                        | Live `routes` responses; `eth_getCode`; the fork test executes its built calldata.                                                          |
| deBridge DLN delivers USDG on chain 4663 from Base, Ethereum and Solana. `DlnSource` is `0xeF4f…EB66`, `DlnDestination` is `0xE735…dd7f`, the Solana program is `src5qy…Hr4`.                            | Live `create-tx` responses; `eth_getCode` on each chain; the fork and validator tests run the deployed code.                                |
| The DLN ABI fragments and status enums used here match the published contracts.                                                                                                                          | [deployed contracts](https://docs.debridge.com/dln-details/overview/deployed-contracts), linking each address to its explorer: `DlnSource.sol`, `DlnDestination.sol`, `DlnOrderLib.sol`; the fork test. |
| The public Robinhood Chain RPC does not serve contract state at its finalized block.                                                                                                                     | `eth_call` at `finalized` returned `historical state … is not available`.                                                                   |

## Why these routes

**Bridge: deBridge DLN.** The order itself names its receiver, arrival asset,
amount and destination chain, so each can be compared with the Worker's own
decision before signing. This remains the implemented and approved bridge.
The initial comparison was made on 10 November. The
[17 November route review](slop-buyback-route-review-2026-11-17.md) supersedes
its claims about Relay's opaque order identity and Across's advertised asset
support: current Relay protocol data can bind the actual deposit to canonical
order terms, while an Across announcement alone does not prove a usable
Solana-to-Robinhood USDG quote. No alternative bridge is activated by that
research. A new route needs its own reviewed signer, refund, accounting and
qualification changes.

**Purchase: KyberSwap.** It is the route the converter already uses and
reviews on the EVM networks: one pinned router, decoded calldata, a signed
minimum and a simulation. It follows SLOP liquidity if it moves between pools.
A direct Uniswap v4 call would pin one pool of a token that was hours old.

**Burn: transfer to `0x…dEaD`.** The token offers its holders no burn. The
burn address balance is the public record; `totalSupply` does not fall.
Since the owner's 4 December 2026 decision, `/buyback` also publishes the
burn ledger (`GET /api/v1/buyback/ledger`). It pages every live, finalized
bridge order, purchase and burn with its transaction. The totals show the
SLOP bought and burned. A separate balance read reports the fee wallet's
SLOP at the verified finalized Robinhood Chain block. Kept SLOP deposits
burned by the deposit contract are outside the buyback totals. See
[Publish the burn ledger](../spec/fees/feeReport.md#story-publish-the-burn-ledger).

## Flow

The flow since the owner decisions of 5 and 6 December 2026:

```text
Base / Ethereum / Solana                        Robinhood Chain (4663)
------------------------                        ----------------------
vault fees -> fee wallet                        vault fees -> fee wallet
other tokens -> USDC (existing)
all USDC fee income
  -> exact approval (EVM)
  -> deBridge DLN order  ---- taker fills ---->  USDG arrives, credited once
                                                 arrival in full + all fees
                                                   -> exact approval -> swap -> SLOP
                                                 a quarter of acquired SLOP: the
                                                   monthly contributor share, held
                                                   in the fee wallet until a live
                                                   root needs it, then sent to the
                                                   pinned distributor (no burn)
                                                 three quarters: treasury-held SLOP
```

Every amount is a share of a cumulative verified total, less what the journal
has already committed:

- Bridge: `income − bridged`, where bridged counts every signed order not
  proven failed or refunded. Income is cumulative from the activation
  instant, so under #4066 income received before 5 December 2026 also counts
  in full; whether it should is an open owner decision (PRD section 9).
- Purchase of one asset: `arrivals + fees − purchased`.
- Contributor share: `floor(floor(acquired / 2) / 2) − burns committed`,
  cumulative over everything acquired. A month's amount, from the first
  distributed month, is that share at the month's close less everything
  earlier filings placed, so what a month carries is offered again the next
  month and nothing is placed twice. Treasury-held: everything acquired less
  the quarter. Because the share is cumulative, the first filed month offers
  every unburned quarter acquired before it; by owner decision of 11 December
  2026 that month is December 2026, backlog included.

A retry, a restart or a repeated run therefore cannot take a share twice.
Shares are read as shares of what the buyback acquired, not of the balance on
each run: the second reading would take the retained SLOP again every time.
The original design used `floor(income × 50%)`, `floor(fees × 50%)` and a burn
of `floor(acquired × 50%) − burned`; the models and evidence below were
recorded under that rule.

A source network waits for an order's proven arrival or refund before opening
another order, including when new fees arrive after its deposit finalizes.
Each bridge signature rechecks the cost against its final native reservation,
the fixed protocol fee, and the spread. Prior approvals and failed sends since
the previous successful deposit remain in this cost. Same-nonce EVM attempts
count their greatest unresolved ceiling, then their finalized cost; Solana
attempts have separate sequences and add their costs. Before an EVM approval,
the check also leaves room for the following order's full native ceiling.
This can make a small order wait until its income or gas price permits it.

Purchase value consumes the run cap immediately after the signed journal row
is stored, even if broadcasting or recording the broadcast result then fails.

## Contract review: no upgrade is needed

| Contract                                          | Review                                                                                                                                                                                                                                                                                                                                 | Change         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `ProjectEscrow` (EVM, ordinary and bounty vaults) | The fee recipient is fixed at initialization. Ordinary fees are `ceil(gross / 50)`; a bounty award commits its 25% share as the fee. Both accrue in `accruedFees`, and the permissionless `claimFees()` sends them only to the fee recipient with an exact-transfer check. The vault has no knowledge of what the recipient does next. | None.          |
| `EscrowFactory`                                   | Supplies the fee recipient to new vaults and refuses it as upgrade or identity authority.                                                                                                                                                                                                                                              | None.          |
| `slop-escrow` (Solana)                            | The same model: `accrued_fees` per project, `claim_fees` pays only a token account owned by the Config's fee recipient.                                                                                                                                                                                                                | None.          |
| `ReferralDistributor`                             | Holds and distributes the program token for referrals. It takes no fee and has no link to the fee wallets.                                                                                                                                                                                                                             | None.          |
| SLOP token                                        | Not a Slop contract. Its owner can pause and mint. A pause stops purchases and burns until it ends.                                                                                                                                                                                                                                    | None possible. |

Splitting the fee on chain was considered and rejected. It would mean a new
fee recipient contract on four networks and an upgrade or redeployment of
every vault, to enforce a rule that the fee wallet's own key could still
bypass after the fees arrive. A dedicated buy-and-burn contract on Robinhood
Chain was also considered. It would make the purchase and burn atomic, but it
adds a contract to deploy and review, pins one pool, and still does not bound
the hot key. Both remain possible later without changing the accounting here.

The one schema change is migration `0121`: the fee journal accepts the kinds
`bridge`, `buyback` and `burn` and the route `debridge`; a new
`fee_bridge_outcomes` table holds one proven outcome per deposit; and native
gas reservations carry a purpose, so Solana bridge orders have their own
limits.

## What the fee-wallet key may newly sign

Only these, each journaled before broadcast and checked against the Worker's
own decision first:

1. `approve(DlnSource, amount)` on USDC, for exactly one order's amount.
2. `DlnSource.createSaltedOrder` (EVM) or `create_order_with_nonce` (Solana)
   that delivers USDG on chain 4663 to the Robinhood fee wallet, with that
   wallet as order authority and the source fee wallet as refund beneficiary.
3. On Robinhood Chain: `claimFees()` on reviewed vaults, `approve(router,
amount)` for exactly one purchase, the checked KyberSwap swap into SLOP with
   the fee wallet as receiver, and `transfer(0x…dEaD, amount)` on SLOP.

The Worker does not cancel orders or sweep funds. It sent SLOP only to the
burn address until the owner decision of 6 December 2026; under that
decision it sends no new burn. Under the owner decision of 11 December 2026
("Approve both, dry_run") the Robinhood Chain key may also transfer SLOP, and only SLOP, to
the pinned contributor distributor in exactly the amount the newest live tree
needs (PRD BUY-15, signer table); it stays in dry run until the owner's
activation. For a burn journaled earlier it signs
only the same-nonce fee replacement, with unchanged content. Until this change
is promoted to `main`, the deployed production Worker keeps its released burn
(half of the acquired SLOP under the 10 November rule); the pool that
release deploys starts with burns ended, and no new burn is decided or
signed. Owner decision, 11 December 2026: service-key burns stop through this
change merged into `develop` and then a promotion pull request to `main`, not
by a separate configuration pause.

## State models

Four Quint models cover the buyback (`formal/models/fees/`). Each passed type
check, its scenarios, 500 seeded traces and exhaustive TLC exploration of its
finite graph.

| Model                     | What it covers                                                                                                                                                                   | Distinct states |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `buyback_accounting`      | Source-network money: income, the then half share, one open order through arrival or refund, lost responses, failure, deposit, arrival credit, refund, owner sweeps.                                            | 2,096           |
| `buyback_slop_accounting` | Original Robinhood money: arrivals in full, fees at half, purchases, the burn of half of everything acquired, failures, owner sweeps.                                                     | 126,533         |
| `buyback_bridge_order`    | One order from proposal to outcome: bad proposals, exact-byte checks, changing total cost, approval and replacement, uncertain sends, fill, owner cancellation, refund, leases, one outcome per deposit. | 7,524           |
| `buyback_market`          | The Robinhood run: mode combinations, key loading, the fee claim, approval and swap, a moving price, a paused token, reverted sends.                                             | 1,408           |

The arithmetic in `verified-buyback.ts` is proved in Dafny through
LemmaScript: the share is a floor that never exceeds income, an entitlement
plus what is committed never exceeds the share, a send never exceeds its
entitlement, balance or cap, and the burn never exceeds the burn share.

These are abstract models. They do not prove that the implementation refines
them, and they assume the bridge and token contracts behave as published.

## Local evidence

| Check                                                         | Command                                                   | Result on 10 November 2026                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy, journal constraints, configuration, order validators  | `bun test ./workers/fee-converter/buyback.test.ts`        | 29 tests pass                                                                                                                                                                                                                                                                         |
| Whole cycle on forks of Base, Ethereum and Robinhood Chain    | `bun run test:fee-converter:buyback`                      | Pass: 1,000.000001 USDC of fee income per source gave one 500 USDC order each; both fills credited once; 1,097.75 USDG bought 52,590 SLOP; exactly half burned. A second Base order was cancelled by the fee wallet, refunded in full by `DlnSource`, released once and bridged again |
| Solana order on a local validator with the cloned DLN program | `bun run test:fee-converter:buyback:solana`               | Pass: 500 USDC escrowed in the order's derived account; 0.0202 SOL native cost settled under purpose `bridge`                                                                                                                                                                         |
| State models                                                  | `node scripts/check-formal.mjs [--verify] --model=<name>` | Pass for all four                                                                                                                                                                                                                                                                     |
| Arithmetic proofs                                             | `bun run lemmascript:check`                               | `verified-buyback`: 122 obligations verified                                                                                                                                                                                                                                          |

The fork and validator runs use throwaway keys and send nothing to a public
network. They seed fee income, impersonate the deBridge taker for the fill,
and use harness gas budgets and slippage, as each file's header explains.

## What local testing cannot show

- **A live fill.** A real taker must choose to fill a real order. The first
  live order should be small.
- **deBridge's cross-chain message.** The fork test cancels a real order through `DlnDestination` and the real `DlnSource` pays the refund, but the message between the two chains is delivered by a stub at deBridge's CallProxy address. A refund from Solana is tested only against stand-ins and the published status values.
- **The hook on the main SLOP pool.** Its `beforeSwap` logic is unpublished.
  Every swap is simulated before signing, and the fork test executed real
  swaps through it.
- **Production gas budgets.** Anvil suggests a 1 gwei priority fee, so the
  harness uses wider native budgets. On Ethereum, a 700,000-gas order exceeds
  the 0.001 ETH transaction ceiling above about 1 gwei of maximum fee; such an
  order is refused and retried on a later scan.
- **Third-party claims.** Anyone may call `claimFees`. A USDC fee that another
  caller claims reaches the wallet without a journal row and is not counted as
  income. The buyback then takes less than its share, never more.

## Owner decisions

The original values were confirmed by the owner on 10 November 2026 (PRD
section 6 table). The code holds no fallback for any of these values.

1. Every limit in the configuration table, including the minimum order of 500
   USDC and the 1.5% bridge cost limit.
2. The Solana order ceiling of 0.05 SOL per order and 0.1 SOL per day, which is
   separate from and larger than the fee-conversion budget.
3. The burn took half of the SLOP the buyback acquired, once. The retained
   half was never burned again. Replaced on 5 December 2026 (a quarter
   burned) and on 6 December 2026 (no burn; the quarter is the monthly
   contributor share).

Owner decisions, 16–17 November 2026: start new buyback checks with at least
25 USD of available buyback funds, lower the bridge minimum to 25 USDC, and
allow at most 10% total bridge cost. This replaces the original 500 USDC and
1.5% values. Available funds retain the fee allocation then in force, prior
commitments, wallet-balance and value-cap checks. The cost cap includes
spread, fixed fees, rent and network fees; all costs must be priced before a
send. Purchase slippage, native ceilings, the 25 USDG purchase minimum and
the 5 USDG minimum burn value retained their existing limits. Reconcile old
orders, refunds and arrivals independently of the new-order threshold.

On 5 December 2026 the owner set the buyback share to all verified fee
income and the burn to a quarter of all acquired SLOP, with three quarters
held for the treasury
([#4066](https://github.com/SlopDotCash/slopdotcash/issues/4066)). On
6 December 2026 the owner replaced that burn with a monthly distribution of
the quarter to contributors: projects weighted by the stablecoin their vault
reserved or paid that month, at most 20% of the month's amount to one
project, a quarter of each project's part to its maintainers and the rest by
that month's accepted-work Points. The fee wallet signs no burn. On
11 December 2026 the owner approved the fee-wallet key's funding of the pinned
contributor distributor and a separate distribution root-posting key, both in
dry run until activation, and set December 2026, backlog included, as the
first distributed month. PRD section 9 lists the decisions still open.

On 6 December 2026, the owner approved lowering the purchase minimum from
25 USDG to 22.5 USDG. A 25 USDC order can arrive as 22.5 USDG at the 10%
bridge cost cap, so a single minimum order can clear the purchase threshold.
The route review of 17 November quoted 24.276237 USDG, which also clears the
new minimum. The purchase uses `minimumPurchase` in `spec/fees/buybackPool.md`.
[#4067](https://github.com/SlopDotCash/slopdotcash/issues/4067)

Set at activation (operator decision, 12 November 2026):

1. The activation instant is `2026-11-12T00:00:00.000Z`. Fees finalized before
   it never enter the buyback.

Still open:

2. Whether the Worker should later be allowed to cancel unfilled orders. It is
   not, today.
3. The contributor distribution's per-project cap (20% today; the owner sets
   it and a change applies from the next month), the weight of token pools,
   how burns beyond the quarter under the half rule are attributed, the
   treatment of income received before 5 December 2026, the contributor
   distributor source, a distribution month closed late, and #4040's treasury
   rule 7 and counsel gate (PRD section 9).

## Accepted risks

- The fee-wallet keys are hot. The checks bound what the Worker signs, not
  what a stolen key can do. Bridging concentrates buyback funds in the
  Robinhood Chain fee wallet; keep its balance small by keeping the caps low.
- SLOP's owner can pause or mint. A pause halts purchases and burns; a mint
  dilutes what was bought.
- Price impact is measured from KyberSwap's own USD prices. The signed minimum
  and the simulation bound each swap against its quote, not against an
  independent price.
- The deBridge contracts and program are upgradeable by deBridge. An arrival is
  credited from `DlnDestination` status at a finalized block.
- An order that no taker fills ties up its share until the owner cancels it.
