# Security fix pools and continuous monthly programmes

Issue #4058 extends [private bounty program terms](./program.md) and
[project bounty exclusivity and funding](./bounty.md) with two offerings:

1. A **fix pool**: a sponsor funds a pool paying a fixed award for each
   accepted fix of an already-known vulnerability, while the vulnerability
   finding stays strictly private until the fix ships and disclosure is
   approved.
2. A **continuous monthly programme**: a standing offer with a monthly award
   budget and a configurable monthly programme price (leaving the $3,000/month
   figure configurable per programme).

Under the owner decision of 4 December 2026 (#4040, #4058), every new fix pool
and continuous monthly programme created after the fee-mode change charges the
sponsor Slop's 15% security fee on top of each fixed award
(`M::securityFeeOnTopAmount` and `M::sponsoredReservedAmount` in
[exact asset amounts](../settlement/money.md)), so the fixer receives the full
fixed award. Earlier programmes recorded before the change keep their
published 75/25 `deduct-from-gross` terms immutably across pauses, closures,
and later revisions.

## Story: Configure, fund and operate a fix pool or continuous monthly programme

> As a security sponsor, I want to configure and fund either a fixed-award fix
> pool for known vulnerabilities or a continuous monthly security programme
> charging the 15% fee on top so fixers receive their full fixed award, and
> pause or close it later without altering published terms or trapping
> already-accepted fixes.

### A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms

Only the programme sponsor configures a `Draft` programme into `Paused`.
A new programme starts with `feeOnTop = true` and must configure
`SponsorOnTop15`, where any positive fixed award is valid, the fixer receives
100% of `fixedAward`, and the sponsor's vault reserves `fixedAward` plus
`M::securityFeeOnTopAmount(fixedAward)` (15% rounded upward). Only the
registry history recorder (`earlierRecord = -2`) may mark an unpublished
`Draft` programme as an earlier `DeductFromGross75_25` record, which keeps the
exact 75/25 split requiring divisibility by four (`M::privateSplitPossible`).
A `FixPool` fixes its positive total `poolBudget` (at least `defaultAward`) and
leaves monthly fields zero. A `ContinuousMonthly` programme fixes its positive
`monthlyBudget` (at least `defaultAward`), records a valid nonnegative
configurable `monthlyPrice`, and leaves `poolBudget` zero. Once configured, the
programme is never removed and its published terms and fee mode remain
immutable.

```quint
import money as M from "../settlement/money"
type SecretFinding = str
type ProgrammeKind = FixPool | ContinuousMonthly
type PoolStatus = Draft | Open | Paused | Closed
type FeeMode = DeductFromGross75_25 | SponsorOnTop15
type FixStage = SlotEmpty | SlotOpen | FixSubmitted | FixAccepted | FixShipped
type FindingVisibility = Private | Disclosed
type FixSlot = { finding: SecretFinding, findingDigest: int, fixedAward: M::Amount, stage: FixStage,
  visibility: FindingVisibility, fixAuthor: int, submittedDigest: int, acceptedDigest: int,
  acceptedMonth: int, settledReceipt: int }
type FundingSnapshot = { finalized: bool, observedAt: int, asset: str, free: M::Amount }
type FixPayout = { receipt: int, gross: M::Amount, finalized: bool }
type FixProgramme = { project: str, kind: ProgrammeKind, status: PoolStatus, feeOnTop: bool, feeMode: FeeMode,
  asset: str, poolBudget: M::Amount, defaultAward: M::Amount, monthlyBudget: M::Amount, monthlyPrice: M::Amount,
  activeMonth: int, monthSpend: M::Amount, monthsRecorded: List[int], committed: M::Amount,
  openReserved: M::Amount, funds: FundingSnapshot, clockMs: int, revision: int, sponsor: int,
  reviewers: Set[int], first: FixSlot, second: FixSlot }
pure val fundingObserver = -1
pure val earlierRecord = -2
pure val emptySlot: FixSlot = { finding: "", findingDigest: 0, fixedAward: M::zero, stage: SlotEmpty,
  visibility: Private, fixAuthor: 0, submittedDigest: 0, acceptedDigest: 0, acceptedMonth: 0, settledReceipt: 0 }
pure val noFunds: FundingSnapshot = { finalized: false, observedAt: 0, asset: "", free: M::zero }
pure val initial: FixProgramme = { project: "", kind: FixPool, status: Draft, feeOnTop: true, feeMode: SponsorOnTop15,
  asset: "", poolBudget: M::zero, defaultAward: M::zero, monthlyBudget: M::zero, monthlyPrice: M::zero,
  activeMonth: 0, monthSpend: M::zero, monthsRecorded: List(), committed: M::zero,
  openReserved: M::zero, funds: noFunds, clockMs: 3, revision: 0, sponsor: 10,
  reviewers: Set(20, 21), first: emptySlot, second: emptySlot }
pure def knownSlot(slotId: int): bool = slotId == 1 or slotId == 2
pure def slotOf(p: FixProgramme, slotId: int): FixSlot = if (slotId == 1) p.first else p.second
pure def putSlot(slotId: int, slot: FixSlot, p: FixProgramme): FixProgramme =
  if (slotId == 1) { ...p, first: slot } else { ...p, second: slot }
pure def validAwardForMode(mode: FeeMode, award: M::Amount): bool =
  M::validAmount(award) and M::positiveAmount(award) and (mode == SponsorOnTop15 or M::privateSplitPossible(award))
pure def feeForAward(mode: FeeMode, award: M::Amount): M::Amount =
  if (mode == SponsorOnTop15) M::securityFeeOnTopAmount(award) else M::privateFeeAmount(award)
pure def researcherForAward(mode: FeeMode, award: M::Amount): M::Amount =
  if (mode == SponsorOnTop15) award else M::privateResearcherAmount(award)
pure def reservedForAward(mode: FeeMode, award: M::Amount): M::Amount =
  if (mode == SponsorOnTop15) M::sponsoredReservedAmount(award) else award
pure def canRecordEarlierProgramme(p: FixProgramme, by: int): bool =
  by == earlierRecord and p.status == Draft and p.feeOnTop and p.revision == 0
    and p.first.stage == SlotEmpty and p.second.stage == SlotEmpty
pure def recordEarlierProgramme(p: FixProgramme, by: int): FixProgramme =
  { ...p, feeOnTop: false, feeMode: DeductFromGross75_25 }
pure def canConfigure(p: FixProgramme, by: int, project: str, kind: ProgrammeKind, feeMode: FeeMode,
  asset: str, poolBudget: M::Amount, defaultAward: M::Amount, monthlyBudget: M::Amount, monthlyPrice: M::Amount): bool =
  p.status == Draft and by == p.sponsor and by > 0 and project != "" and asset != ""
    and (if (p.feeOnTop) feeMode == SponsorOnTop15 else feeMode == DeductFromGross75_25)
    and validAwardForMode(feeMode, defaultAward)
    and (if (kind == FixPool)
        M::validAmount(poolBudget) and M::positiveAmount(poolBudget)
          and (feeMode == SponsorOnTop15 or M::privateSplitPossible(poolBudget))
          and M::compareAmounts(defaultAward, poolBudget) <= 0
          and monthlyBudget == M::zero and monthlyPrice == M::zero
      else
        M::validAmount(monthlyBudget) and M::positiveAmount(monthlyBudget)
          and (feeMode == SponsorOnTop15 or M::privateSplitPossible(monthlyBudget))
          and M::compareAmounts(defaultAward, monthlyBudget) <= 0
          and M::validAmount(monthlyPrice) and poolBudget == M::zero)
pure def configure(p: FixProgramme, by: int, project: str, kind: ProgrammeKind, feeMode: FeeMode,
  asset: str, poolBudget: M::Amount, defaultAward: M::Amount, monthlyBudget: M::Amount, monthlyPrice: M::Amount): FixProgramme =
  { ...p, project: project, kind: kind, status: Paused, feeMode: feeMode, asset: asset,
    poolBudget: poolBudget, defaultAward: defaultAward, monthlyBudget: monthlyBudget, monthlyPrice: monthlyPrice,
    revision: p.revision + 1 }
pure def alwaysFeeModeMatchesPolicy(p: FixProgramme): bool =
  if (p.feeOnTop) p.feeMode == SponsorOnTop15 else p.feeMode == DeductFromGross75_25
pure def stepFeeModeFixed(before: FixProgramme, via: str, after: FixProgramme): bool =
  after.feeOnTop == before.feeOnTop
    or (via == "recordEarlierProgramme" and before.feeOnTop and not(after.feeOnTop)
      and before.status == Draft and after.status == Draft and before.revision == 0 and after.revision == 0)
```

### Opening and monthly rollovers require fresh finalized vault funds from the funding observer

Only the funding observer (`-1`) records vault balance snapshots; a sponsor
never supplies funding evidence directly. A snapshot is fresh for 30 minutes
(`1,800,000` ms) when finalized for the programme's asset. Opening a paused
programme requires fresh funds covering open reservations plus
`reservedForAward(p.feeMode, p.defaultAward)` (for `SponsorOnTop15`, the
default award plus its 15% sponsor fee on top). Opening a new continuous
monthly period (`openMonth`) requires `ContinuousMonthly`, `Open` status, a
strictly newer positive month identifier, and fresh funds covering open
reservations plus `reservedForAward(p.feeMode, p.monthlyBudget)`; it resets
`monthSpend` to zero and appends the month to the append-only `monthsRecorded`
history so no month is opened twice. Pausing or closing a programme never
deletes it and leaves accepted fixes eligible to ship, settle and disclose.

```quint
pure def fundsFresh(p: FixProgramme): bool = p.funds.finalized and p.funds.asset == p.asset and p.asset != ""
  and p.clockMs >= p.funds.observedAt and p.clockMs - p.funds.observedAt <= 1800000
pure def fundsCover(p: FixProgramme, amount: M::Amount): bool =
  M::compareAmounts(p.openReserved, p.funds.free) <= 0
    and M::compareAmounts(M::subtractAmounts(p.funds.free, p.openReserved), amount) >= 0
pure def canAdvanceClock(p: FixProgramme, nowMs: int): bool = nowMs > p.clockMs
pure def advanceClock(p: FixProgramme, nowMs: int): FixProgramme = { ...p, clockMs: nowMs }
pure def canObserveFunding(p: FixProgramme, by: int, snapshot: FundingSnapshot): bool =
  by == fundingObserver and p.status != Draft and snapshot.observedAt > p.funds.observedAt and snapshot.observedAt <= p.clockMs
    and M::validAmount(snapshot.free) and (snapshot.finalized implies snapshot.observedAt > 0)
pure def observeFunding(p: FixProgramme, by: int, snapshot: FundingSnapshot): FixProgramme =
  { ...p, funds: snapshot }
pure def canOpenProgramme(p: FixProgramme, by: int): bool =
  by == p.sponsor and p.status == Paused and fundsFresh(p) and fundsCover(p, reservedForAward(p.feeMode, p.defaultAward))
pure def openProgramme(p: FixProgramme, by: int): FixProgramme =
  { ...p, status: Open, revision: p.revision + 1 }
pure def canPauseProgramme(p: FixProgramme, by: int): bool = by == p.sponsor and p.status == Open
pure def pauseProgramme(p: FixProgramme, by: int): FixProgramme =
  { ...p, status: Paused, revision: p.revision + 1 }
pure def canCloseProgramme(p: FixProgramme, by: int): bool =
  by == p.sponsor and (p.status == Open or p.status == Paused)
pure def closeProgramme(p: FixProgramme, by: int): FixProgramme =
  { ...p, status: Closed, revision: p.revision + 1 }
pure def canOpenMonth(p: FixProgramme, by: int, month: int): bool =
  by == p.sponsor and p.kind == ContinuousMonthly and p.status == Open and month > p.activeMonth and month > 0
    and fundsFresh(p) and fundsCover(p, reservedForAward(p.feeMode, p.monthlyBudget))
pure def openMonth(p: FixProgramme, by: int, month: int): FixProgramme =
  { ...p, activeMonth: month, monthSpend: M::zero, monthsRecorded: p.monthsRecorded.append(month), revision: p.revision + 1 }
pure def alwaysFundsObserved(p: FixProgramme): bool =
  p.funds.observedAt >= 0 and p.funds.observedAt <= p.clockMs
    and M::validAmount(p.funds.free) and (p.funds.finalized implies p.funds.observedAt > 0)
```

## Story: Keep known vulnerabilities private until an independently accepted fix ships

> As a security maintainer and contributor, I want known vulnerabilities in a
> fix pool to stay private while fixes are submitted and independently
> reviewed, pay their fixed award once on acceptance (with the sponsor charged
> 15% on top for new programmes), and disclose only after the accepted fix has
> shipped.

### Known vulnerabilities register privately and accept at most one independent fix within budget

An authorized reviewer registers a known vulnerability into an empty slot while
the programme is `Open` or `Paused`, storing its private finding as a
`SecretFinding` with a positive finding digest and a fixed award valid for the
programme's fee mode (within the pool or monthly budget). Its visibility always
starts `Private`. While the programme is `Open`, a signed-in contributor
submits a candidate patch digest. A reviewer may reject a submitted candidate
(returning the slot to `SlotOpen` without committing funds) or accept it only
when the reviewer is distinct from the fix author (`by != slot.fixAuthor`), the
patch digest matches, fresh finalized vault funds cover
`openReserved + reservedForAward(p.feeMode, slot.fixedAward)`, and the award
fits within the remaining `poolBudget` (for `FixPool`) or active
`monthlyBudget` (for `ContinuousMonthly`, which requires an active month).

```quint
pure def canRegisterVulnerability(p: FixProgramme, by: int, slotId: int, findingDigest: int, award: M::Amount): bool =
  knownSlot(slotId) and p.reviewers.contains(by) and (p.status == Open or p.status == Paused)
    and slotOf(p, slotId).stage == SlotEmpty and findingDigest > 0
    and validAwardForMode(p.feeMode, award)
    and (if (p.kind == FixPool) M::compareAmounts(award, p.poolBudget) <= 0 else M::compareAmounts(award, p.monthlyBudget) <= 0)
pure def registerVulnerability(p: FixProgramme, by: int, slotId: int, finding: SecretFinding, findingDigest: int, award: M::Amount): FixProgramme =
  val nextSlot: FixSlot = { finding: finding, findingDigest: findingDigest, fixedAward: award, stage: SlotOpen,
    visibility: Private, fixAuthor: 0, submittedDigest: 0, acceptedDigest: 0, acceptedMonth: 0, settledReceipt: 0 }
  { ...putSlot(slotId, nextSlot, p), revision: p.revision + 1 }
pure def canSubmitFix(p: FixProgramme, by: int, slotId: int, patchDigest: int): bool =
  knownSlot(slotId) and by > 0 and p.status == Open and slotOf(p, slotId).stage == SlotOpen and patchDigest > 0
pure def submitFix(p: FixProgramme, by: int, slotId: int, patchDigest: int): FixProgramme =
  val slot = slotOf(p, slotId)
  val nextSlot: FixSlot = { ...slot, stage: FixSubmitted, fixAuthor: by, submittedDigest: patchDigest }
  { ...putSlot(slotId, nextSlot, p), revision: p.revision + 1 }
pure def canRejectFix(p: FixProgramme, by: int, slotId: int): bool =
  knownSlot(slotId) and p.reviewers.contains(by) and slotOf(p, slotId).stage == FixSubmitted
pure def rejectFix(p: FixProgramme, by: int, slotId: int): FixProgramme =
  val slot = slotOf(p, slotId)
  val nextSlot: FixSlot = { ...slot, stage: SlotOpen, fixAuthor: 0, submittedDigest: 0 }
  { ...putSlot(slotId, nextSlot, p), revision: p.revision + 1 }
pure def canAcceptFix(p: FixProgramme, by: int, slotId: int, patchDigest: int): bool =
  val slot = slotOf(p, slotId)
  knownSlot(slotId) and p.reviewers.contains(by) and p.status == Open and slot.stage == FixSubmitted
    and by != slot.fixAuthor and patchDigest == slot.submittedDigest and patchDigest > 0
    and fundsFresh(p) and fundsCover(p, reservedForAward(p.feeMode, slot.fixedAward))
    and (if (p.kind == FixPool)
        M::compareAmounts(M::addAmounts(p.committed, slot.fixedAward), p.poolBudget) <= 0
      else
        p.activeMonth > 0 and M::compareAmounts(M::addAmounts(p.monthSpend, slot.fixedAward), p.monthlyBudget) <= 0)
pure def acceptFix(p: FixProgramme, by: int, slotId: int, patchDigest: int): FixProgramme =
  val slot = slotOf(p, slotId)
  val nextSlot: FixSlot = { ...slot, stage: FixAccepted, acceptedDigest: patchDigest, acceptedMonth: p.activeMonth }
  val nextCommitted = M::addAmounts(p.committed, slot.fixedAward)
  val nextReserved = M::addAmounts(p.openReserved, reservedForAward(p.feeMode, slot.fixedAward))
  val nextMonthSpend = if (p.kind == ContinuousMonthly) M::addAmounts(p.monthSpend, slot.fixedAward) else p.monthSpend
  { ...putSlot(slotId, nextSlot, p), committed: nextCommitted, openReserved: nextReserved,
    monthSpend: nextMonthSpend, revision: p.revision + 1 }
```

### Shipping precedes disclosure, finalized payouts settle once, and undisclosed findings never declassify

A reviewer ships an accepted fix by matching `acceptedDigest` (allowed even if
the programme was paused or closed after acceptance). Disclosure requires the
fix to have already shipped (`FixShipped`) and matches the same digest. Only
the funding observer settles an accepted or shipped fix's vault payout once,
matching `reservedForAward(p.feeMode, slot.fixedAward)` (for `SponsorOnTop15`,
the full fixed award plus the 15% sponsor fee on top), reducing `openReserved`
and `funds.free` while keeping the slot's permanent receipt. The sole
declassification boundary `declassifyPublishedFinding` returns the finding text
only when `stage == FixShipped and visibility == Disclosed` and returns the
empty string in every other state.

```quint
pure def canShipFix(p: FixProgramme, by: int, slotId: int, shippedDigest: int): bool =
  val slot = slotOf(p, slotId)
  knownSlot(slotId) and p.reviewers.contains(by) and slot.stage == FixAccepted
    and shippedDigest == slot.acceptedDigest and shippedDigest > 0
pure def shipFix(p: FixProgramme, by: int, slotId: int, shippedDigest: int): FixProgramme =
  val slot = slotOf(p, slotId)
  { ...putSlot(slotId, { ...slot, stage: FixShipped }, p), revision: p.revision + 1 }
pure def canDiscloseFinding(p: FixProgramme, by: int, slotId: int, approvedDigest: int): bool =
  val slot = slotOf(p, slotId)
  knownSlot(slotId) and p.reviewers.contains(by) and slot.stage == FixShipped
    and slot.visibility == Private and approvedDigest == slot.acceptedDigest and approvedDigest > 0
pure def discloseFinding(p: FixProgramme, by: int, slotId: int, approvedDigest: int): FixProgramme =
  val slot = slotOf(p, slotId)
  { ...putSlot(slotId, { ...slot, visibility: Disclosed }, p), revision: p.revision + 1 }
pure def canSettleFixPayout(p: FixProgramme, by: int, slotId: int, payout: FixPayout): bool =
  val slot = slotOf(p, slotId)
  by == fundingObserver and knownSlot(slotId)
    and (slot.stage == FixAccepted or slot.stage == FixShipped) and slot.settledReceipt == 0
    and payout.finalized and payout.receipt > 0 and M::validAmount(payout.gross)
    and M::equalAmounts(payout.gross, reservedForAward(p.feeMode, slot.fixedAward))
    and M::compareAmounts(p.openReserved, payout.gross) >= 0
pure def settleFixPayout(p: FixProgramme, by: int, slotId: int, payout: FixPayout): FixProgramme =
  val slot = slotOf(p, slotId)
  val nextFunds = { ...p.funds, free: if (M::compareAmounts(p.funds.free, payout.gross) >= 0) M::subtractAmounts(p.funds.free, payout.gross) else M::zero }
  { ...putSlot(slotId, { ...slot, settledReceipt: payout.receipt }, p),
    openReserved: M::subtractAmounts(p.openReserved, payout.gross), funds: nextFunds, revision: p.revision + 1 }
pure def declassifyPublishedFinding(slot: FixSlot): str =
  if (slot.stage == FixShipped and slot.visibility == Disclosed) slot.finding else ""
pure def lawUndisclosedFindingDeclassifiesEmpty(slot: FixSlot): bool =
  (slot.stage != FixShipped or slot.visibility != Disclosed) implies declassifyPublishedFinding(slot) == ""
pure def lawFixedAwardSplitConserved(mode: FeeMode, award: M::Amount): bool =
  validAwardForMode(mode, award) implies
    M::equalAmounts(M::addAmounts(researcherForAward(mode, award), feeForAward(mode, award)), reservedForAward(mode, award))
pure def lawSponsorOnTopPaysFullAward(award: M::Amount): bool =
  (M::validAmount(award) and M::positiveAmount(award)) implies
    researcherForAward(SponsorOnTop15, award) == award
      and M::sponsoredSplit(reservedForAward(SponsorOnTop15, award), feeForAward(SponsorOnTop15, award))
```

### Privacy, budget conservation, slot integrity and permanence hold in every reachable state

```quint
pure def slotCommitted(slot: FixSlot): M::Amount =
  if (slot.stage == FixAccepted or slot.stage == FixShipped) slot.fixedAward else M::zero
pure def slotOpenReserved(mode: FeeMode, slot: FixSlot): M::Amount =
  if ((slot.stage == FixAccepted or slot.stage == FixShipped) and slot.settledReceipt == 0) reservedForAward(mode, slot.fixedAward) else M::zero
pure def slotMonthCommitted(slot: FixSlot, activeMonth: int): M::Amount =
  if ((slot.stage == FixAccepted or slot.stage == FixShipped) and slot.acceptedMonth == activeMonth and activeMonth > 0) slot.fixedAward else M::zero
pure def totalCommitted(p: FixProgramme): M::Amount = M::addAmounts(slotCommitted(p.first), slotCommitted(p.second))
pure def totalOpenReserved(p: FixProgramme): M::Amount =
  M::addAmounts(slotOpenReserved(p.feeMode, p.first), slotOpenReserved(p.feeMode, p.second))
pure def activeMonthCommitted(p: FixProgramme): M::Amount =
  M::addAmounts(slotMonthCommitted(p.first, p.activeMonth), slotMonthCommitted(p.second, p.activeMonth))
pure def slotValid(p: FixProgramme, slot: FixSlot): bool =
  (slot.stage == SlotEmpty implies slot.findingDigest == 0 and slot.fixedAward == M::zero
      and slot.visibility == Private and slot.fixAuthor == 0 and slot.submittedDigest == 0
      and slot.acceptedDigest == 0 and slot.acceptedMonth == 0 and slot.settledReceipt == 0)
    and (slot.stage != SlotEmpty implies slot.findingDigest > 0 and validAwardForMode(p.feeMode, slot.fixedAward))
    and (slot.stage == SlotOpen implies slot.fixAuthor == 0 and slot.submittedDigest == 0
      and slot.acceptedDigest == 0 and slot.acceptedMonth == 0 and slot.settledReceipt == 0)
    and (slot.stage == FixSubmitted implies slot.fixAuthor > 0 and slot.submittedDigest > 0
      and slot.acceptedDigest == 0 and slot.acceptedMonth == 0 and slot.settledReceipt == 0)
    and ((slot.stage == FixAccepted or slot.stage == FixShipped) implies slot.fixAuthor > 0
      and slot.acceptedDigest > 0 and slot.acceptedDigest == slot.submittedDigest
      and (if (p.kind == ContinuousMonthly) slot.acceptedMonth > 0 and slot.acceptedMonth <= p.activeMonth else slot.acceptedMonth == 0))
    and (slot.settledReceipt > 0 implies (slot.stage == FixAccepted or slot.stage == FixShipped))
    and slot.settledReceipt >= 0
pure def alwaysFindingPrivateUntilFixShips(p: FixProgramme): bool =
  (p.first.visibility == Disclosed implies p.first.stage == FixShipped)
    and (p.second.visibility == Disclosed implies p.second.stage == FixShipped)
    and (p.first.stage != FixShipped implies p.first.visibility == Private)
    and (p.second.stage != FixShipped implies p.second.visibility == Private)
pure def alwaysSlotsValid(p: FixProgramme): bool = slotValid(p, p.first) and slotValid(p, p.second)
pure def alwaysBudgetConserved(p: FixProgramme): bool =
  M::validAmount(p.poolBudget) and M::validAmount(p.defaultAward)
    and M::validAmount(p.monthlyBudget) and M::validAmount(p.monthlyPrice)
    and M::validAmount(p.committed) and M::validAmount(p.openReserved) and M::validAmount(p.monthSpend)
    and M::equalAmounts(p.committed, totalCommitted(p))
    and M::equalAmounts(p.openReserved, totalOpenReserved(p))
    and (p.kind == FixPool implies M::compareAmounts(p.committed, p.poolBudget) <= 0
      and p.activeMonth == 0 and p.monthsRecorded == List() and M::equalAmounts(p.monthSpend, M::zero))
    and (p.kind == ContinuousMonthly implies M::compareAmounts(p.monthSpend, p.monthlyBudget) <= 0
      and M::equalAmounts(p.monthSpend, activeMonthCommitted(p))
      and (p.activeMonth > 0 implies p.monthsRecorded.includes(p.activeMonth))
      and p.monthsRecorded.every(m => m > 0 and m <= p.activeMonth))
pure def alwaysPublishedTermsValid(p: FixProgramme): bool =
  (p.status == Draft implies p.revision == 0 and p.first.stage == SlotEmpty and p.second.stage == SlotEmpty
    and p.activeMonth == 0 and p.monthsRecorded == List())
    and (p.status != Draft implies p.project != "" and p.asset != "" and p.revision > 0
      and validAwardForMode(p.feeMode, p.defaultAward)
      and (if (p.kind == FixPool)
          M::positiveAmount(p.poolBudget)
            and (p.feeMode == SponsorOnTop15 or M::privateSplitPossible(p.poolBudget))
            and M::compareAmounts(p.defaultAward, p.poolBudget) <= 0
        else
          M::positiveAmount(p.monthlyBudget)
            and (p.feeMode == SponsorOnTop15 or M::privateSplitPossible(p.monthlyBudget))
            and M::compareAmounts(p.defaultAward, p.monthlyBudget) <= 0))
pure def slotAcceptedPreserved(beforeSlot: FixSlot, afterSlot: FixSlot): bool =
  ((beforeSlot.stage == FixAccepted or beforeSlot.stage == FixShipped) implies
      (afterSlot.stage == FixAccepted or afterSlot.stage == FixShipped)
        and (beforeSlot.stage == FixShipped implies afterSlot.stage == FixShipped)
        and afterSlot.fixAuthor == beforeSlot.fixAuthor
        and afterSlot.acceptedDigest == beforeSlot.acceptedDigest
        and afterSlot.fixedAward == beforeSlot.fixedAward
        and afterSlot.findingDigest == beforeSlot.findingDigest
        and afterSlot.acceptedMonth == beforeSlot.acceptedMonth
        and (beforeSlot.settledReceipt > 0 implies afterSlot.settledReceipt == beforeSlot.settledReceipt))
    and (beforeSlot.visibility == Disclosed implies afterSlot.visibility == Disclosed)
pure def stepNoRemovalAndImmutableTerms(before: FixProgramme, after: FixProgramme): bool =
  (before.status != Draft implies after.status != Draft and after.project == before.project
      and after.kind == before.kind and after.feeOnTop == before.feeOnTop and after.feeMode == before.feeMode
      and after.asset == before.asset
      and after.poolBudget == before.poolBudget and after.defaultAward == before.defaultAward
      and after.monthlyBudget == before.monthlyBudget and after.monthlyPrice == before.monthlyPrice)
    and after.revision >= before.revision and after.activeMonth >= before.activeMonth
    and (after.monthsRecorded == before.monthsRecorded
      or (after.activeMonth > before.activeMonth and after.monthsRecorded == before.monthsRecorded.append(after.activeMonth)))
    and after.sponsor == before.sponsor
    and after.reviewers.subseteq(before.reviewers) and before.reviewers.subseteq(after.reviewers)
pure def stepAcceptedFixesPermanent(before: FixProgramme, after: FixProgramme): bool =
  slotAcceptedPreserved(before.first, after.first) and slotAcceptedPreserved(before.second, after.second)
pure def stepDisclosureNeedsShippedFix(before: FixProgramme, after: FixProgramme): bool =
  ((before.first.visibility != Disclosed and after.first.visibility == Disclosed) implies before.first.stage == FixShipped)
    and ((before.second.visibility != Disclosed and after.second.visibility == Disclosed) implies before.second.stage == FixShipped)
pure def sometimesFixPoolPaidAndDisclosed(p: FixProgramme): bool =
  p.kind == FixPool and p.feeMode == SponsorOnTop15 and p.first.stage == FixShipped
    and p.first.visibility == Disclosed and p.first.settledReceipt > 0
pure def sometimesContinuousSecondMonth(p: FixProgramme): bool =
  p.kind == ContinuousMonthly and p.feeMode == SponsorOnTop15 and p.monthsRecorded.length() >= 2
    and p.first.stage == FixAccepted
pure def sometimesHistorical75_25Retained(p: FixProgramme): bool =
  p.feeMode == DeductFromGross75_25 and p.first.stage == FixShipped
    and p.first.visibility == Disclosed and p.first.settledReceipt > 0
pure def sometimesClosedKeepsShippedAndDisclosed(p: FixProgramme): bool =
  p.status == Closed and p.first.stage == FixShipped and p.first.visibility == Disclosed
```

### Simulation samples and witness journeys cover fix pools, continuous months, privacy and rejections

Sponsor is `10`, independent reviewers are `20` and `21`, contributor is `30`,
funding observer is `-1`, and earlier-programme recorder is `-2`.

```quint
pure val byValues = Set(-2, -1, 10, 20, 21, 30)
pure val projectValues = Set("slop-vault")
pure val assetValues = Set("usdc")
pure val kindValues = Set(FixPool, ContinuousMonthly)
pure val feeModeValues = Set(DeductFromGross75_25, SponsorOnTop15)
pure val modeValues = Set(DeductFromGross75_25, SponsorOnTop15)
pure val poolBudgetValues = Set(M::zero, List(100), List(200), List(202))
pure val defaultAwardValues = Set(List(100), List(101))
pure val monthlyBudgetValues = Set(M::zero, List(100), List(200))
pure val monthlyPriceValues = Set(M::zero, List(300))
pure val awardValues = Set(List(100), List(101))
pure val slotIdValues = Set(1, 2)
pure val findingValues = Set("private-reentrancy-poc")
pure val findingDigestValues = Set(1, 2)
pure val patchDigestValues = Set(11, 12)
pure val shippedDigestValues = Set(11, 12)
pure val approvedDigestValues = Set(11, 12)
pure val monthValues = Set(202612, 202701)
pure val nowMsValues = Set(5, 1800010)
pure val snapshotValues = Set({ finalized: true, observedAt: 3, asset: "usdc", free: List(500) },
  { finalized: false, observedAt: 3, asset: "usdc", free: List(500) },
  { finalized: true, observedAt: 4, asset: "usdc", free: List(40) })
pure val payoutValues = Set({ receipt: 1, gross: List(100), finalized: true },
  { receipt: 1, gross: List(115), finalized: true },
  { receipt: 1, gross: List(117), finalized: true },
  { receipt: 1, gross: List(117), finalized: false })
pure val slotValues = Set(emptySlot,
  { ...emptySlot, finding: "secret", findingDigest: 1, fixedAward: List(101), stage: SlotOpen, visibility: Private },
  { ...emptySlot, finding: "secret", findingDigest: 1, fixedAward: List(101), stage: FixAccepted, visibility: Private, fixAuthor: 30, submittedDigest: 11, acceptedDigest: 11 },
  { ...emptySlot, finding: "secret", findingDigest: 1, fixedAward: List(101), stage: FixShipped, visibility: Private, fixAuthor: 30, submittedDigest: 11, acceptedDigest: 11 },
  { ...emptySlot, finding: "secret", findingDigest: 1, fixedAward: List(101), stage: FixShipped, visibility: Disclosed, fixAuthor: 30, submittedDigest: 11, acceptedDigest: 11 })
pure val freshSnapshot: FundingSnapshot = { finalized: true, observedAt: 3, asset: "usdc", free: List(500) }
pure val paidOnTopReceipt: FixPayout = { receipt: 1, gross: List(117), finalized: true }
pure val paidLegacyReceipt: FixPayout = { receipt: 1, gross: List(100), finalized: true }
pure val eval_witness_sometimesFixPoolPaidAndDisclosed = (
  ("configure", 10, "slop-vault", FixPool, SponsorOnTop15, "usdc", List(202), List(101), M::zero, M::zero),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("registerVulnerability", 20, 1, "private-reentrancy-poc", 1, List(101)),
  ("submitFix", 30, 1, 11),
  ("acceptFix", 20, 1, 11),
  ("settleFixPayout", -1, 1, paidOnTopReceipt),
  ("shipFix", 20, 1, 11),
  ("discloseFinding", 20, 1, 11))
pure val eval_witness_sometimesContinuousSecondMonth = (
  ("configure", 10, "slop-vault", ContinuousMonthly, SponsorOnTop15, "usdc", M::zero, List(100), List(200), List(300)),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("openMonth", 10, 202612),
  ("registerVulnerability", 20, 1, "private-reentrancy-poc", 1, List(100)),
  ("submitFix", 30, 1, 11),
  ("acceptFix", 20, 1, 11),
  ("openMonth", 10, 202701))
pure val eval_witness_sometimesHistorical75_25Retained = (
  ("recordEarlierProgramme", -2),
  ("configure", 10, "slop-vault", FixPool, DeductFromGross75_25, "usdc", List(200), List(100), M::zero, M::zero),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("registerVulnerability", 20, 1, "private-reentrancy-poc", 1, List(100)),
  ("submitFix", 30, 1, 11),
  ("acceptFix", 20, 1, 11),
  ("settleFixPayout", -1, 1, paidLegacyReceipt),
  ("shipFix", 20, 1, 11),
  ("discloseFinding", 20, 1, 11))
pure val eval_witness_sometimesClosedKeepsShippedAndDisclosed = (
  ("configure", 10, "slop-vault", FixPool, SponsorOnTop15, "usdc", List(202), List(101), M::zero, M::zero),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("registerVulnerability", 20, 1, "private-reentrancy-poc", 1, List(101)),
  ("submitFix", 30, 1, 11),
  ("acceptFix", 20, 1, 11),
  ("closeProgramme", 10),
  ("shipFix", 20, 1, 11),
  ("discloseFinding", 20, 1, 11))
pure val eval_witness_canRejectFix = (
  ("configure", 10, "slop-vault", FixPool, SponsorOnTop15, "usdc", List(202), List(101), M::zero, M::zero),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("registerVulnerability", 20, 1, "private-reentrancy-poc", 1, List(101)),
  ("submitFix", 30, 1, 11),
  ("rejectFix", 20, 1))
pure val eval_witness_canPauseProgramme = (
  ("configure", 10, "slop-vault", FixPool, SponsorOnTop15, "usdc", List(202), List(101), M::zero, M::zero),
  ("observeFunding", -1, freshSnapshot),
  ("openProgramme", 10),
  ("pauseProgramme", 10))
```
