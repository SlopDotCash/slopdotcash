# Project bounty exclusivity and funding

PRD sections 8 and 10 require the first verified qualifying report for each
underlying finding, one award obligation per finding and verified funds before
a vault reservation. CLAUDE.md requires that full-award cases never reserve
or pay through a 75/25 vault. This machine holds every private
[case](./cases.md) of one project (two representative cases here, `first`
and `second`), the
project's root-cause holds (`security_award_reservations`,
`security_direct_awards` and pending related-party proposals in Slop
development `backend/security/handler.ts`), the latest finalized bounty-vault
snapshot and the qualified direct route observation. It is the only producer
of `C::ProjectClearance`.

## Story: Award each underlying finding once, to its first qualifying report

### Cases of one project share holds, funds and the route observation

Each case is received once with the terms its program issued at receipt:
by Slop's own receipt, by a current technical approver's attestation or
verification of a claimed link, or by the GitHub receipt service settling a
claim ([cases](./cases.md)). A reporter's claim and a rejected link are
cases of the project too. A new verified authority snapshot applies to every
case of the project at once.

```quint
import money as M from "../settlement/money"
import terms as T from "./terms"
import cases as C from "./cases"
type HoldKind = ProposalHold | VaultHold | DirectHold | FullAwardHold
type Hold = { caseId: int, rootCause: int, kind: HoldKind, fundsObservedAt: int, settledReceipt: int }
type FundsSnapshot = { finalized: bool, observedAt: int, asset: str, free: M::Amount }
type RouteObservation = { asset: str, qualified: bool, observedAt: int }
type Bounty = { first: C::PrivateCase, second: C::PrivateCase, holds: List[Hold], funds: FundsSnapshot, reserved: M::Amount,
  route: RouteObservation, clockMs: int }
pure val caseIds: List[int] = List(1, 2)
pure val noFunds: FundsSnapshot = { finalized: false, observedAt: 0, asset: "", free: M::zero }
pure val initial: Bounty = { first: C::initial, second: C::initial, holds: List(), funds: noFunds, reserved: M::zero,
  route: { asset: "", qualified: false, observedAt: 0 }, clockMs: 3 }
pure def caseOf(b: Bounty, id: int): C::PrivateCase = if (id == 1) b.first else b.second
pure def putCase(id: int, c: C::PrivateCase, b: Bounty): Bounty = if (id == 1) { ...b, first: c } else { ...b, second: c }
pure def known(id: int): bool = caseIds.includes(id)
pure def canReceive(b: Bounty, id: int, source: C::ReceiptSource, terms: T::ReceiptTerms, reportVersion: int): bool =
  known(id) and C::canReceive(caseOf(b, id), source, terms, C::NewReceipt, M::zero, reportVersion)
pure def receive(b: Bounty, id: int, source: C::ReceiptSource, terms: T::ReceiptTerms, reportVersion: int): Bounty =
  putCase(id, C::receive(caseOf(b, id), source, terms, C::NewReceipt, M::zero, reportVersion), b)
pure def canClaim(b: Bounty, id: int, by: int): bool = known(id) and C::canClaim(caseOf(b, id), by)
pure def claim(b: Bounty, id: int, by: int): Bounty = putCase(id, C::claim(caseOf(b, id), by), b)
pure def canVerifyLink(b: Bounty, id: int, by: int, checkedEpoch: int, terms: T::ReceiptTerms): bool =
  known(id) and C::canVerifyLink(caseOf(b, id), by, checkedEpoch, terms)
pure def verifyLink(b: Bounty, id: int, by: int, checkedEpoch: int, terms: T::ReceiptTerms): Bounty =
  putCase(id, C::verifyLink(caseOf(b, id), by, checkedEpoch, terms), b)
pure def canRejectLink(b: Bounty, id: int, by: int, checkedEpoch: int): bool = known(id) and C::canRejectLink(caseOf(b, id), by, checkedEpoch)
pure def rejectLink(b: Bounty, id: int, by: int, checkedEpoch: int): Bounty = putCase(id, C::rejectLink(caseOf(b, id), by, checkedEpoch), b)
pure def canRecordAttested(b: Bounty, id: int, by: int, checkedEpoch: int, terms: T::ReceiptTerms, confirmed: bool): bool =
  known(id) and C::canRecordAttested(caseOf(b, id), by, checkedEpoch, terms, confirmed)
pure def recordAttested(b: Bounty, id: int, by: int, checkedEpoch: int, terms: T::ReceiptTerms, confirmed: bool): Bounty =
  putCase(id, C::recordAttested(caseOf(b, id), by, checkedEpoch, terms, confirmed), b)
pure def canSettleClaim(b: Bounty, id: int, by: int, listed: bool, terms: T::ReceiptTerms): bool =
  known(id) and C::canSettleClaim(caseOf(b, id), by, listed, terms)
pure def settleClaim(b: Bounty, id: int, by: int, listed: bool, terms: T::ReceiptTerms): Bounty =
  putCase(id, C::settleClaim(caseOf(b, id), by, listed, terms), b)
pure def sometimesAttestedCase(b: Bounty): bool = caseIds.some(id => caseOf(b, id).source == C::MaintainerAttested)
pure def sometimesClaimSettledByGithub(b: Bounty): bool = caseIds.some(id => caseOf(b, id).source == C::GithubVerified
  and caseOf(b, id).revision == 2)
pure def canObserveAuthority(b: Bounty, snapshot: C::Authority): bool =
  caseIds.every(id => C::canObserveAuthority(caseOf(b, id), snapshot))
pure def observeAuthority(b: Bounty, snapshot: C::Authority): Bounty =
  { ...b, first: C::observeAuthority(b.first, snapshot), second: C::observeAuthority(b.second, snapshot) }
pure def canAdvanceClock(b: Bounty, nowMs: int): bool = nowMs > b.clockMs
pure def advanceClock(b: Bounty, nowMs: int): Bounty = { ...b, clockMs: nowMs }
pure def canObserveFunds(b: Bounty, funds: FundsSnapshot): bool = funds.observedAt > b.funds.observedAt
  and funds.observedAt <= b.clockMs and M::validAmount(funds.free)
pure def observeFunds(b: Bounty, funds: FundsSnapshot): Bounty = { ...b, funds: funds }
pure def alwaysFundsObserved(b: Bounty): bool = b.funds.observedAt >= 0 and b.funds.observedAt <= b.clockMs
  and (b.funds.finalized implies b.funds.observedAt > 0)
pure def canObserveRoute(b: Bounty, route: RouteObservation): bool = route.observedAt > b.route.observedAt and route.observedAt <= b.clockMs
pure def observeRoute(b: Bounty, route: RouteObservation): Bounty = { ...b, route: route }
```

