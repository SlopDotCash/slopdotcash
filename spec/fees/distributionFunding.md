# Funding the contributor distributor from the Robinhood Chain fee wallet

Operator decision, 14 December 2026: the contributor distribution is
withdrawn. The [purchase pool](./buybackPool.md) burns half of all acquired
SLOP and its contributor share is always zero, so every month's amount is
zero, and `SLOP_DISTRIBUTION_MODE` is `off` in production and staging. This
specification records the withdrawn design; nothing it describes moves SLOP.

Owner decision, 11 December 2026 ("Approve both, dry_run"): the Robinhood
Chain fee-wallet key may transfer SLOP only to the pinned second
ReferralDistributor instance of the [distribution
binding](./distributionFilings.md), in exactly the amount the next filed
root needs, and the transfer stays in dry run until the owner's explicit
activation change. PRD section 6 (BUY-15) and the [signer
boundaries](../settlement/signer.md) record this as one of the two approved
exceptions to "service keys never move funds", with the human-check dispute
resolver's settlement; the submission-fee resolvers' fixed refund-or-kept
outcomes are bounded separately by [submission-fee
sends](./submissionFeeSends.md). The funding is just in time: the SLOP the
[purchase pool](./buybackPool.md) keeps as the contributor share stays in
the fee wallet until a root needs it.

The leg reuses the fee wallet's existing send discipline: the SLOP token's
paused check, the balance check, simulation, one free nonce of the
Robinhood Chain fee journal, a journal row before broadcast
([conversion](./conversion.md)), settlement only from a finalized receipt
whose transfer log moves exactly the amount from the fee wallet to the
distributor, and the same-nonce fee-only replacement with unchanged
content. Its gas draws from the one Robinhood Chain native budget that
claims, approvals, purchases and replacements already share: at most
0.0002 ETH per transaction and 0.002 ETH per UTC day for every send of that
wallet together, not a second budget beside it. `SLOP_DISTRIBUTION_MODE`
is `off`, `dry_run` or `live`: production `off` (operator decision,
22 December 2026; `dry_run` before it), staging `off`. Only the
Worker sends the leg's decisions, evidence and signatures; only the owner
records the binding and the activation evidence, and changes the mode.
The SLOP token's owner can pause and mint; a pause waits funding and claims
alike.

## Story: Fund exactly what the next root needs, only to the pinned distributor

> As the owner, I want the fee wallet to send the contributor distributor
> only the SLOP a filed root needs, so that a hot key never parks more SLOP
> in a contract than members can claim.

### Each funding evaluation checks the distributor, the amount, the filings, the treasury balance and the gas, in order

The root is the newest live tree of the [distribution
program](../settlement/slopDistribution.md) not yet posted: its tree
identifier and its total, which counts only accounts with a pinned wallet,
so a member without one never adds to the funding. The effective filings'
placed total is checked separately. Before signing, the Worker reads the
distributor at a finalized block: its
address, code hash, token, owner and poster must equal the binding, the
owner must not be the fee wallet, and the block must be at or after the
deployment. The amount is the root's total less the distributor's balance
plus everything already claimed from it; an amount of zero or less is
skipped as already funded, never an error, so after a void or a donation
the poster may still post. A paused token or distributor waits. An amount
above the 2,000,000 SLOP growth cap is skipped. The fee wallet's funding so
far plus the amount never exceeds the root's total, the root's total never
exceeds what the effective filings place, and that never exceeds the
contributor share. The fee wallet's finalized SLOP balance must cover the
amount on top of the treasury-held SLOP still in the wallet, so funding
never draws on the treasury's three quarters, even after burns beyond the
quarter left the wallet with less than the treasury share; it waits
instead. The gas reservation stays within the per-transaction ceiling and,
with the day's liability of the shared native budget, within the daily
ceiling. A dry run with acceptable terms is recorded as quoted and signs
nothing. A repeated decision with the same root, state, reason, amount and
mode adds no record.

