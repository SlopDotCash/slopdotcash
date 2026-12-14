> Replacement deployment policy, approved 24 October 2026: factory and vault
> logic use OpenZeppelin v5.5.0 UUPS proxies. The deployment authority controls
> upgrades without a timelock. Fee and identity keys cannot upgrade. New release
> deployments use zero award delay and immediate identity-authority rotation.
> Legacy delay examples below describe previous deployments; they do not set
> the replacement deployment policy.
>
> `ESCROW_UPGRADE_AUTHORITY` is required. Implementations disable initialization;
> proxies initialize atomically. `setVaultImplementation` selects logic for new
> vaults only. Existing vaults upgrade individually with `upgradeToAndCall`.
> Factory upgrade-authority transfer requires recipient acceptance and changes
> who can upgrade every vault from that factory. It has no waiting period.
> Verify the proxy code, ERC-1967 implementation address, implementation code
> digest and upgrade authority, not only the proxy bytecode. Keep storage layout
> compatible and prove funded lifecycle continuity before each upgrade.

# EVM escrow v5

Copied from SlopDotCash/slopdotcash (`development`, `5268ca066`). The TypeScript
adapters, Workers, scripts and `docs/` named below remain in that repository;
[the package README](../README.md) lists what runs here.

This is an owner-upgradeable escrow implementation for one project, one asset and one
purpose. The asset can be native ETH or any standard ERC-20 with any decimals: Circle USDC,
Paxos USDG or a project token. Anyone can call the factory to create a vault
for itself. The caller is the owner, and the factory keeps one vault for each
(owner, project ID, token, purpose). The purpose is `Ordinary` (0) for ordinary
awards, `Bounty` (1) for private bounties that deduct Slop's 25% from the gross,
or `SponsoredBounty` (2) for private bounties of a programme that charges its
sponsor the 15% security fee on top, so one project can hold separate ordinary
and bounty vaults for the same token (owner decision D13, 24 October 2026;
owner decision of 4 December 2026). `commitSponsoredBountyAward(id, actorId,
award, sourceDigest)` takes the accepted award, reserves it plus
`ceil(award * 15 / 100)` and pays the researcher the whole award. Vault logic has no owner change, token approval, arbitrary call, rescue,
claim expiry, or award cancellation entry point. An approved award remains
reserved until it is paid. The owner can cancel only an unpaid wallet binding
inside a bounded window. The registrar can rotate the identity authority. The
separate upgrade authority can replace factory or vault logic as described
above. See [the deployment record](../DEPLOY-MAINNET.md) for recorded releases;
new source changes need their own acceptance evidence. The owner waived the
independent contract audit, not the release checks.

## Native ETH

The source implementation uses the zero token address for native ETH and stores
18 decimals. This adds no storage slots. `deposit(amount)` requires exactly
`amount` wei in transaction value; ERC-20 deposits require zero transaction value.
Direct transfers are not credited. Payouts, owner refunds and fee claims transfer
ETH and check exact vault and recipient balance changes. Failed recipients keep
the award or accrued fee unpaid; they do not consume it.

In the source repository, `contracts/evm/native.integration.ts` runs the
local Anvil lifecycle, including sender gas, monthly awards and receiver failure.
Here `apps/settlement/test/support/evm/escrowBytes.test.vibe` deposits,
withdraws and claims fees in a native vault through the settlement codecs, and
the `contracts__evmEscrow` conformance driver walks native vaults. No deployment
or reviewed production implementation binding changes with this source update.

## Networks

