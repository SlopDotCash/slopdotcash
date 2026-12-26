# Sponsor-funded review fund

Issue #4057 (part of #4040): a third-party sponsor funds a fixed flat fee for
each qualifying review decision — merge or close/reject — on outside pull
requests of a project's counted repositories during a UTC month, independent of
any monthly pool's size. Pay never depends on the verdict, stops cleanly at
each maintainer's monthly cap and at the fund's monthly budget, excludes a
maintainer's own pull requests and accounts on the payout exclusion list, and
publishes an immutable public receipt per qualifying decision for the funder's
giving report. Payout totals settle over the existing settlement payout rails
with no contract changes.

One instance models one review fund across UTC months, from its opening to its
settlement, carrying the sponsor's configured terms forward. [Exact
amounts](./money.md) provides full-width base-unit arithmetic, [reward weights
and payout exclusions](./payoutExclusions.md) provides UTC-month progression
and exclusion checks, and [maintainer share of a monthly
amount](./maintainerShare.md) provides the canonical outside pull request
decision record and qualification rules.

## Story: Pay a flat fee for each qualifying review decision

> As a sponsor, I want to pay maintainers a fixed flat fee for each merge or
> reject decision on outside pull requests, capped per maintainer and per month,
> with a public receipt per decision, so that pay never depends on the verdict
> and stops cleanly at the cap.

### Every qualifying outside pull request decision earns the same fixed flat fee regardless of verdict

A review fund counts exactly the decisions admitted by [maintainer
share](./maintainerShare.md) (`countedDecision`): an outside pull request
merged or closed by a human account other than its author, excluding
head-deletion closes and closes without a repository role. Terms are valid when
`feePerDecision`, `maintainerCap` and `monthlyBudget` are valid nonnegative
amounts and, whenever `feePerDecision` is positive, both `maintainerCap` and
`monthlyBudget` cover at least one decision fee. For any counted decision, a
merge (`MergedByMaintainer`) and a reject (`ClosedByMaintainer`) produce the
exact same receipt status and payout amount.

```quint
import money as M from "./money"
import payoutExclusions as X from "./payoutExclusions"
import maintainerShare as MS from "./maintainerShare"
type FundTerms = { feePerDecision: M::Amount, maintainerCap: M::Amount, monthlyBudget: M::Amount }
type ReceiptStatus = Paid | StoppedAtMaintainerCap | StoppedAtFundBudget | Excluded
type DecisionReceipt = { repository: int, pull: int, author: int, decider: int, kind: MS::DecisionKind, status: ReceiptStatus, amount: M::Amount }
type MaintainerPayout = { actor: int, decisions: int, paidDecisions: int, amount: M::Amount }
type SettlementAcc = { receipts: List[DecisionReceipt], fundSpent: M::Amount }
pure val zeroTerms: FundTerms = { feePerDecision: M::zero, maintainerCap: M::zero, monthlyBudget: M::zero }
pure def validTerms(terms: FundTerms): bool =
  M::validAmount(terms.feePerDecision) and M::validAmount(terms.maintainerCap) and M::validAmount(terms.monthlyBudget)
    and (M::positiveAmount(terms.feePerDecision) implies
      M::compareAmounts(terms.maintainerCap, terms.feePerDecision) >= 0
        and M::compareAmounts(terms.monthlyBudget, terms.feePerDecision) >= 0)
pure def activeTerms(terms: FundTerms): bool =
  validTerms(terms) and M::positiveAmount(terms.feePerDecision)
pure def receiptTotal(receipts: List[DecisionReceipt]): M::Amount =
  receipts.foldl(M::zero, (sum, r) => M::addAmounts(sum, r.amount))
pure def actorPaidSoFar(receipts: List[DecisionReceipt], actor: int): M::Amount =
  receiptTotal(receipts.select(r => r.decider == actor and r.status == Paid))
pure def payoutTotal(payouts: List[MaintainerPayout]): M::Amount =
  payouts.foldl(M::zero, (sum, p) => M::addAmounts(sum, p.amount))
pure def decideReceipt(d: MS::Decision, receiptsSoFar: List[DecisionReceipt], fundSpentSoFar: M::Amount,
  exclusions: List[X::Exclusion], period: int, terms: FundTerms): DecisionReceipt =
  val nextActorPaid = M::addAmounts(actorPaidSoFar(receiptsSoFar, d.decider), terms.feePerDecision)
  val nextFundSpent = M::addAmounts(fundSpentSoFar, terms.feePerDecision)
  if (X::excludedIn(exclusions, d.decider, period))
    { repository: d.repository, pull: d.pull, author: d.author, decider: d.decider, kind: d.kind, status: Excluded, amount: M::zero }
  else if (M::compareAmounts(nextActorPaid, terms.maintainerCap) > 0)
    { repository: d.repository, pull: d.pull, author: d.author, decider: d.decider, kind: d.kind, status: StoppedAtMaintainerCap, amount: M::zero }
  else if (M::compareAmounts(nextFundSpent, terms.monthlyBudget) > 0)
    { repository: d.repository, pull: d.pull, author: d.author, decider: d.decider, kind: d.kind, status: StoppedAtFundBudget, amount: M::zero }
  else
    { repository: d.repository, pull: d.pull, author: d.author, decider: d.decider, kind: d.kind, status: Paid, amount: terms.feePerDecision }
pure def lawMergeAndClosePaySameFee(d: MS::Decision, receiptsSoFar: List[DecisionReceipt], fundSpentSoFar: M::Amount,
  exclusions: List[X::Exclusion], period: int, terms: FundTerms): bool =
  val merged = decideReceipt({ ...d, kind: MS::MergedByMaintainer }, receiptsSoFar, fundSpentSoFar, exclusions, period, terms)
  val closed = decideReceipt({ ...d, kind: MS::ClosedByMaintainer }, receiptsSoFar, fundSpentSoFar, exclusions, period, terms)
  merged.status == closed.status and merged.amount == closed.amount
```

### Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts

When a month has active terms, settlement walks the counted decisions in order:
an excluded decider receives an `Excluded` receipt of zero, a decision that
would push the decider past `maintainerCap` receives `StoppedAtMaintainerCap`
with zero, a decision that would push total fund spending past `monthlyBudget`
receives `StoppedAtFundBudget` with zero, and every other counted decision
receives `Paid` with the exact `feePerDecision`. Uncounted decisions — including
a maintainer's own pull request, bots, head-deletion closes and closes without a
repository role — receive no receipt and no pay. An inactive fund (`feePerDecision`
zero) emits no receipts and pays nothing. Each deciding account with at least
one paid receipt gets one aggregated `MaintainerPayout` row for the settlement
payout rail.

```quint
pure def applyDecision(acc: SettlementAcc, d: MS::Decision, exclusions: List[X::Exclusion], period: int, terms: FundTerms): SettlementAcc =
  val receipt = decideReceipt(d, acc.receipts, acc.fundSpent, exclusions, period, terms)
  { receipts: acc.receipts.append(receipt),
    fundSpent: if (receipt.status == Paid) M::addAmounts(acc.fundSpent, receipt.amount) else acc.fundSpent }
pure def settleDecisions(decisions: List[MS::Decision], exclusions: List[X::Exclusion], period: int, terms: FundTerms): SettlementAcc =
  if (not(activeTerms(terms))) { receipts: List(), fundSpent: M::zero }
  else decisions.select(d => MS::countedDecision(d)).foldl({ receipts: List(), fundSpent: M::zero }, (acc, d) =>
    applyDecision(acc, d, exclusions, period, terms))
pure def payoutForActor(actor: int, receipts: List[DecisionReceipt]): MaintainerPayout =
  val allForActor = receipts.select(r => r.decider == actor)
  val paidForActor = allForActor.select(r => r.status == Paid)
  { actor: actor, decisions: allForActor.length(), paidDecisions: paidForActor.length(), amount: receiptTotal(paidForActor) }
pure def maintainerPayouts(deciders: List[int], receipts: List[DecisionReceipt]): List[MaintainerPayout] =
  deciders.select(a => receipts.some(r => r.decider == a and r.status == Paid)).listMap(a => payoutForActor(a, receipts))
pure def lawOwnPrGetsNoReceipt(d: MS::Decision, exclusions: List[X::Exclusion], period: int, terms: FundTerms): bool =
  d.decider == d.author implies settleDecisions(List(d), exclusions, period, terms).receipts.length() == 0
pure def lawInactiveTermsPayNothing(decisions: List[MS::Decision], exclusions: List[X::Exclusion], period: int): bool =
  val result = settleDecisions(decisions, exclusions, period, zeroTerms)
  result.receipts.length() == 0 and M::equalAmounts(result.fundSpent, M::zero)
```