### The earliest human-confirmed eligible report of a root cause qualifies first

Order is receipt time, then case identity. A confirmed finding still counts
while an appeal of its award is open. A later report cannot displace it,
even if the earlier case has no award yet.

```quint
pure def confirmedEligible(c: C::PrivateCase): bool = c.submission == C::Verified
  and (c.receipt == C::Confirmed or (c.appeal == C::AppealOpen and c.appealFrom == C::Confirmed))
  and T::eligibleFinding(c.terms, c.inScope, c.severity, c.loss)
pure def receivedBefore(b: Bounty, other: int, id: int): bool =
  val o = caseOf(b, other)
  val c = caseOf(b, id)
  o.terms.receivedAt < c.terms.receivedAt or (o.terms.receivedAt == c.terms.receivedAt and other < id)
pure def firstQualifying(b: Bounty, id: int): bool = caseIds.every(other => other == id
  or not(confirmedEligible(caseOf(b, other)) and caseOf(b, other).rootCause == caseOf(b, id).rootCause and receivedBefore(b, other, id)))
pure def hasHold(b: Bounty, id: int): bool = b.holds.some(h => h.caseId == id)
pure def rootCauseFree(b: Bounty, id: int): bool = b.holds.every(h => h.caseId == id or h.rootCause != caseOf(b, id).rootCause)
```