| Network | Chain id | Reference asset (not an allowlist) | Deploy script |
| --- | --- | --- | --- |
| Base Sepolia | 84532 | Circle test USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `DeployBaseSepolia.s.sol` |
| Base | 8453 | Circle USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | `DeployBase.s.sol` |
| Robinhood Chain Testnet | 46630 | Paxos test USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` | `DeployRobinhoodTestnet.s.sol` |
| Robinhood Chain | 4663 | Paxos USDG `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | `DeployRobinhood.s.sol` |
| Ethereum Sepolia | 11155111 | Circle test USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` | `DeployEthereumSepolia.s.sol` |
| Ethereum | 1 | Circle USDC `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` | `DeployEthereum.s.sol` |

The Ethereum USDC addresses come from Circle's
[USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)
page. On 18 October 2026 an `eth_call` on each chain returned symbol `USDC`
and 6 decimals. `src/lib/escrow-policy.mjs` records each reference asset with
its decimals and source. The registry lists reference assets only; a project
can fund a vault in any standard token.

The contract reads only `block.timestamp` and `block.chainid`, never `block.number`, so Arbitrum Nitro's block-number semantics on Robinhood Chain do not affect award ids or delays. `foundry.toml` targets Cancun. Opcode support on Robinhood Chain is not yet proven: the first testnet deployment must record the ArbOS version read from the `ArbSys` precompile and a successful deployment receipt before any activation.

## Authority and identity

`createWithMonthlyCommitment(projectId, token, cap, enabled)` creates an ordinary
vault and its monthly policy atomically. `buildCreateVaultCalldata` requires the
owner's cap and defaults `enabled` to true; an explicit false opts out. The
compatibility `create(projectId, token, purpose)` entry point remains for old
callers and private bounty vaults. Both are permissionless and make `msg.sender`
the owner. A vault proves only which account created it. The project registry
decides which owner's vault a project uses, so a vault that another account
creates for the same project ID never replaces or reaches the owner's vault.
The registrar creates no vaults and holds no money power. The registrar, the
fee recipient, identity authority and upgrade authority are explicit initializer parameters.
The deploying account holds an upgrade role only if selected as upgrade authority. Anyone can deposit. The project owner
approves awards and withdraws free funds to itself. An ordinary vault also
takes the bounded monthly commitment below. The identity authority
is a factory-level address that every vault reads. A binding needs two
signatures. The identity authority submits the `bindDestination` transaction
with the destination wallet's proof. The vault uses `ecrecover` to require
that wallet's signature. Only externally owned accounts can sign in this
version. Anyone can call `pay`. The caller cannot select the
amount or destination. The registrar must enforce the project's single-network
manifest choice across chains. A factory cannot enforce another chain's
registry, and separate factory deployments cannot prevent duplicate project
registration globally.

The authority signs the chain ID, vault, actor, destination, predecessor
version, claim digest and submission deadline. Every vault accepts a 65-byte
EIP-712 signature over those fields (`DestinationBinding` in the
`SlopProjectEscrow` version `5` domain).

An upgraded ordinary vault also accepts one wallet authorization across
projects on the named chain. Its proof is `0x01` followed by a canonical
65-byte signature and the exact UTF-8 Slop automatic contributor payouts
message. These bytes become public transaction data. Both the factory and
the vault must report `automaticPayoutVersion() == 1`. The factory derives
the EIP-191 digest after
checking the audience, actor, chain, wallet address, claim digest and
format of the claim ID, challenge nonce and timestamp. The attester must
verify the exact registered message, timely challenge consumption, current
GitHub claim and successor lineage before submission. The challenge expiry
limits enrollment. Each authority transaction has its own submission deadline.

The vault refuses a reusable proof for the current claim or any claim replaced
since upgrade, including a cancelled binding. The attester checks earlier
history. Both factory and vault implementations require reviewed upgrades.
A verified binding activates immediately. The `activatesAt` event field records
that transaction's block time. Only the latest version may receive payment.
An award still waits `bindingDelay` seconds from its commitment. This parameter
also retains the owner's review period for cancelling an unpaid binding; it
no longer delays wallet activation. The owner may cancel the latest unpaid
binding during that review period or an award's commitment period. A cancelled
version never pays; a new co-signed version is required.

The cancellation cap remains three between payments, waived during a pending
factory authority rotation. Cancellation must execute before payment. For an
already eligible award, there is no guaranteed reaction period after a wallet
change. Protect the identity authority and verify account and wallet proof
before signing. A compromised authority with a colluding destination wallet
can redirect an eligible payment. Authority rotation does not reverse payments.

The initializer bounds the award/review period to zero through
30 days. New production deployments use zero. The adapter
checks this parameter against the reviewed manifest. Use separate identities
for the owner, attester, registrar, and gas sponsor.

### Identity authority rotation

The factory holds `identityAuthority` and one pending replacement. The
registrar calls `proposeIdentityAuthority(next)`; the proposal is public in
`IdentityAuthorityRotationProposed` with its effective time, the proposal block time
(`AUTHORITY_ROTATION_DELAY = 0`). The registrar can cancel its own pending
proposal with `cancelIdentityAuthorityRotation`. Immediately after the proposal
anyone can call `executeIdentityAuthorityRotation`, which emits
`IdentityAuthorityRotated`; the current authority has no call that blocks or
delays it. Until execution the current authority keeps binding; afterwards only
the new one can. Bindings are stored per vault and actor and do not reference
the authority, so every existing binding, cancelled or active, stays valid across
a rotation, and `pay` never reads the authority. The next authority must be
nonzero and differ from the current authority and the registrar. Vaults are
created only by the factory and read `factory.identityAuthority()`. The reviewed
manifest pins the factory address, its runtime code digest
(`factoryCodeSha256`) and its registrar, and the adapter checks that the factory
created the vault under `vaultKey(owner, projectId, token, purpose)`, that the
vault purpose matches the payout policy, and that the factory has the reviewed
asset, fee recipient,
binding delay and zero `AUTHORITY_ROTATION_DELAY`. A vault from a factory with
other rotation rules therefore fails verification. The manifest's
`identityAuthority` is the authority at activation; the adapter does not compare
it with the authority in force, because after activation the authority changes
through this rotation. An identity rotation preserves bindings and payment evidence.
A code upgrade requires new implementation evidence in an appended manifest revision.

### Key recovery runbook

Who acts: the registrar key (a reviewed multisig or hardware key, never the
attester service) and each project owner. The attester key is a hot service
key and is never used for recovery.

Attester key lost: the authority can no longer bind, so awards to actors
without an active binding wait; nothing is lost and no reserve moves. The
registrar proposes the replacement key, publishes the proposal transaction,
and executes the rotation immediately. Existing bindings keep paying
throughout. A contributor whose binding was pending or missing signs nothing
new unless the wallet signature already collected has expired.

Attester key compromised: the registrar proposes a replacement immediately
and executes it immediately. The owner may
cancel unexpected unpaid bindings within their review windows. Such a cancel
must execute before payment; it is not a guaranteed recovery mechanism.
Pending rotation waives the cancellation count, but it does not pause payment
or remove the current authority before execution. After execution, the old key
cannot bind; the new authority and contributor can replace the latest binding.
Review bindings made during the incident. Rotation neither reverses a payment
nor replaces an existing binding by itself.

Registrar key lost or compromised: there is no second rotation path; the
registrar is the recovery authority, so choose it at factory deployment and
record its custody in the deployment evidence. A compromised registrar can
propose a rotation to a key it controls, but still needs a wallet co-signature
per binding. The separate upgrade authority can authorize a reviewed code change
for recovery; that power can also change fund-handling logic.

Project owner key lost: deposits, awards and withdrawals from that vault stop;
reserved awards still pay to active bindings. There is no owner change in this
version.

Only the latest binding can pay. `bindings(actorId)` is the latest authority
binding with its `activatesAt` and `cancelled` flag. `payableBinding(actorId)`
returns it once its delay has passed and it is not cancelled, and version 0
otherwise. `paidVersion(actorId)` records the version the last payment used, so
that binding cannot be cancelled. While a rotation waits out its delay, or after
the owner cancels it, no caller can pay any earlier wallet: a contributor who
rotates away from a lost or compromised wallet freezes payment to it at once,
and payment resumes only to the new binding once it is ready. This is the
stale-binding rule: a finalized change invalidates payment to the earlier
destination. A payment names the version it
expects, and a payment naming any other version fails. If payment executes
first, a later rotation cannot repay the award. Every award ID and source
digest is consumed permanently. Source
digests identify a single allocation origin including project, cycle, and actor; keep it stable across amount or snapshot
revisions; do not supply a whole-cycle digest for each award. The award ID must
equal `awardId(sourceDigest)`, which is
`keccak256(abi.encode(chainId, vault, sourceDigest))`. Another vault cannot
claim the same ID first, so ledger IDs stay unique across projects.

## Bounded monthly commitment

`commitAward` stays owner-only. To let the monthly coordinator commit a month
without the owner's wallet, an ordinary vault has one more path:

- Normal creation sets the owner's cap and turns the setting on unless the
  owner opts out. The owner can later call `setMonthlyCommitment(cap, enabled)`.
  "On" needs a positive cap. While it is off, no new monthly allocation can enter.
  An admitted month and awards already committed stay reserved. Compatibility callers of the old
  three-argument `create` retain their earlier off/zero initial state.
- The new creation path requires both reviewed factory and vault implementations.
  Existing deployments and vault state do not change when this source merges;
  qualify and record any operator-authorized upgrade before using it.
- A period is a calendar UTC month written as `YYYYMM` (owner decision D1). Its
  window opens `MONTHLY_CUTOFF_DELAY` (72 hours) after the month ends, at 00:00
  UTC on the 4th, and closes when the next month's window opens.
  `monthlyWindow(period)` returns both times. Only one period is open at a
  time.
- The identity authority signs the EIP-712 message
  `MonthlyAllocation(uint32 period, bytes32 allocationRoot)` under the vault's
  `SlopProjectEscrow` version `5` domain, which binds the chain and the vault.
  `monthlyDigest(period, root)` returns the digest.
- Anyone calls `commitMonthly(period, awards, signature)` inside the window.
  `awards` is the list of `(actorId, gross, sourceDigest)` in allocation order.
  The vault rebuilds `allocationRoot(awards)` and requires the authority's
  signature over it. The full gross total must be within `monthlyCap`; the free
  balance must cover all awards that are not already reserved or paid.
  `monthlyRoots(period)` must be empty, so each period commits once.
  Each new award takes the 2% payout fee, consumes its source digest, gets the
  ID `awardId(sourceDigest)`, and pays through the ordinary binding rules.
  An award already committed by the owner is counted once when its actor,
  gross amount, source digest and fee match. Its payment state and commitment
  time stay unchanged. A conflicting award makes the whole call revert.
- The allocation root is a Merkle tree over the awards in order. A leaf is
  `keccak256(0x00, actorId, gross, sourceDigest)` and a node is
  `keccak256(0x01, left, right)`, both packed. An odd last node moves up
  unchanged. Solana commits awards one at a time, so it uses a sha256 Merkle
  sum tree that also binds each subtree's gross total (see
  `contracts/solana/README.md`).

For larger allocations, reviewed V2 vaults expose `monthlyReserveVersion() == 2`.
The old entry points, v5 domain, and funded awards remain valid. V2 adds the
`MonthlyReserveV2` signed type; it does not reinterpret an old signature.

The attester uses the frozen economic allocation and reads all source awards
at one finalized block. It excludes consumed sources from a separate execution
tree, without changing the frozen allocation or total. A V2 signature binds the
period, frozen allocation digest, remaining Merkle-sum root, whole gross,
remaining gross, leaf count, and `ordinarySourceSequence`. Each new ordinary
source increments that sequence. `reserveMonthly` rejects a changed sequence
before moving funds, then reserves the entire remaining gross in one operation.
The whole frozen gross must still fit the owner's current cap.

`commitMonthlyLeaf` verifies the ordered sum proof and moves that leaf's gross
from `pendingMonthlyGross` into award principal and fees. It does not charge
free funds again. Leaf replay fails atomically. A month whose sources are all
funded seals with an empty tree and zero remaining reserve. The trusted attester
rejects duplicate sources before signing; the contract cannot inspect every
leaf during constant-size admission.

While pending gross remains, new manual awards wait. If an admitted root has the wrong total (an attester
fault), the owner calls `releaseMonthlyReserve(period, expectedRemaining, releasedGross, attestation)` with the
identity authority's EIP-712 `MonthlyRelease` signature from `monthlyReleaseDigest`. A release returns the whole
untouched reserve exactly once, as the Solana program's `release_monthly_reserve` does: `releasedGross` must
equal `expectedRemaining`, which must equal the whole admitted total. A committed leaf, an earlier release or a
partial amount refuses it, so no gross can both settle and return
([spec/settlement/reserveRelease.md](../../../spec/settlement/reserveRelease.md)); the source repository's
version allowed partial and repeated releases. The released gross returns to free balance
without a fee, `monthlyReleased(period)` records it, and the period stays committed. Time alone never releases a
reserve. See the source repository's `docs/escrow-unsettleable-month-release.md`. Later signed monthly
admissions can use free funds within their own caps. Existing funded payments, bindings, deposits,
and free withdrawals remain available. Permissionless leaf execution completes
the reserve after owner opt-out or window expiry. It has no refund, expiry, or
human release step. The executor bounds examined leaves, including already
committed leaves, and retains a finalized cursor for restart.

The source repository's `monthly-reserve.integration.ts` exercises the real migrated database, frozen
snapshot, signer, public authorization, and local chain executor with 100 awards.
Its `SLOP_MONTHLY_LEGACY_ROOT` option expects a pre-upgrade tree that already
has `createWithMonthlyCommitment`. The deployed mainnet source (`bce5b0df`)
does not, so that option fails at setup against it. The upgrade proof for the
deployed vaults is the Base fork rehearsal in `../DEPLOY-MAINNET.md` section
4.6.

The authority's role therefore grows from wallet binding to monthly
attestation. It still cannot withdraw, redirect or pay funds, and it cannot
commit more than one owner cap in each calendar month. A monthly award, like
any award, pays only to a binding that the destination wallet signed, after the
commit delay, and the owner can still cancel a binding in
those windows. A stolen authority key can reserve at most one cap for each
month until the registrar's rotation executes; the owner limits that exposure
with the cap and the opt-out. `test/MonthlyCommitment.t.sol` tests the cap, one
commitment per period, the opt-out, the window, the signature binding over vault,
period and root, replay, the wrong attester, the rotation, purpose isolation and
permissionless creation. `test/MonthlyReserveV2.t.sol` tests V2 trees of
odd and even widths, index aliasing, forged sibling totals, leaf replay, a
stale source sequence, count-zero sealing, the cap on the whole gross and
preservation of funded leaves after the admission window, and later monthly admission while earlier leaves remain. The invariant handler in `test/OpusInvariant.t.sol` commits
signed legacy allocations, V2 reserves and leaves from
random callers, and checks both identities below with pending gross.

The monthly dispatcher sends a new reservation before older months’ leaves.
A leaf can change the source sequence and invalidate a reservation signature.

The first version uses individual commit and pay calls. Dispatchers isolate
failed recipients by submitting separate transactions. No account can sweep
unclaimed awards. Missing destinations cause a revert and leave reserves intact.

## Month pledges

Before a month is reserved its money sits in `freeBalance`, which the owner
could withdraw at any time. A month pledge (operator decision, 15 November
2026) holds it in the vault on chain until the month is reserved
([spec/contracts/evmEscrow.md, "Story: Pledge free funds to future months irrevocably"](../../../spec/contracts/evmEscrow.md)):

- The owner calls `pledgeMonths(fromPeriod, count, amount)` on an ordinary
  vault. It pledges `amount` to each of `count` (1 to 12) consecutive periods
  from `fromPeriod`, which must be from `currentPeriod()` (the UTC `YYYYMM` of
  the current block) to eleven months ahead and not yet reserved. A zero
  amount, a count outside 1 to 12 or a period outside that range reverts
  `InvalidInput`; a reserved period reverts `MonthlyAlreadyCommitted`. A pledge
  only rises: a lower amount reverts `PledgeTooLow`, an equal one changes
  nothing. The new total must fit: `freeBalance >= openPledgedGross`
  afterwards, or `InsufficientFreeBalance`. Each new or raised period emits
  `MonthPledged(period, amount)`.
- `withdrawUnused` and every commit from free funds (owner `commitAward`, the
  legacy `commitMonthly`, `reserveMonthly`) must leave
  `freeBalance >= openPledgedGross`, else `PledgedFunds`. The owner pays by hand
  only from unpledged funds. Deposits, leaves, payments, releases and fee claims
  are unchanged.
- While the period whose commit window is open has an open pledge, owner
  `commitAward` reverts `PledgedMonthOpen`. Each new award moves
  `ordinarySourceSequence`, so without this the owner could make every signed
  reservation of the pledged month stale until the pledge lapsed. Awards by hand
  work again once that month is reserved and its leaves are proven, or once its
  window has closed.
- An open pledge is consent to reserve its period: `reserveMonthly` and
  `commitMonthly` accept the period even while monthly commitments are off.
  With monthly commitments on, the cap is `max(monthlyCap, pledge)`; with them
  off, the cap is the pledge alone, so a small pledge cannot reopen a stale
  `monthlyCap`. Turning monthly off or cutting the cap affects only unpledged
  months. A reserve may use its own period's pledge but never another
  period's.
- A pledge closes when its period is reserved (`PledgeClosed(period, amount,
  true)`); any pledge above the reserved gross returns to unpledged free funds.
  If the period is never reserved, anyone may call `expirePledge(period)` once
  `monthlyWindow(period)` has closed (`PledgeClosed(period, amount, false)`);
  before that it reverts `PledgeNotLapsed`, and on a period with no open pledge
  `InvalidInput`. `monthPledges(period)` keeps the amount after it closes, with
  `open` false, and a closed period can never be pledged again.
- Bounty and sponsored bounty vaults refuse both calls with `WrongPurpose`.

A release (["Monthly reserve release"](../README.md#monthly-reserve-release))
returns the whole untouched reserve of its period to free funds and leaves
every open pledge as it was; this package's release refuses partial and
repeated releases, so `test_pledgesLeaveAWholeReleaseAlone` checks the whole
release on a fully pledged vault.

The storage is appended after `monthlyReleased` (`monthPledges` slot 22,
`openPledgedGross` slot 23); every earlier slot is unchanged, so an upgraded
vault reads zero pledged and behaves as before until its owner pledges.

The limit that stays: vaults remain upgradeable by the factory's upgrade
authority without a delay, so whoever holds that key can replace this rule.
The lock stops withdrawal, not the owner's cuts to individual allocations
before the cutoff, and a pledge lapses if the executor misses the period's
whole commit window.

`test/MonthPledge.t.sol` covers each rule, including the three routes the
pledge closes (a direct withdrawal during the month, monthly turned off or
the cap cut before the reserve, and a reserve that would use another month's
pledge), the owner-award starvation route and the pledge-only cap with monthly
off, and `test/MonthPledgeInvariant.t.sol` checks
`freeBalance >= openPledgedGross` and the open-pledge sum over random
sequences.

A client builds `pledgeMonths` and `expirePledge` calldata, refusing a period
outside `YYYYMM` (years 2000 to 9999, months 1 to 12), a count outside 1 to 12
and an amount outside 1 to 2^128 - 1 before it encodes. It reads
`openPledgedGross()` and `monthPledges(period)` at one pinned block, and reads
a vault without pledge support as no pledges, never as zero pledged: an
address with no code, or an `openPledgedGross()` that reverts empty (including
a revert reported with no `data` field, as `mainnet.base.org` answers), means
no support; any other failure is an error. The source repository's adapter
does this with `buildPledgeMonthsCalldata`, `buildExpirePledgeCalldata` and
`readEvmMonthPledges`, and `pledge.test.ts` covers those answers. Here the
settlement codecs (`apps/settlement/src/chain/evm`) build and read them
against this package's vault on Anvil, in
`apps/settlement/test/support/evm/escrowBytes.test.vibe`.

`ProjectEscrow` is close to the 24,576-byte limit (see
[the package README](../README.md#money-invariants)); run
`forge build --sizes` before any change to it.

## Accounting

All values are integer token base units, stored as checked `uint128`. The vault
stores `decimals()` once, for display only, and never scales an amount. Each
award reserves its gross allocation. The payout fee is `ceil(gross / 50)` (2%)
and the recipient receives `gross - fee`. A 100-USDC award costs the project
100 USDC and sends 98 USDC to the contributor plus 2 USDC of fees. The 2% is
paid in the vault token. Each unused-fund withdrawal pays the same 2%:
`withdrawalFee(gross) = payoutFee(gross) = ceil(gross / 50)`, rounded up once
per withdrawal (PRD section 6). Withdrawing 850 USDC of free funds pays 17 USDC
and sends 833 USDC to the owner. Every award or withdrawal of at least one base
unit pays at least one unit of fee, so splitting never lowers the fee (owner
decision of 24 October 2026; rounding down let a split into pieces under 50
base units avoid the fee on low-decimal tokens). A one-unit award has a one-unit
fee and pays the contributor nothing. Vault logic deployed before this change
takes `floor(gross / 50)` until it is upgraded; the adapter accepts either
rounding and nothing else.

Payout and withdrawal fees accrue in the vault as `accruedFees`. Anyone can
call `claimFees()` to move them to the configured fee recipient. A blocked fee
recipient (for example, a USDC blacklist) stops only `claimFees`; payouts and
refunds continue. Refunds go only to the owner.

`deposit(amount)` is permissionless. Any account approves the vault and calls
it; the vault pulls the exact amount from the caller, credits `freeBalance`,
and emits `Deposited(depositor, amount)`. All deposits join one free balance.
A depositor gets no refund right: only the owner commits free funds to awards
or withdraws them to itself. Direct transfers to the vault are
not credited and cannot be rescued.

Deposits and transfers must move exact amounts. The vault compares balances
before and after each transfer, so a fee-on-transfer token reverts the deposit
or payment. Rebasing tokens break the balance identity and are not supported;
the contract cannot detect every rebase, so the registry review must reject
them. A token without a `decimals()` function that returns a `uint8` value is
rejected when the vault is created. Arbitrary tokens with dishonest
`balanceOf` results are outside the supported asset model. Token failures or
blocked recipients revert the full payment.

USDC and USDG are upgradeable proxies with a pause switch and a per-address
freeze. The contract fails closed: a frozen or paused recipient reverts `pay`
and the award stays reserved; a frozen fee recipient blocks only `claimFees`.

The conservation identities are unchanged by the binding lifecycle:

```
totalDeposited = freeBalance + reservedPrincipal + reservedFees + pendingMonthlyGross
               + totalPaid + totalPayoutFees + totalGrossWithdrawn