### Term changes start with the next UTC month, and a month settles once from a complete read

An operator sets the fund's terms for later months; the month already open keeps
the terms it opened with. A change made while the month is open takes effect in
the next UTC month; one made after the month closes waits one month more so
neither the closed month nor the already-open next month changes retroactively.
After the month closes, the trusted workflow reads outside pull request
decisions for the project's counted repositories. A month with active terms
settles only from a complete read of that exact month and its counted
repositories; a failed read settles nothing and may be retried. An inactive
month needs no read. Once settled, receipts, maintainer payouts and total paid
are fixed for that month.

```quint
type ReviewFundPhase = FundOpen | FundClosed | FundSettled
type ReviewFundMonth = { phase: ReviewFundPhase, period: int, setting: FundTerms, monthTerms: FundTerms, nextTerms: FundTerms,
  repositories: List[int], exclusions: List[X::Exclusion], read: MS::DecisionRead, record: MS::DecisionRecord,
  receipts: List[DecisionReceipt], payouts: List[MaintainerPayout], totalPaid: M::Amount }
pure val operator = "operator"
pure val workflow = "monthly-workflow"
pure val clock = "clock"
pure val initial: ReviewFundMonth = { phase: FundOpen, period: 202612, setting: zeroTerms, monthTerms: zeroTerms, nextTerms: zeroTerms,
  repositories: List(), exclusions: List(), read: MS::NotRead, record: MS::noRecord, receipts: List(), payouts: List(), totalPaid: M::zero }
pure def canSetTerms(f: ReviewFundMonth, terms: FundTerms, by: str): bool =
  by == operator and validTerms(terms)
pure def setTerms(f: ReviewFundMonth, terms: FundTerms, by: str): ReviewFundMonth =
  { ...f, setting: terms, nextTerms: if (f.phase == FundOpen) terms else f.nextTerms }
pure def canCloseMonth(f: ReviewFundMonth, repositories: List[int], exclusions: List[X::Exclusion], by: str): bool =
  by == clock and f.phase == FundOpen and repositories.length() > 0
pure def closeMonth(f: ReviewFundMonth, repositories: List[int], exclusions: List[X::Exclusion], by: str): ReviewFundMonth =
  { ...f, phase: FundClosed, repositories: repositories, exclusions: exclusions }
pure def readPending(f: ReviewFundMonth): bool =
  f.phase == FundClosed and activeTerms(f.monthTerms) and f.read != MS::ReadComplete
pure def canReadFails(f: ReviewFundMonth, by: str): bool = by == workflow and readPending(f)
pure def readFails(f: ReviewFundMonth, by: str): ReviewFundMonth = { ...f, read: MS::ReadFailed }
pure def canReadCompletes(f: ReviewFundMonth, record: MS::DecisionRecord, by: str): bool =
  by == workflow and readPending(f) and MS::validRecord(record, f.period, f.repositories)
pure def readCompletes(f: ReviewFundMonth, record: MS::DecisionRecord, by: str): ReviewFundMonth =
  { ...f, read: MS::ReadComplete, record: record }
pure def canSettleMonth(f: ReviewFundMonth, by: str): bool =
  by == workflow and f.phase == FundClosed and (not(activeTerms(f.monthTerms)) or f.read == MS::ReadComplete)
pure def settleMonth(f: ReviewFundMonth, by: str): ReviewFundMonth =
  val result = settleDecisions(f.record.decisions, f.exclusions, f.period, f.monthTerms)
  { ...f, phase: FundSettled, receipts: result.receipts,
    payouts: maintainerPayouts(f.record.deciders, result.receipts), totalPaid: result.fundSpent }
pure def canNextMonth(f: ReviewFundMonth, by: str): bool = by == clock and f.phase == FundSettled
pure def nextMonth(f: ReviewFundMonth, by: str): ReviewFundMonth =
  { ...initial, period: X::nextPeriod(f.period), setting: f.setting, monthTerms: f.nextTerms, nextTerms: f.setting }
```