```quint
import money as M from "../settlement/money"
import runtime as R from "./runtime"
import buyback as B from "./buyback"
import distributionFilings as DF from "./distributionFilings"
import referrals as RF from "../settlement/referrals"
type FundingState = Quoted | Pending | Skipped
type FundingReason = NoReason | DistributorMismatch | AlreadyFunded | TokenPaused | AboveGrowthCap | AboveFiled
  | AboveShare | BelowTreasury | GasAbove
type FundingDecision = { root: int, state: FundingState, reason: FundingReason, amount: M::Amount, live: bool }
type DistributorView = { address: str, codeHash: str, token: str, owner: str, poster: str, paused: bool,
  balance: M::Amount, claimed: M::Amount, finalizedBlock: int }
type FundingRequest = { tx: int, root: int, rootTotal: M::Amount, filedTotal: M::Amount, share: M::Amount,
  view: DistributorView, walletBalance: M::Amount, treasuryInWallet: M::Amount, tokenPaused: bool, gas: int, dayLiability: int }
type FundingSend = { tx: int, root: int, amount: M::Amount, phase: B::SendPhase }
type FundingReceipt = { tx: int, succeeded: bool, finalized: bool, transferred: M::Amount, fromFeeWallet: bool, toDistributor: bool, slopToken: bool }
type Funding = { mode: R::Mode, environment: R::Environment, binding: DF::Binding, bound: bool, watched: bool, activated: bool,
  current: FundingSend, sends: List[FundingSend], decisions: List[FundingDecision], txs: List[int] }
pure val noFundingSend: FundingSend = { tx: 0, root: 0, amount: M::zero, phase: B::NoSend }
pure val unbound: DF::Binding = { distributor: "", network: RF::RobinhoodTestnet, deployBlock: 0, codeHash: "", codeHashBlock: 0,
  token: "", tokenUnit: M::zero, owner: "", poster: "", feeWallet: "", referralPoster: "", attester: "", disputeResolver: "" }
pure val initial: Funding = { mode: R::Off, environment: R::Production, binding: unbound, bound: false, watched: false, activated: false,
  current: noFundingSend, sends: List(), decisions: List(), txs: List() }
pure def openFunding(s: FundingSend): bool = s.phase == B::Submitted or s.phase == B::Unknown
pure def fundingOpenFor(f: Funding, root: int): bool = openFunding(f.current) and f.current.root == root
pure def fundedTotal(f: Funding): M::Amount =
  f.sends.foldl(M::zero, (sum, s) => if (s.phase == B::Finalized) M::addAmounts(sum, s.amount) else sum)
pure def distributorMatches(b: DF::Binding, view: DistributorView): bool = view.address == b.distributor
  and view.codeHash == b.codeHash and view.token == b.token and view.owner == b.owner and view.owner != b.feeWallet
  and view.poster == b.poster and view.finalizedBlock >= b.deployBlock
pure def fundingAmount(request: FundingRequest): M::Amount =
  val held = M::addAmounts(request.view.balance, request.view.claimed)
  if (M::compareAmounts(request.rootTotal, held) > 0) M::subtractAmounts(request.rootTotal, held) else M::zero
pure def requestShaped(request: FundingRequest): bool = request.root > 0 and M::validAmount(request.rootTotal)
  and M::validAmount(request.filedTotal) and M::validAmount(request.share) and M::validAmount(request.view.balance)
  and M::validAmount(request.view.claimed) and M::validAmount(request.walletBalance) and M::validAmount(request.treasuryInWallet)
  and request.gas >= 0 and request.dayLiability >= 0
pure def fundingDecision(f: Funding, request: FundingRequest): FundingDecision =
  val amount = fundingAmount(request)
  val base = { root: request.root, state: Skipped, reason: NoReason, amount: amount, live: f.mode == R::Live }
  if (not(distributorMatches(f.binding, request.view))) { ...base, reason: DistributorMismatch }
  else if (not(M::positiveAmount(amount))) { ...base, reason: AlreadyFunded }
  else if (request.tokenPaused or request.view.paused) { ...base, state: Pending, reason: TokenPaused }
  else if (M::compareAmounts(amount, DF::growthCap(f.binding)) > 0) { ...base, reason: AboveGrowthCap }
  else if (M::compareAmounts(M::addAmounts(fundedTotal(f), amount), request.rootTotal) > 0
    or M::compareAmounts(request.rootTotal, request.filedTotal) > 0) { ...base, reason: AboveFiled }
  else if (M::compareAmounts(request.filedTotal, request.share) > 0) { ...base, reason: AboveShare }
  else if (M::compareAmounts(request.walletBalance, M::addAmounts(amount, request.treasuryInWallet)) < 0)
    { ...base, state: Pending, reason: BelowTreasury }
  else if (request.gas <= 0 or request.gas > R::transactionCeilingOf(R::Robinhood)
    or request.dayLiability + request.gas > R::dailyCeilingOf(R::Robinhood)) { ...base, state: Pending, reason: GasAbove }
  else { ...base, state: Quoted }
pure def lastFundingDecision(f: Funding): FundingDecision =
  f.decisions.foldl({ root: 0, state: Quoted, reason: NoReason, amount: M::zero, live: false }, (found, d) => d)
pure def canDecideFunding(f: Funding, request: FundingRequest, by: R::Sender): bool =
  by == R::Worker and f.mode != R::Off and f.bound and not(openFunding(f.current)) and requestShaped(request)
    and (fundingDecision(f, request).state != Quoted or f.mode == R::DryRun)
pure def decideFunding(f: Funding, request: FundingRequest, by: R::Sender): Funding =
  val d = fundingDecision(f, request)
  if (lastFundingDecision(f) == d) f else { ...f, decisions: f.decisions.append(d) }
pure def sometimesFundingDryQuoted(f: Funding): bool = f.decisions.some(d => d.state == Quoted and not(d.live))
pure def sometimesAlreadyFunded(f: Funding): bool = f.decisions.some(d => d.reason == AlreadyFunded)
pure def sometimesBelowTreasury(f: Funding): bool = f.decisions.some(d => d.reason == BelowTreasury)
```