vault balance  = freeBalance + reservedPrincipal + reservedFees + pendingMonthlyGross
               + accruedFees
               + unsolicited direct transfers
accruedFees + claimed fees = totalPayoutFees + totalWithdrawalFees
```

`totals()` returns every counter and the vault token balance in one call, so a
reader gets one consistent block. Each counter also has its own public getter.
The adapter's `readVaultTotals` reads `totals()`, `token()` and `decimals()` at
one pinned finalized block and checks the first identity. The old `totals()`
ABI stays unchanged. A V2 reader also reads `pendingMonthlyGross()` at that block
when it is nonzero and returns the combined award and pending-month reserve.

The vault has no service charge. Slopbot is free (PRD section 5), so no call
moves free funds to the fee recipient except the payout and withdrawal fees
(owner decision D13 removed `chargeService`).

The owner can commit an award to any GitHub actor, including an account the
owner controls. Because the withdrawal fee equals the payout fee (repository
owner decision of 19 October 2026, #907), such a self-award costs the same 2%
as a withdrawal and gives no fee advantage. Maintainer review of related-party
awards still applies under the eligibility policy.

`reservedPrincipal` records net contributor obligations; `reservedFees`
records their deducted fees. `totalWithdrawalFees` is included within gross
withdrawals. `totalPaid` is only contributor net. Event observations and
counters are not finality proof; backend receipts must use finalized chain
state. Before indexing an event or signing, the adapter verifies the finalized
runtime code SHA-256 and the token, owner, fee recipient, binding delay and
factory (address, runtime code digest, registrar and rotation delay) against
the reviewed manifest, that the vault purpose matches the payout policy, and
that the factory indexed this vault under its owner, project ID, token and
purpose. `codeSha256` hashes decoded `eth_getCode` bytes, including
the proxy runtime. `evmUpgrade` separately pins both implementation addresses,
their code digests and the controlling authority.

## Events and ABI (v5)

```
ProjectEscrow
  Deposited(address indexed depositor, uint128 amount)
  AwardCommitted(bytes32 indexed id, uint64 indexed actorId, uint128 gross, uint128 fee, bytes32 sourceDigest)
  DestinationBound(uint64 indexed actorId, address indexed destination, uint64 version, bytes32 claimDigest, uint64 activatesAt)
  BindingCancelled(uint64 indexed actorId, uint64 version)
  Paid(bytes32 indexed id, uint64 indexed actorId, address indexed destination, uint64 version, uint128 gross, uint128 net, uint128 fee)
  UnusedWithdrawn(address indexed destination, uint128 gross, uint128 net, uint128 fee)
  FeesClaimed(address indexed feeRecipient, uint128 amount)
  MonthlyCommitmentSet(uint128 cap, bool enabled)
  MonthlyCommitted(uint32 indexed period, bytes32 allocationRoot, uint128 gross, uint256 awards)
  MonthPledged(uint32 indexed period, uint128 amount)
  PledgeClosed(uint32 indexed period, uint128 amount, bool reserved)
  deposit(uint128) commitAward(bytes32,uint64,uint128,bytes32) commitBountyAward(bytes32,uint64,uint128,bytes32)
  commitSponsoredBountyAward(bytes32,uint64,uint128,bytes32)
  withdrawUnused(uint128) pay(bytes32,uint64) claimFees() totals() decimals() purpose()
  setMonthlyCommitment(uint128,bool) commitMonthly(uint32,(uint64,uint128,bytes32)[],bytes)
  monthlyCap() monthlyEnabled() monthlyRoots(uint32) monthlyWindow(uint32)
  monthlyDigest(uint32,bytes32) allocationRoot((uint64,uint128,bytes32)[])
  pledgeMonths(uint32,uint8,uint128) expirePledge(uint32) currentPeriod()
  monthPledges(uint32) -> (uint128 amount, bool open) openPledgedGross()
  payoutFee(uint128) = gross / 50   withdrawalFee(uint128) = payoutFee(gross)