### Rules

A fund's chain is the chain of its network, because fund creation derives the
chain from the network; a giving report or decision receipt whose fund chain
differs from its network's chain is refused like an unknown network or chain.
Every configured and active term set is valid, and every settled month keeps its
opening terms: a revision while open starts next month, and one after close
waits an extra month. A settled month pays at most `monthlyBudget` in all and at
most `maintainerCap` to each maintainer. Every `Paid` receipt carries the exact
`feePerDecision` and every unpaid receipt carries zero; no receipt belongs to an
author's own pull request or an invalid decider; no excluded account receives a
paid receipt or a payout row. The receipt amounts and the maintainer payout
amounts both sum to `totalPaid`. A month with positive payouts settles only from
a complete read of that month and its counted repositories, and decisions are
read only for a closed month with active terms.

```quint
pure def alwaysTermsValid(f: ReviewFundMonth): bool =
  validTerms(f.setting) and validTerms(f.monthTerms) and validTerms(f.nextTerms)
pure def stepTermsStartNextMonth(before: ReviewFundMonth, via: str, after: ReviewFundMonth): bool =
  after.monthTerms == (if (via == "nextMonth") before.nextTerms else before.monthTerms)
pure def stepRevisionAfterCloseWaitsAMonth(before: ReviewFundMonth, via: str, after: ReviewFundMonth): bool =
  after.nextTerms == (if (via == "nextMonth" or (via == "setTerms" and before.phase == FundOpen)) after.setting else before.nextTerms)
pure def alwaysTotalPaidValid(f: ReviewFundMonth): bool = M::validAmount(f.totalPaid)
pure def alwaysPaidWithinFundBudget(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies M::compareAmounts(f.totalPaid, f.monthTerms.monthlyBudget) <= 0
pure def alwaysMaintainersWithinCap(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies f.payouts.every(p => M::compareAmounts(p.amount, f.monthTerms.maintainerCap) <= 0)
pure def alwaysPaidReceiptsExactFlatFee(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies f.receipts.every(r =>
    (r.status == Paid implies M::equalAmounts(r.amount, f.monthTerms.feePerDecision))
      and (r.status != Paid implies M::equalAmounts(r.amount, M::zero)))
pure def alwaysNoOwnPrPaid(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies f.receipts.every(r => r.decider != r.author and r.decider > 0)
pure def alwaysExcludedGetsNoPayment(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies
    (f.receipts.every(r => X::excludedIn(f.exclusions, r.decider, f.period) implies r.status != Paid)
      and f.payouts.every(p => not(X::excludedIn(f.exclusions, p.actor, f.period))))
pure def alwaysTotalsConserved(f: ReviewFundMonth): bool =
  f.phase == FundSettled implies
    (M::equalAmounts(receiptTotal(f.receipts), f.totalPaid) and M::equalAmounts(payoutTotal(f.payouts), f.totalPaid))
pure def alwaysSettledOnlyFromCompleteRead(f: ReviewFundMonth): bool =
  (f.phase == FundSettled and M::positiveAmount(f.totalPaid)) implies (f.read == MS::ReadComplete and activeTerms(f.monthTerms))
pure def alwaysCompleteReadIsTheMonth(f: ReviewFundMonth): bool =
  f.read == MS::ReadComplete implies MS::validRecord(f.record, f.period, f.repositories)
pure def alwaysReadOnlyWhenActive(f: ReviewFundMonth): bool =
  f.read != MS::NotRead implies (activeTerms(f.monthTerms) and f.phase != FundOpen)
pure def sometimesMergeAndClosePaidEqually(f: ReviewFundMonth): bool =
  f.phase == FundSettled
    and f.receipts.some(r => r.kind == MS::MergedByMaintainer and r.status == Paid)
    and f.receipts.some(r => r.kind == MS::ClosedByMaintainer and r.status == Paid)
pure def sometimesStoppedAtMaintainerCap(f: ReviewFundMonth): bool =
  f.phase == FundSettled
    and f.receipts.some(r => r.status == Paid)
    and f.receipts.some(r => r.status == StoppedAtMaintainerCap)
pure def sometimesStoppedAtFundBudget(f: ReviewFundMonth): bool =
  f.phase == FundSettled
    and f.receipts.some(r => r.status == Paid)
    and f.receipts.some(r => r.status == StoppedAtFundBudget)
pure def sometimesExcludedDecisionUnpaid(f: ReviewFundMonth): bool =
  f.phase == FundSettled and f.receipts.some(r => r.status == Excluded)
pure def sometimesHeldByFailedRead(f: ReviewFundMonth): bool =
  f.phase == FundClosed and f.read == MS::ReadFailed
pure def sometimesChangeWaitsForNextMonth(f: ReviewFundMonth): bool =
  f.phase == FundSettled and f.setting != f.monthTerms
```