### A live funding transfer is signed only by the Worker, one at a time, and counts only from its finalized receipt

A transfer is signed only in live mode, after the owner recorded the
binding, the independent watcher and the activation evidence, only for a
quoted decision, with a new transaction identifier, and only while no other
funding transfer is open. At signing the fee wallet re-derives the amount
from the stored tree's total and the distributor's finalized balance and
claims and refuses any other amount, an amount above the growth cap, a
wallet balance below the amount plus the treasury-held SLOP, a distributor
whose owner or poster differs from the binding, and a paused token or
distributor. Each transfer is journaled before broadcast in the funding
journal, keyed by its tree, as submitted, unknown, finalized or failed; the
poster reads that journal. A journaled transfer keeps its same-nonce
fee-only replacement, with unchanged content, whatever the current mode, so
that turning the distribution off never strands the fee wallet's nonce; no
new transfer is signed outside live mode.
A lost response leaves it unknown. A finalized success whose transfer log
moves exactly the amount of SLOP from the fee wallet to the distributor
counts as funded; a finalized failure funds nothing and the next run
evaluates again. Funding never signs an approval, a burn or any call to the
distributor, never transfers to another address and never funds the
referral distributor.

```quint
pure def canFund(f: Funding, request: FundingRequest, by: R::Sender): bool =
  by == R::Worker and f.mode == R::Live and f.bound and f.watched and f.activated and f.environment == R::Production
    and not(openFunding(f.current)) and requestShaped(request) and fundingDecision(f, request).state == Quoted
    and request.tx > 0 and not(f.txs.includes(request.tx))
pure def fund(f: Funding, request: FundingRequest, by: R::Sender): Funding =
  { ...f, current: { tx: request.tx, root: request.root, amount: fundingAmount(request), phase: B::Submitted },
    txs: f.txs.append(request.tx) }
pure def canLoseFunding(f: Funding, tx: int, by: R::Sender): bool = by == R::Worker and f.current.tx == tx and f.current.phase == B::Submitted
pure def loseFunding(f: Funding, tx: int, by: R::Sender): Funding = { ...f, current: { ...f.current, phase: B::Unknown } }
pure def canSettleFunding(f: Funding, receipt: FundingReceipt, by: R::Sender): bool =
  by == R::Worker and openFunding(f.current) and receipt.tx == f.current.tx and receipt.finalized
    and (receipt.succeeded implies (receipt.fromFeeWallet and receipt.toDistributor and receipt.slopToken
      and M::validAmount(receipt.transferred) and M::equalAmounts(receipt.transferred, f.current.amount)))
pure def settleFunding(f: Funding, receipt: FundingReceipt, by: R::Sender): Funding =
  val landed = { ...f.current, phase: if (receipt.succeeded) B::Finalized else B::Failed }
  { ...f, current: landed, sends: f.sends.append(landed) }
pure def sometimesFunded(f: Funding): bool = f.sends.some(s => s.phase == B::Finalized)
pure def sometimesFundingFailed(f: Funding): bool = f.sends.some(s => s.phase == B::Failed)
pure def sometimesFundingUnknown(f: Funding): bool = f.current.phase == B::Unknown
```