### A vault reservation needs a fresh finalized snapshot that still covers the award

A compatible reviewed bounty vault in the case's asset makes the award
vault-backed: it reserves only when the finalized free balance observed
within 30 minutes, minus open reservations, covers the amount the vault must
hold; otherwise it stays pending and the owner repeats the action once funded.
A standard 75/25 award holds its gross amount. A fee-on-top award holds the
accepted award plus `securityFeeOnTopAmount` of it (`sponsoredReservedAmount`),
and requires a sponsored bounty vault rather than a direct route; when free
funds cover the award alone without the fee on top, it stays pending until
funded for award plus fee. Without a compatible vault, a qualified direct
route admits a direct standard award. A full award needs neither and binds
no vault.

```quint
pure def vaultReserveFor(c: C::PrivateCase, amount: M::Amount): M::Amount =
  if (c.terms.split == T::FeeOnTop) M::sponsoredReservedAmount(amount) else amount
pure def fundsFresh(b: Bounty, asset: str): bool = b.funds.finalized and b.funds.asset == asset and asset != ""
  and b.clockMs >= b.funds.observedAt and b.clockMs - b.funds.observedAt <= 1800000
pure def fundsCover(b: Bounty, amount: M::Amount): bool =
  M::compareAmounts(b.reserved, b.funds.free) <= 0 and M::compareAmounts(M::subtractAmounts(b.funds.free, b.reserved), amount) >= 0
pure def railFor(b: Bounty, id: int, amount: M::Amount): C::Rail =
  val c = caseOf(b, id)
  val needed = vaultReserveFor(c, amount)
  if (c.terms.split == T::FullAward) C::NoRail
  else if (b.funds.asset == c.terms.asset and c.terms.asset != "") (if (fundsFresh(b, c.terms.asset) and fundsCover(b, needed)) C::VaultRail else C::NoRail)
  else if (c.terms.split == T::StandardSplit and b.route.qualified and b.route.asset == c.terms.asset) C::DirectRail
  else C::NoRail
pure def clearanceFor(b: Bounty, id: int, amount: M::Amount): C::ProjectClearance =
  { caseRevision: caseOf(b, id).revision, firstQualifying: firstQualifying(b, id), rootCauseFree: rootCauseFree(b, id), rail: railFor(b, id, amount) }
pure def holdFor(b: Bounty, id: int, after: C::PrivateCase): Hold =
  { caseId: id, rootCause: after.rootCause, settledReceipt: 0, fundsObservedAt: if (after.commitment == C::VaultReservation) b.funds.observedAt else 0,
    kind: if (after.commitment == C::VaultReservation) VaultHold else if (after.commitment == C::DirectAward) DirectHold
      else if (after.commitment == C::FullAwardHeld) FullAwardHold else ProposalHold }
pure def withHold(id: int, after: C::PrivateCase, amount: M::Amount, b: Bounty): Bounty =
  { ...putCase(id, after, b), holds: b.holds.select(h => h.caseId != id).append(holdFor(b, id, after)),
    reserved: if (after.commitment == C::VaultReservation) M::addAmounts(b.reserved, vaultReserveFor(after, amount)) else b.reserved }
pure def sometimesOnTopAwaitsRail(b: Bounty): bool = caseIds.some(id => caseOf(b, id).terms.split == T::FeeOnTop
  and confirmedEligible(caseOf(b, id)) and caseOf(b, id).award == C::Pending and fundsFresh(b, caseOf(b, id).terms.asset)
  and fundsCover(b, caseOf(b, id).terms.offeredGross) and railFor(b, id, caseOf(b, id).terms.offeredGross) == C::NoRail)
pure def sometimesOnTopVaultHold(b: Bounty): bool = b.holds.some(h => h.kind == VaultHold and caseOf(b, h.caseId).terms.split == T::FeeOnTop)
```

### A finalized vault payout settles its hold and keeps the record