EscrowFactory (UUPS proxy; the implementation constructor disables initializers)
  initialize(address registrar, address feeRecipient, address identityAuthority, uint64 bindingDelay, address upgradeAuthority, address vaultImplementation)
  proposeUpgradeAuthority(address) acceptUpgradeAuthority() setVaultImplementation(address)
  create(bytes32 projectId, address token, uint8 purpose)   (owner = msg.sender)
  createWithMonthlyCommitment(bytes32 projectId, address token, uint128 cap, bool enabled)
  vaults(bytes32 key) vaultKey(address owner, bytes32 projectId, address token, uint8 purpose)
  VaultCreated(bytes32 indexed projectId, address indexed token, address indexed vault, address owner, uint8 purpose, uint8 decimals)
```

The adapter exports the topics as `EVM_ESCROW_EVENT_TOPICS`, and the two pledge
topics as `EVM_PLEDGE_EVENT_TOPICS`, computed from these signatures. For the
full ABI, use `forge inspect ProjectEscrow abi`.

## Local validation

Use Foundry 1.7.1 (commit `4072e48705af9d93e3c0f6e29e93b5e9a40caed8`)
and the compiler pinned in `foundry.toml`. In this directory:

```sh
forge fmt --check
forge build --sizes
forge test
```

`pnpm --filter @repo/contracts test` also runs the SMTChecker proofs and the
Solana tests ([the package README](../README.md)).

`forge test` runs the Foundry suites under `test/`. `test/AnyToken.t.sol`
covers 0-, 2-, 9- and 18-decimal tokens, amounts beyond `uint64`, `uint128`
overflow, permissionless deposit, the 2% withdrawal fee, fee-on-transfer
rejection, tokens without valid decimals, one vault per owner, project, token
and purpose, and `totals()`. `test/MonthlyCommitment.t.sol` covers the monthly
commitment and purpose isolation. The invariant suite runs at 6 and 18 decimals with random
depositors. The suites also include regression tests for the
binding lifecycle (commit delay, payment frozen during a rotation and after its
cancel, cancel cap between payments and its waiver during a pending rotation,
delay bounds, one-shot cancel), token and
accounting checks, and invariant runs over random owner, authority and payer
sequences. These suites are regression evidence, not a security review.

The source repository's adapter integration deploys `integration/TestDollar.sol`, a six-decimal test
ERC-20, and `test/WideToken.sol` at 18 decimals with amounts beyond `uint64`. The test token is not Circle USDC; Circle integration, wallet signatures, OAuth, indexer finality,
and live broadcast require separate public-chain acceptance. That integration
script starts an isolated Anvil on port 18546 (`SLOP_EVM_ADAPTER_TEST_PORT`), executes actual deployment,
permissionless vault creation, award, monthly commitment and payment
transactions, and checks canonical finalized receipts plus rejection
of wrong chains, vaults, obligations, event indices, and nonfinalized receipts.

## Testnet deployment

Each checked-in script rejects every chain except its own. Every script reads
four public addresses from the environment: `ESCROW_REGISTRAR`,
`ESCROW_FEE_RECIPIENT`, `ESCROW_IDENTITY_AUTHORITY` and
`ESCROW_UPGRADE_AUTHORITY`. Each is required.
Only `DeployBase.s.sol` defaults `ESCROW_FEE_RECIPIENT` to Slop's published
Base fee recipient `0x8f77C37D8650776bFe73c9b12B15209eE15D9b86` when it is not
set. No script fixes a token: one factory serves every ERC-20 on its chain.
Supply a dedicated test-only external signer through Foundry's account or
hardware-wallet options. The signer pays gas and holds a role only if explicitly
selected for it. Do not put
a private key in a command, environment dump, source file, or evidence.

First simulate the exact compiled source:

```sh
cd packages/contracts/evm
forge script script/DeployBaseSepolia.s.sol:DeployBaseSepolia \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" --account slop-test-deployer
```

Use `DeployEthereumSepolia.s.sol:DeployEthereumSepolia` with
`$ETHEREUM_SEPOLIA_RPC_URL`, or follow
the source repository's `docs/robinhood-chain-testnet-runbook.md`
for Robinhood Chain Testnet. After the test deployment authority reviews the
simulation, the same invocation with `--broadcast` submits testnet
transactions. No public deployment was run as part of the local
implementation. Mainnet steps are in [`../DEPLOY-MAINNET.md`](../DEPLOY-MAINNET.md);
a human or owner-authorized agent may run them under PRD section 11.
Keep transaction artifacts in ignored `broadcast/`, and
publish only reviewed safe deployment evidence.

Record the source SHA, compiler settings, factory address, deployment
transaction, chain ID, registrar and its custody, fee address, identity
authority and upgrade authority. Verify proxy and implementation bytecode,
atomic initialization, and zero binding and rotation delays as described in
the mainnet guide. The project
owner creates each vault from its own account with
`create(projectId, token, purpose)`; then verify its owner, purpose, token,
decimals, project ID, and authority. Export the ABI from
`forge inspect ProjectEscrow abi` as build output for the adapter; do not
maintain a handwritten second ABI. Run the full acceptance scenario with
actual test tokens and finalized receipts. Independent review, a rehearsed run
of the key recovery runbook on the test deployment, and public-chain evidence
remain launch gates.

## Referral distributor

`src/ReferralDistributor.sol` is a separate, non-upgradeable contract for the
Slop Cash S.P. project-referral program approved in PRD section 11,
"Referral program". The program token and the distributor are deployed on
Robinhood Chain; the distributor is unfunded. It is separate from the
escrow: it holds one ERC-20 (the program token), has no factory, no proxy, no
project id and no vault role, and the escrow never calls it.

- A bounded poster calls `postRoot(index, root, newTotal)` once per epoch.
  The index must be the next one, at least
  `postSpacing` must have passed since the last non-voided post, the total
  may not fall below what was already claimed or exceed the highest total
  still present in non-voided history by more than `epochCap`, and the balance
  plus what was already claimed must cover it. Claims against the latest
  non-voided root are immediate (`CLAIM_DELAY` is zero). The sum of all claims
  never exceeds that root's declared total. There is no protected intervention
  window before a malicious posted root can be claimed.
- The owner may `voidRoot(index)` only for the latest epoch and only before
  its first successful claim. A voided epoch keeps its index, the previous
  live root becomes claimable again, and the next post carries the corrected
  totals. The spacing clock returns to the latest non-voided post; the growth
  cap returns to the highest remaining total, which can belong to an older
  epoch. `pause` blocks posts, claims and rescue but still allows that void.
  `unpause` restores immediate claims and restarts the rescue delay.
  The owner can also change the poster, hand over ownership in two steps,
  and `rescue(to)` the whole balance only after `RESCUE_DELAY` (365 days)
  with no root going live and no unpause, which ends the program.
- A referrer calls `claim(cumulative, proof)` and receives `cumulative` minus
  what it already claimed. The leaf is
  `keccak256(bytes.concat(keccak256(abi.encode(account, cumulative))))` with
  sorted-pair hashing, the same bytes `workers/referral-accrual/merkle.ts`
  builds; both test suites assert fixed vectors. Nobody pushes a transfer and
  nobody holds a recipient list. `currentRoot()` and `claimableAt(index)`
  report the live root and each window without a transaction.

`test/ReferralDistributor.t.sol` covers immediate claims, double claims,
cumulative differences, void before a successful claim, cap, shrink and
funding checks, post spacing, roles, pause and rescue timing, proof binding to
`msg.sender`, claims bound to the declared total, failed transfers, a
three-leaf tree and a fuzz over two epochs. `test/ReferralControlRegression.t.sol`
also checks lower-total history and repeated voids. `script/DeployReferralDistributorRobinhoodTestnet.s.sol`
deploys it on chain id 46630 with `integration/MockReferralToken.sol`; see
the source repository's `docs/referral-distributor-testnet-runbook.md`
(prepare only; nothing has been deployed). `script/DeployReferralDistributorRobinhood.s.sol`
is the mainnet (chain id 4663) deployment: it fixes the program token
`0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE`, the 2,000,000-token growth limit
and 27 days between live posts, takes only `REFERRAL_OWNER` and
`REFERRAL_POSTER` from the environment, refuses any other chain or token, and
reads the deployed values back before it reports. It moves no tokens and
activates nothing; `test/ReferralMainnetDeploy.t.sol` covers its refusals.
It was run once, on 10 November 2026: the distributor is at
`0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC` (transaction
`0xeece586c2004be2880ff888ce0077960a36315d61245e659a59870739576c5e0`, block
111162445, runtime code hash
`0xefde415000d56976d6320dc6efd6d1c262eb7a8bcd83e247b708fa11173c10e4`). Its
owner is the Slop Cash S.P. operating wallet
`0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7`. Its poster is the unusable
address `0x000000000000000000000000000000000000dEaD`, so no root can be posted
until the owner sets a poster at activation. It holds no tokens and the
program is inactive; `workers/referral-accrual/wrangler.toml` is unchanged. The AI-assisted internal review is
the source repository's `docs/security/referral-distributor-ai-review-2026-10-25.md`;
it is not an audit.

The SLOP contributor distribution (PRD section 6, BUY-15 to BUY-18; owner
decision, 11 December 2026) is a second instance of this contract with no
source change. `script/DeploySlopDistributorRobinhood.s.sol` deploys it on
chain id 4663 with the same token, 2,000,000-token growth limit and 27 days
between live posts. It takes `DISTRIBUTION_OWNER` and `DISTRIBUTION_POSTER`
from the environment. The poster may not be the referral distributor's owner
or poster, the fee wallet, the burn address, the token or either identity
authority, and the owner may not be the fee wallet. The owner may be the
referral distributor's owner. The script checks the referral instance against
its recorded code hash. It refuses a runtime other than
`0xf1459dd00cc96dbd1f2ec4a77f8f7bb23fef77966d103efd65dc0fd97eae6bf3`, which is
the current source built with these immutables. That hash differs from the
referral instance's because `ReferralClaims` was extracted on 19 November
2026, after the referral deployment. The deployment moves no tokens, and the
fee wallet funds it just in time. Record the emitted address, block and code
hash as the distribution binding. `script/DeploySlopDistributorRobinhoodTestnet.s.sol`
is its chain id 46630 twin: it mints a test token to a test fee wallet, not
to the distributor. `test/SlopDistributorDeploy.t.sol` covers both scripts.
Nothing has been deployed.

## Submission deposits

`src/SubmissionDeposits.sol` is a separate, non-upgradeable contract with no
proxy that holds refundable submission deposits, one per payment for a named
item (a pull request), the EVM counterpart of
[the Solana program](../solana/README.md#submission-deposits) (PRD section 6,
FEE-06). It has no factory, no project id and no vault role, and the escrow
never calls it. A deployment fixes its owner, its resolver and a reclaim delay
from 1 second to `MAX_RECLAIM_DELAY` (365 days); the owner and the resolver
are never the same address.

- `deposit(item, token, amount, keptTo)` pulls exactly `amount` of `token`
  from the caller and fixes, for the life of the deposit, the only two places
  its tokens can go: back to that payer, or to the `keptTo` address. It is
  refused while deposits are paused, for a zero amount, a zero or unusable
  `keptTo`, a token without code, and any delivery that is not exactly
  `amount`, so fee-on-transfer and rebasing tokens cannot deposit.
- The resolver settles an open deposit once with `resolve(id, refund)`:
  `refund` sends it to the payer, otherwise to `keptTo`. `resolveMany` settles
  several in one transaction, all or nothing. The resolver chooses between
  those two destinations and nothing else.
- Nobody else can move a deposit. If it stays unresolved, the payer calls
  `reclaim(id)` after `reclaimDelay` and takes it back without anyone's help.
  `deposits(id)` returns the record, `reclaimableAt(id)` when the payer may
  reclaim, and `openTotal(token)` the sum of the open deposits of a token.
- The owner replaces the resolver, pauses and resumes new deposits, and hands
  over ownership in two steps. Pausing never blocks `resolve` or `reclaim`,
  and no owner or resolver action sends a deposit anywhere but its payer or
  its `keptTo`.
- The contract keeps no list of accepted tokens, amounts or kept addresses;
  that check is off chain, and a deposit that fails it is refunded by the
  resolver or reclaimed by its payer. Tokens sent to it without `deposit`
  belong to no deposit and cannot be moved by anyone. All timing uses
  `block.timestamp`.

`script/DeploySubmissionDeposits.sol` fixes the reclaim delay at 30 days;
`script/DeploySubmissionDepositsBase.s.sol` and
`script/DeploySubmissionDepositsRobinhood.s.sol` run it on Base (chain id
8453) and Robinhood Chain (chain id 4663), and `script/DeployStandingDeposits.sol`
deploys a second instance on Robinhood Chain with the 365-day delay for
standing deposits (PRD section 5, "Standing deposit", and section 6, FEE-08).
The submission-fee deployments of 19 November 2026 share the address
`0xDe40B32A4156ABC2A05987367966d994BcFbf8D8` on both chains, and the
standing-deposit deployment of 24 November 2026 is at
`0x446604d5c3Cc99c60CCE3d5C4357BC60f5b45993`;
[the deployment record](../DEPLOY-MAINNET.md#submission-fee-deposit-contracts-19-november-2026)
holds the transactions, blocks, roles and read-back values. The steps are the
[source repository's deployment runbook](../../../docs/submission-deposits-deploy-runbook.md).
A deployment collects no fee; since 21 November 2026 the submission-fee
Worker's resolver has been live and signs refunds and kept fees.

`test/SubmissionDeposits.t.sol` covers the constructor refusals, the deposit
record, every refused deposit (short, excess, false return, missing allowance,
non-token), amounts beyond `uint64`, the two fixed destinations, single
resolution, resolver-only settlement, `resolveMany` all-or-nothing, reclaim by
the payer only after the delay, pausing that never blocks `resolve` or
`reclaim`, an owner who cannot touch a deposit, two-step ownership, tokens
sent without a deposit, and reentrancy from hostile tokens and callers.
`test/SubmissionDepositsInvariant.t.sol` runs random payer, resolver, owner
and passer-by sequences over two tokens and checks that the contract holds
exactly the open deposits of each token and that every rule above holds.
`test/SubmissionDepositsDeploy.t.sol` and `test/StandingDepositsDeploy.t.sol`
cover the deployment scripts: the named chains and delays, reported values,
refusals of other chains and of missing or shared roles, and the pinned
mainnet address and runtime code hash. The AI-assisted internal review is the
[source repository's](../../../docs/submission-deposits-ai-review-2026-11-18.md);
it is not an audit.

## Human-check deposits

`src/HumanCheckDeposits.sol` holds the fee of a paid human check
([spec/contracts/humanCheckDeposits.md](../../../spec/contracts/humanCheckDeposits.md);
PRD section 5, HC-05 to HC-09; owner decision of 11 December 2026). It is not
upgradeable and has no proxy. It reuses the exact-balance and token-call
patterns of `SubmissionDeposits`, which has had an AI-assisted internal review
and no audit; this contract has had neither. The constructor fixes the token
and the fee wallet, names the owner and a separate dispute resolver, and starts
with deposits paused. Unpausing is the owner's activation.

- A deposit's id is `keccak256(abi.encode(depositor, checkId))`, so nobody can
  take or use up another requester's check id. `deposit` and
  `depositWithPermit` take 1.00 to 500.00 USDC and a checker share of 8,000 to
  8,500 basis points, and require an exact balance increase. A permit that was
  already used goes on with the allowance it set.
- The requester assigns a checker and can `revoke` for the whole fee until
  `deliver`. Anyone can `reopen` an assignment with no delivery after 24 hours,
  and `expire` an unassigned deposit 48 hours after it opened.
- After delivery the requester calls `release` (the split) or `dispute` within
  72 hours. With no dispute, anyone can `collect` the split after 72 hours. The
  checker gets `amount * shareBps / 10000` and the fee wallet the remainder.
- `resolve(id, refund)` is the resolver's only power. It acts on a `Disputed`
  deposit only, and pays either the whole fee to the requester or the fixed
  split.
- When the token refuses a payout to the requester or checker, the amount is
  credited to that address, which can `withdrawCredit(payee)`. When it refuses
  the fee wallet, the share is owed and anyone can `sweepFees` later. A refused
  share never blocks the other. A transfer that runs out of forwarded gas
  reverts the whole call and is never credited.
- The owner pauses or unpauses deposits, rotates the resolver and hands over
  ownership in two steps. None of these moves a deposit, and pausing never
  blocks an exit.

`script/DeployHumanCheckDepositsBase.s.sol` deploys on Base (8453) with Circle
USDC and the production fee wallet.
`script/DeployHumanCheckDepositsBaseSepolia.s.sol` deploys on Base Sepolia
(84532) with Circle test USDC and the test fee wallet in
`HUMAN_CHECK_DEPOSITS_TEST_FEE_WALLET`. That script refuses the production fee
wallet. Both read `HUMAN_CHECK_DEPOSITS_OWNER` and
`HUMAN_CHECK_DEPOSITS_RESOLVER`, and both check after deployment that deposits
are paused. Neither contract is deployed.
`test/HumanCheckDeposits.t.sol`, `test/HumanCheckDepositsInvariant.t.sol` and
`test/HumanCheckDepositsDeploy.t.sol` cover each transition, the refusals,
refused and starved payouts, reentrancy, the split bounds and the scripts.

## Prize vaults

`src/PrizeVault.sol` holds sponsor-funded prize pots: one `PrizeVault` per
prize, created by a `PrizeFactory` through its `PrizeVaultDeployer` (which
holds the vault code so the factory fits the contract size limit). None of
the three has a proxy, an initializer or an upgrade path, so nobody, Slop
included, can change a vault's rules once it exists; a fix ships as a new
factory for new prizes. A vault reads two keys live from its factory, both
held by Slop: the identity authority, which only binds wallets, and the split
signer, which only attests splits and batches of picks. The factory's
registrar can replace either, or hand its own role to a successor, after 7
days' notice, and can freeze the factory. The registrar decides who signs
splits and can void splits and bindings while frozen, so it is the root of
trust for split pots and must be a multisig.
The vault keeps `ProjectEscrow`'s binding, payment and fee functions under the
same names (`bindDestination`, `cancelBinding`, `payableBinding`, `pay`,
`withdrawUnused`, `claimFees`) and the same 2% fee, `EscrowMath.payoutFee`,
charged once on each award and once on each withdrawal. Its EIP-712 domain is
`SlopPrizeVault`, version `1`, the chain id and the vault's address.

- The factory is deployed with a registrar, an identity authority, a split
  signer and a fee recipient, four different addresses, and a binding delay
  of at most 14 days. The fee recipient and the binding delay are immutable
  and copied into every vault, so a vault's fees can never be redirected. The
  registrar allows or disallows tokens for new prizes (an existing vault
  keeps its token) and proposes a new identity authority or split signer,
  each in its own slot, which anyone can make effective 7 days later; the
  registrar can withdraw a pending proposal. A replacement key differs from
  every current and pending key. The registrar moves in two steps:
  `proposeRegistrar(next)` by the current registrar, which may withdraw it
  with `cancelRegistrarTransfer()`, then `acceptRegistrar()` by the successor
  once 7 days have passed.
- **Freeze.** `freeze()` (registrar) stops `bindDestination`, `proposeSplit`,
  `commitSplitChunk`, `commitPicks` and `pay` in every vault at once
  (`Frozen`). Deposits, objections, binding cancellations, withdrawals,
  reclaims and fee claims still work. While frozen the registrar may
  `voidSplit()` a pending split none of whose chunks is committed
  (`SplitVoided`), so a split a stolen signer proposed can be replaced by a
  new round after the signer is rotated; voiding does not use the sponsor's
  objection and does not open the lock. While frozen the registrar may also
  `voidBinding(actorId)` in a vault (`BindingVoided`): the actor's latest
  binding, active or waiting, and the binding in force before it stop being
  payable, the actor's awards stay committed and unpaid, and the actor binds
  again once unfrozen, through a replacement that waits 3 days. This is how a
  binding a stolen identity key wrote is undone; the attester compares every
  `DestinationBound` event with its own log to find one. `unfreeze()` is
  refused while either key rotation is pending; void every bad split and
  binding in every vault before unfreezing, because a reviewed split or an
  active binding is usable in the unfreeze block. Every vault's payout deadline and backstop keep
  running while frozen, so a long freeze lets a sponsor withdraw a split pot
  at its backstop and reclaim awards unpaid for a year.
- `createPrize(prizeId, token, windowStart, windowEnd, payoutDeadline, rule,
  statedAmount)` makes the caller the vault's owner (the sponsor). The token
  must be allowed, the window must end after it starts and after now, the stated amount
  must be positive, and the payout deadline must fall 14 to 90 days after the
  window ends. Prize ids belong to their owner: `vaults(owner, prizeId)`
  finds a vault, another account using the same id gets its own vault, and
  an owner uses an id once. The rule is `Split` (divided among accepted work
  by an attested split) or `SponsorPicks` (winners named by the sponsor and
  co-signed by the split signer). A vault can only be created this way: its
  constructor refuses any caller but the factory's own deployer.
- Anyone deposits an ERC-20 amount until the window ends, with an exact
  balance check, so fee-on-transfer tokens are refused. A depositor gets no
  refund right. Tokens sent without `deposit` are not credited and cannot be
  recovered.
- **Lock.** The owner cannot withdraw before the payout deadline, cannot cancel
  an active binding before it, and nobody can commit an award before the
  window ends. From the payout deadline the owner of a `SponsorPicks` vault
  withdraws free funds less 2%; the owner of a `Split` vault does so only once
  its split is committed (an objection or a missing proposal never opens it).
  From the window end plus 90 days (`BACKSTOP`) the owner may withdraw free
  funds whatever is pending.
- **Split.** After the window ends and before the last 72 hours before the
  backstop, anyone submits the whole split, 1 to 10 chunks of 1 to 50 awards,
  with the split signer's signature over the root (keccak256 over the ordered
  chunk roots, each `awardRoot` of its chunk), the total, the count and a
  round number. `proposeSplit` checks every award (positive actor, gross and
  source; sources strictly rising across the split and unused) and that the
  total fits the free balance, so a proposal that could not commit is
  refused. It becomes committable 72 hours later (`SPLIT_REVIEW`); anyone then
  commits each chunk once with `commitSplitChunk(index, chunk)`, and the split
  is committed when every chunk is (`SplitCommitted`). A 50-award chunk costs
  about 4.8M gas. During the review the owner may object once per vault
  (`SplitObjectionRecorded`); an objected round never commits
  (`SplitObjected`), and a new round may be proposed. The split signer should
  sign one list per vault and round: whichever valid attestation lands first
  becomes the proposal.
- **Picks.** On a `SponsorPicks` vault the owner commits batches of up to 50
  awards, each batch signed by the split signer with its consecutive batch
  number, after the window ends and before the payout deadline.
- **Payment.** The identity authority binds a destination that co-signed the
  exact binding. An actor's first binding activates at once; a binding that
  replaces an existing one activates 3 days later (`REBIND_DELAY`), and until
  then the binding in force before it (`priorBindings`) stays payable. The
  owner can cancel a replacement that has not activated at any time. While
  the binding before it is live the cancel is free: the sponsor keeps the
  actor on that binding, which still pays, but if that wallet cannot receive
  (issuer-frozen) the award waits for the 365-day reclaim. When no live
  binding is behind it (the earlier one was cancelled or voided) the cancel
  counts toward the same limit as an active cancel, 3 between payments
  (`MAX_CANCELS_BETWEEN_PAYMENTS`, lifted while an identity authority rotation
  is pending), so a sponsor cannot hold an award unpayable forever. With a
  binding delay of 0 a first binding and an award are both payable at once,
  so a stolen identity key can take an unbound winner's award before anyone
  can freeze; only replacements wait 3 days. Anyone
  pays a committed award to its actor's payable binding once the binding
  delay has passed. An award still unpaid 365 days after its commit
  (`UNCLAIMED_AFTER`) can be returned to free funds by the owner
  (`reclaimAward`); it is then never payable. Destinations must be wallets
  that can sign (no contract accounts), as in `ProjectEscrow`.
- `claimFees` sends accrued fees to the factory's fee recipient and is the
  only call that depends on it.
- The owner is fixed. If the token issuer freezes the owner's address, or its
  key is lost, free funds and reclaimable awards stay in the vault.

`script/DeployPrizeFactory.s.sol` deploys a factory on Base (chain id 8453),
allowing only USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, or on
Robinhood Chain (chain id 4663), allowing only USDG
`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, and refuses every other chain.
It reads `PRIZE_REGISTRAR`, `PRIZE_IDENTITY_AUTHORITY`, `PRIZE_SPLIT_SIGNER`,
`PRIZE_FEE_RECIPIENT` and the optional `PRIZE_BINDING_DELAY` (seconds, default 0, at most 14 days),
refuses the escrow factory's fee recipient
`0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`, missing or shared keys and a
registrar address with no code (it must be a Safe already deployed on the
chain), and reads every value back after deploying, including that no
registrar transfer is pending. It moves no tokens.

`test/PrizeVault.t.sol`, `test/PrizeBinding.t.sol`, `test/PrizeSplit.t.sol`,
`test/PrizePicks.t.sol`, `test/PrizeLock.t.sol`, `test/PrizeFreeze.t.sol` and
`test/PrizeFinalFixes.t.sol` cover each path and its refusals; `test/PrizeInvariant.t.sol` runs random
sponsor, depositor, authority, signer, registrar and passer-by sequences
(freezes, replacements, chunked commits, rotations of both keys, binding
voids, registrar transfers) and checks that the vault holds exactly what it
owes, never pays while frozen, never pays a replacement early or a voided
binding, never releases a split pot uncommitted before its backstop, and that
only the current registrar acts. `test/PrizeFactoryDeploy.t.sol` covers the deployment script
and, with `BASE_RPC_URL` and `ROBINHOOD_RPC_URL` set, runs a whole prize on a
fork of each chain with the real stablecoin (create, deposit, split, bind,
pay, withdraw the rest, claim fees); without them those two tests are
skipped. [The prize vault specification](../../../spec/contracts/evmPrize.md)
states the rules as laws. [The deployment record](../DEPLOY-MAINNET.md#prize-factory)
is filled in when a factory is deployed.