## Story: Keep funding in dry run until the owner activates it

### The mode is off, dry run or live; staging stays off and live needs the recorded binding and activation

Only the owner changes the mode, records the binding once (never while
live), records the independent watcher's evidence (its operator is none of
the poster, the fee wallet and the distributor owner) and records the
activation evidence, which needs the binding, the recorded watcher and a dry
run, as the [distribution program](../settlement/slopDistribution.md)
requires of the same shared configuration record. Off is always reachable and keeps every record. A dry run starts
only in production; staging stays off. Live comes only from a dry run with
the binding, the watcher and the activation recorded. The release that publishes the
Worker may select staging only before anything was decided.

```quint
pure def canSelectStaging(f: Funding, by: R::Sender): bool = by == R::ReleaseWorkflow and f.environment == R::Production
  and f.mode == R::Off and f.decisions.length() == 0 and f.txs.length() == 0
pure def selectStaging(f: Funding, by: R::Sender): Funding = { ...f, environment: R::Staging }
pure def canRecordBinding(f: Funding, binding: DF::Binding, by: R::Sender): bool =
  by == R::Owner and not(f.bound) and f.mode != R::Live and DF::validBinding(binding)
pure def recordBinding(f: Funding, binding: DF::Binding, by: R::Sender): Funding = { ...f, binding: binding, bound: true }
pure def canRecordWatcher(f: Funding, operator: str, by: R::Sender): bool = by == R::Owner and f.bound and not(f.watched)
  and f.mode != R::Live and operator != "" and operator != f.binding.poster and operator != f.binding.feeWallet
  and operator != f.binding.owner
pure def recordWatcher(f: Funding, operator: str, by: R::Sender): Funding = { ...f, watched: true }
pure def canRecordActivation(f: Funding, by: R::Sender): bool = by == R::Owner and f.bound and f.watched and f.mode == R::DryRun
  and not(f.activated)
pure def recordActivation(f: Funding, by: R::Sender): Funding = { ...f, activated: true }
pure def canSetMode(f: Funding, mode: R::Mode, by: R::Sender): bool = by == R::Owner and mode != f.mode
  and (if (mode == R::DryRun) f.mode == R::Off and f.environment == R::Production
    else if (mode == R::Live) f.mode == R::DryRun and f.bound and f.watched and f.activated and f.environment == R::Production
    else true)
pure def setMode(f: Funding, mode: R::Mode, by: R::Sender): Funding = { ...f, mode: mode }
pure def alwaysStagingOff(f: Funding): bool = f.environment == R::Staging implies f.mode == R::Off
pure def alwaysLiveActivated(f: Funding): bool = f.mode == R::Live implies f.bound and f.watched and f.activated and f.environment == R::Production
pure def alwaysBindingValid(f: Funding): bool = f.bound implies DF::validBinding(f.binding)
pure def alwaysDryRunSignsNothing(f: Funding): bool = f.decisions.every(d => d.state == Quoted implies not(d.live))
pure def alwaysSendsSettled(f: Funding): bool = f.sends.every(s => s.phase == B::Finalized or s.phase == B::Failed)
pure def stepFundingNeedsLive(before: Funding, via: str, after: Funding): bool =
  via == "fund" implies (before.mode == R::Live and before.watched and before.activated)
pure def stepFundingRetained(before: Funding, after: Funding): bool = before.sends.every(s => after.sends.includes(s))
  and before.txs.every(t => after.txs.includes(t)) and before.decisions.every(d => after.decisions.includes(d))
pure def stepBindingFixed(before: Funding, after: Funding): bool = before.bound implies (after.bound and after.binding == before.binding)
pure def sometimesLive(f: Funding): bool = f.mode == R::Live
pure def sometimesStagingOff(f: Funding): bool = f.environment == R::Staging
```