Only finalized payment evidence of the case's reserved vault gross amount
(`vaultReserveFor` of the chosen award: gross for 75/25, award plus fee on top
for fee-on-top) settles a vault hold, once. The paid amount leaves the reserved
total and the latest funds snapshot, which counted it; the hold stays, so the
root cause keeps its one award.

```quint
type VaultPayout = { receipt: int, gross: M::Amount, finalized: bool }
pure def openVaultHold(b: Bounty, id: int): bool = b.holds.some(h => h.caseId == id and h.kind == VaultHold and h.settledReceipt == 0)
pure def canSettleVaultHold(b: Bounty, id: int, receipt: VaultPayout): bool = known(id) and openVaultHold(b, id)
  and receipt.finalized and receipt.receipt > 0 and M::equalAmounts(receipt.gross, vaultReserveFor(caseOf(b, id), caseOf(b, id).grossChosen))
  and M::compareAmounts(b.reserved, receipt.gross) >= 0
pure def settleVaultHold(b: Bounty, id: int, receipt: VaultPayout): Bounty =
  { ...b, holds: b.holds.listMap(h => if (h.caseId == id and h.kind == VaultHold) { ...h, settledReceipt: receipt.receipt } else h),
    reserved: M::subtractAmounts(b.reserved, receipt.gross),
    funds: { ...b.funds, free: if (M::compareAmounts(b.funds.free, receipt.gross) >= 0) M::subtractAmounts(b.funds.free, receipt.gross) else M::zero } }
pure def openVaultGross(b: Bounty): M::Amount = b.holds.foldl(M::zero, (total, h) =>
  if (h.kind == VaultHold and h.settledReceipt == 0) M::addAmounts(total, vaultReserveFor(caseOf(b, h.caseId), caseOf(b, h.caseId).grossChosen)) else total)
pure def alwaysReservedIsOpenVaultHolds(b: Bounty): bool = M::equalAmounts(b.reserved, openVaultGross(b))
  and M::validAmount(b.reserved)
  and b.holds.every(h => (h.settledReceipt == 0 or h.kind == VaultHold)
    and (h.kind == VaultHold implies M::validAmount(vaultReserveFor(caseOf(b, h.caseId), caseOf(b, h.caseId).grossChosen))
      and M::positiveAmount(vaultReserveFor(caseOf(b, h.caseId), caseOf(b, h.caseId).grossChosen))))
pure def stepVaultHoldsKept(before: Bounty, after: Bounty): bool = before.holds.every(h => h.kind != VaultHold
  or after.holds.some(g => g.caseId == h.caseId and g.kind == VaultHold and g.rootCause == h.rootCause and (h.settledReceipt == 0 or g == h)))
pure def sometimesVaultHoldSettled(b: Bounty): bool = b.holds.some(h => h.settledReceipt > 0)
```

### Awards, related-party reviews and appeals go through the case with project clearance

A confirmed finding under paid terms is refused while another case of the
project holds its root cause: a vault reservation, a direct award, a held full
award or a pending related-party proposal (409 `root_cause_reserved`,
`assertRootCauseFree` in `backend/security/handler.ts`); the later report is
recorded as a duplicate instead. A finding under unpaid terms, and every
other outcome, is not checked.