### Simulation samples

```quint
pure val sampleDecision: MS::Decision = { repository: 1, pull: 1, author: 9, authorOutside: true, decider: 1, deciderBot: false,
  kind: MS::MergedByMaintainer, period: 202701, headForkOwnedByDecider: false, headForkMissing: false,
  deciderDeletedHeadWithinWindow: false, deciderHoldsRole: true }
pure val sampleTermsCap: FundTerms = { feePerDecision: List(25), maintainerCap: List(25), monthlyBudget: List(75) }
pure val sampleTermsBudget: FundTerms = { feePerDecision: List(25), maintainerCap: List(75), monthlyBudget: List(50) }
pure val sampleTermsInvalid: FundTerms = { feePerDecision: List(25), maintainerCap: List(10), monthlyBudget: List(50) }
pure val termsValues = Set(zeroTerms, sampleTermsCap, sampleTermsBudget, sampleTermsInvalid)
pure val sampleRecord: MS::DecisionRecord = { period: 202701, repositories: List(1), deciders: List(1, 2), digest: "rf1",
  decisions: List(
    sampleDecision,
    { ...sampleDecision, pull: 2, decider: 1, kind: MS::ClosedByMaintainer },
    { ...sampleDecision, pull: 3, decider: 2, kind: MS::ClosedByMaintainer },
    { ...sampleDecision, pull: 4, decider: 2, kind: MS::MergedByMaintainer }) }
pure val sampleOwnRecord: MS::DecisionRecord = { period: 202701, repositories: List(1), deciders: List(1), digest: "rf2",
  decisions: List({ ...sampleDecision, author: 1, decider: 1, kind: MS::ClosedByMaintainer }) }
pure val recordValues = Set(sampleRecord, sampleOwnRecord,
  { period: 202612, repositories: List(1), deciders: List(1), digest: "rf3", decisions: List({ ...sampleDecision, period: 202612 }) })
pure val repositoriesValues = Set(List(1), List(1, 2))
pure val exclusionsValues = Set(List(), List({ actor: 1, relationship: X::ProjectOwner, fromPeriod: 202612, untilPeriod: 0 }))
pure val dValues = Set(sampleDecision, { ...sampleDecision, author: 1, decider: 1 }, { ...sampleDecision, kind: MS::ClosedByMaintainer })
pure val decisionsValues = Set(List(), List(sampleDecision), sampleRecord.decisions)
pure val receiptsSoFarValues = Set(List(), List({ repository: 1, pull: 1, author: 9, decider: 1, kind: MS::MergedByMaintainer, status: Paid, amount: List(25) }))
pure val fundSpentSoFarValues = Set(M::zero, List(25), List(50))
pure val periodValues = Set(202612, 202701)
pure val byValues = Set(operator, workflow, clock)
pure val weight_setTerms = 3
pure val weight_closeMonth = 3
pure val weight_readCompletes = 5
pure val weight_settleMonth = 4
pure val weight_nextMonth = 4
```