### Simulation samples

These sets bound simulation only.

```quint
pure val bindingSample: DF::Binding = { distributor: "distributor", network: RF::RobinhoodTestnet, deployBlock: 5, codeHash: "code",
  codeHashBlock: 5, token: "test-token", tokenUnit: List(10), owner: "owner", poster: "poster", feeWallet: "fees", referralPoster: "referral-poster",
  attester: "attester", disputeResolver: DF::disputeResolverFor(RF::RobinhoodTestnet) }
pure val viewSample: DistributorView = { address: "distributor", codeHash: "code", token: "test-token", owner: "owner", poster: "poster",
  paused: false, balance: List(2), claimed: List(1), finalizedBlock: 6 }
pure val requestSample: FundingRequest = { tx: 7, root: 1, rootTotal: List(8), filedTotal: List(8), share: List(9), view: viewSample,
  walletBalance: List(20), treasuryInWallet: List(10), tokenPaused: false, gas: 1000, dayLiability: 0 }
pure val byValues = Set(R::Worker, R::Owner, R::ReleaseWorkflow)
pure val modeValues = Set(R::Off, R::DryRun, R::Live)
pure val bindingValues = Set(bindingSample, { ...bindingSample, distributor: DF::referralDistributorAddress }, { ...bindingSample, poster: "owner" })
pure val requestValues = Set(requestSample, { ...requestSample, rootTotal: List(3), filedTotal: List(3) },
  { ...requestSample, view: { ...viewSample, codeHash: "referral-code" } }, { ...requestSample, tokenPaused: true },
  { ...requestSample, walletBalance: List(12) }, { ...requestSample, rootTotal: List(9) }, { ...requestSample, gas: 300000000 })
pure val txValues = Set(7)
pure val receiptValues = Set({ tx: 7, succeeded: true, finalized: true, transferred: List(5), fromFeeWallet: true, toDistributor: true, slopToken: true },
  { tx: 7, succeeded: false, finalized: true, transferred: List(0), fromFeeWallet: true, toDistributor: true, slopToken: true },
  { tx: 7, succeeded: true, finalized: true, transferred: List(4), fromFeeWallet: true, toDistributor: true, slopToken: true })
pure val operatorValues = Set("watcher", "poster")
pure val eval_witness_sometimesFunded = (
  ("recordBinding", bindingSample, R::Owner),
  ("recordWatcher", "watcher", R::Owner),
  ("setMode", R::DryRun, R::Owner),
  ("recordActivation", R::Owner),
  ("setMode", R::Live, R::Owner),
  ("fund", requestSample, R::Worker),
  ("settleFunding", { tx: 7, succeeded: true, finalized: true, transferred: List(5), fromFeeWallet: true, toDistributor: true, slopToken: true }, R::Worker))
pure val eval_witness_sometimesFundingDryQuoted = (
  ("recordBinding", bindingSample, R::Owner),
  ("setMode", R::DryRun, R::Owner),
  ("decideFunding", requestSample, R::Worker))
pure val eval_witness_sometimesBelowTreasury = (
  ("recordBinding", bindingSample, R::Owner),
  ("setMode", R::DryRun, R::Owner),
  ("decideFunding", { ...requestSample, walletBalance: List(12) }, R::Worker))
pure val eval_witness_sometimesAlreadyFunded = (
  ("recordBinding", bindingSample, R::Owner),
  ("setMode", R::DryRun, R::Owner),
  ("decideFunding", { ...requestSample, rootTotal: List(3), filedTotal: List(3) }, R::Worker))
```