```quint
pure def rootCauseFreeFor(b: Bounty, id: int, rootCause: int): bool = b.holds.every(h => h.caseId == id or h.rootCause != rootCause)
pure def canDecide(b: Bounty, id: int, by: int, checkedEpoch: int, version: int, decision: C::Decision): bool =
  known(id) and C::canDecide(caseOf(b, id), by, checkedEpoch, version, decision)
  and ((decision.finding == C::Confirmed and caseOf(b, id).terms.paidTerms) implies rootCauseFreeFor(b, id, decision.rootCause))
pure def decide(b: Bounty, id: int, by: int, checkedEpoch: int, version: int, decision: C::Decision): Bounty =
  putCase(id, C::decide(caseOf(b, id), by, checkedEpoch, version, decision), b)
pure def canDecideAward(b: Bounty, id: int, by: int, checkedEpoch: int, amount: M::Amount): bool = known(id) and not(hasHold(b, id))
  and C::canDecideAward(caseOf(b, id), by, checkedEpoch, amount, clearanceFor(b, id, amount))
pure def decideAward(b: Bounty, id: int, by: int, checkedEpoch: int, amount: M::Amount): Bounty =
  withHold(id, C::decideAward(caseOf(b, id), by, checkedEpoch, amount, clearanceFor(b, id, amount)), amount, b)
pure def canDeclineAward(b: Bounty, id: int, by: int, checkedEpoch: int): bool = known(id) and C::canDeclineAward(caseOf(b, id), by, checkedEpoch)
pure def declineAward(b: Bounty, id: int, by: int, checkedEpoch: int): Bounty =
  putCase(id, C::declineAward(caseOf(b, id), by, checkedEpoch), b)
pure def canReviewRelated(b: Bounty, id: int, by: int, checkedEpoch: int, approve: bool): bool = known(id)
  and C::canReviewRelated(caseOf(b, id), by, checkedEpoch, approve, clearanceFor(b, id, caseOf(b, id).grossChosen))
pure def reviewRelated(b: Bounty, id: int, by: int, checkedEpoch: int, approve: bool): Bounty =
  val gross = caseOf(b, id).grossChosen
  val after = C::reviewRelated(caseOf(b, id), by, checkedEpoch, approve, clearanceFor(b, id, gross))
  if (approve) withHold(id, after, gross, b) else { ...putCase(id, after, b), holds: b.holds.select(h => h.caseId != id) }
pure def canAppeal(b: Bounty, id: int, by: int): bool = known(id) and C::canAppeal(caseOf(b, id), by)
pure def appeal(b: Bounty, id: int, by: int): Bounty = putCase(id, C::appeal(caseOf(b, id), by), b)
pure def canDecideAppeal(b: Bounty, id: int, by: int, checkedEpoch: int, uphold: bool): bool = known(id)
  and C::canDecideAppeal(caseOf(b, id), by, checkedEpoch, uphold)
pure def decideAppeal(b: Bounty, id: int, by: int, checkedEpoch: int, uphold: bool): Bounty =
  putCase(id, C::decideAppeal(caseOf(b, id), by, checkedEpoch, uphold), b)
```

### One root cause holds at most one proposal or award obligation

Every hold belongs to a known case and records that case's root cause. A
case holds exactly when it has a committed award or a pending related-party
proposal. A vault hold records the snapshot that funded it. Restriction or a
ban blocks new holds and leaves existing ones unchanged; settling a vault
hold's payout is not a new hold.

```quint
pure def holdMatches(b: Bounty, h: Hold): bool = known(h.caseId) and h.rootCause > 0 and h.rootCause == caseOf(b, h.caseId).rootCause
  and (if (h.kind == ProposalHold) caseOf(b, h.caseId).relatedReview == C::ReviewPending
    else if (h.kind == VaultHold) caseOf(b, h.caseId).commitment == C::VaultReservation and h.fundsObservedAt > 0
    else if (h.kind == DirectHold) caseOf(b, h.caseId).commitment == C::DirectAward
    else caseOf(b, h.caseId).commitment == C::FullAwardHeld)
pure def alwaysHoldsMatchCases(b: Bounty): bool = b.holds.every(h => holdMatches(b, h))
  and caseIds.every(id => hasHold(b, id) == (C::committed(caseOf(b, id)) or caseOf(b, id).relatedReview == C::ReviewPending))
pure def alwaysCasesKeepAwardRules(b: Bounty): bool = caseIds.every(id => C::alwaysProposalCommitsNothing(caseOf(b, id))
  and C::alwaysCommitmentMatchesAward(caseOf(b, id)) and C::alwaysFullAwardHeld(caseOf(b, id)) and C::alwaysStandardAwardRail(caseOf(b, id))
  and C::alwaysUnpaidHasNoAward(caseOf(b, id)) and C::alwaysVerifiedReceiptValid(caseOf(b, id))
  and C::alwaysUnreceivedBlank(caseOf(b, id)) and C::alwaysConfirmedHasRootCause(caseOf(b, id)) and C::alwaysAppealState(caseOf(b, id)) and C::alwaysAppealSource(caseOf(b, id)) and C::alwaysCommittedFindingStands(caseOf(b, id)))
pure def alwaysOneHoldPerRootCause(b: Bounty): bool =
  b.holds.every(h => b.holds.every(g => (g.rootCause == h.rootCause or g.caseId == h.caseId) implies g == h)
    and b.holds.select(g => g.caseId == h.caseId).length() == 1)
pure def alwaysFullAwardBindsNoVault(b: Bounty): bool = b.holds.every(h =>
  (h.kind == VaultHold implies caseOf(b, h.caseId).terms.split != T::FullAward)
  and (h.kind == DirectHold implies caseOf(b, h.caseId).terms.split == T::StandardSplit))
pure def stepHoldsNeedClearance(before: Bounty, after: Bounty): bool = after.holds.every(h => before.holds.includes(h)
  or before.holds.includes({ ...h, settledReceipt: 0 }) or (not(caseOf(before, h.caseId).authority.programRestricted) and rootCauseFree(before, h.caseId) and firstQualifying(before, h.caseId)))
pure def sometimesSecondReportBlocked(b: Bounty): bool = C::committed(caseOf(b, 1)) and caseOf(b, 2).receipt == C::Confirmed
  and caseOf(b, 2).rootCause == caseOf(b, 1).rootCause and caseOf(b, 2).award == C::Pending
pure def sometimesHeldRootCauseDuplicate(b: Bounty): bool = hasHold(b, 1) and caseOf(b, 2).receipt == C::Duplicate
  and caseOf(b, 2).rootCause == caseOf(b, 1).rootCause
pure def sometimesVaultHold(b: Bounty): bool = b.holds.some(h => h.kind == VaultHold)
pure def sometimesDirectHold(b: Bounty): bool = b.holds.some(h => h.kind == DirectHold)
pure def sometimesProposalHold(b: Bounty): bool = b.holds.some(h => h.kind == ProposalHold)
pure def sometimesFullAwardHold(b: Bounty): bool = b.holds.some(h => h.kind == FullAwardHold)
```

### Simulation samples cover both orders of receipt, stale funds and both routes

Actor 1 reports, 2 is a technical approver in `C::staff`, 4 a moderator and
-1 the GitHub receipt service.

```quint
pure val idValues = Set(1, 2)
pure val receiptTerms: T::ReceiptTerms = { ...T::standardTerms, receivedAt: 5 }
pure val termsValues = Set(T::standardTerms, receiptTerms, T::fullTerms, T::historicalTerms, T::onTopTerms)
pure val sourceValues = Set(C::SlopReceived)
pure val reportVersionValues = Set(1)
pure val versionValues = Set(1)
pure val snapshotValues = Set(C::staff)
pure val amountValues = Set(List(100), List(101), List(4))
pure val nowMsValues = Set(2, 1800003)
pure val fundsValues = Set({ finalized: true, observedAt: 2, asset: "usdc", free: List(500) },
  { finalized: true, observedAt: 2, asset: "usdc", free: List(105) },
  { finalized: false, observedAt: 2, asset: "usdc", free: List(500) }, { finalized: true, observedAt: 3, asset: "usdc", free: List(50) })
pure val routeValues = Set({ asset: "usdc", qualified: true, observedAt: 2 }, { asset: "usdc", qualified: false, observedAt: 3 })
pure val byValues = Set(-1, 1, 2, 4)
pure val listedValues = Set(true, false)
pure val confirmedValues = Set(true)
pure val checkedEpochValues = Set(1)
pure val receiptValues = Set({ receipt: 1, gross: List(100), finalized: true }, { receipt: 1, gross: List(100), finalized: false },
  { receipt: 2, gross: List(4), finalized: true }, { receipt: 3, gross: List(115), finalized: true })
pure val weight_decide = 6
pure val weight_decideAward = 8
pure val weight_receive = 5
```
