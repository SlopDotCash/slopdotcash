# Private bounty program terms

PRD section 8 ("Offers and report intake", "Protected program terms") and the
repository instructions keep one optional bounty program per registered
project, published through immutable D1 project revisions. A program is never
removed. Pausing or closing it keeps every received case's receipt terms and
every funded obligation. The program issues the only paid
[receipt terms](./terms.md) a new report can freeze.

Slop's own program follows the operator decision of 20 November 2026
(`SECURITY.md`, PRD section 8, "Slop payout code"), which replaces the offer
of 28 October 2026: the Slop Cash decision market of 24 November 2026 passed
and the program opened on 26 November 2026. It pays $5,000 in full to the
first qualifying reporter of each accepted critical finding, at most two
awards, and closes on 1 December 2027 or after its second award, as its
published revision states; the Slop Cash S.P. pays each approved award
directly, through no Slop vault or payment rail. Reports filed before it
opened carry no paid award.
These terms are operator policy that the administrators' split approval puts
into effect; the model does not express the market, the amount or the award
count.

## Story: Publish, pause and close an offer without changing received reports

### A program revision needs current owner authority and exact split rules

Current GitHub authority for the stored project comes from the project
authority service (`backend/projects/`, checked through Slopbot) as a
`VerifiedOwner` record for this project and its current revision. The
project identity is bound once from the D1 registry row. Only the
platform project `slopdotcash` may publish the full-award split, and only
with an audited administrator split approval recorded for that exact program
revision. A standard split divides exactly by four. An offer's gross stays
within its network's asset range, and a fee-on-top offer keeps its award
plus the fee on top within that range, so its vault can reserve both. The owner's exclusion
lines are part of the revision ([terms](./terms.md)), so a change applies
only to later reports. A full award is an
after-approval pledge: it binds no 75/25 bounty vault. Under the owner
decision of 4 December 2026 (#4040), a program created after the change that
introduced it (#4058) charges its sponsor the security fee on top of each
award. The program records whether it charges the fee on top when it is
created, and no transition changes that record afterwards. A new program
charges the fee on top: it publishes the fee on top or, on the platform
project, the administrators' full-award exception, which charges no fee, and
never the standard split. A program the registry stored before the change,
published or still a draft, keeps the 75/25 split it was stored with, or the
full award approved for it, and never publishes the fee on top; its received
reports and committed awards keep the terms they were made under. Only the
registry's history (sender -2) records such a program, once, while it is
unpublished and still at its creation record. Every write path keeps the
record: owner creation and stored-application publication refuse a new
program that does not charge the fee on top, an owner or administrator
manifest revision that changes it is refused, and the history reader refuses
a stored revision that breaks it. So a first stored offer other than the fee
on top can only come from before the change.

```quint
import money as M from "../settlement/money"
import terms as T from "./terms"
type ProgramStatus = Unpublished | PendingApproval | Open | Paused | Closed
type FundingState = Pledged | VerifiedAvailable
type VerifiedOwner = { actor: int, project: str, projectRevision: int }
type Offer = { status: ProgramStatus, policy: T::FundingPolicy, eligibility: T::Eligibility, gross: M::Amount,
  split: T::AwardSplit, asset: str, excludedFindings: List[int] }
type Program = { project: str, projectRevision: int, offer: Offer, revision: int, publishedAt: int,
  revisions: List[int], splitApprovals: List[int], funding: FundingState, fundingObservedAt: int, fundingAsset: str,
  administrators: Set[int], feeOnTop: bool }
pure val platformProject = "slopdotcash"
pure val noOffer: Offer = { status: Unpublished, policy: T::AfterApproval, eligibility: T::InScopeSecurity, gross: M::zero,
  split: T::FeeOnTop, asset: "", excludedFindings: List() }
pure val initial: Program = { project: "", projectRevision: 1, offer: noOffer, revision: 0, publishedAt: 0,
  revisions: List(), splitApprovals: List(), funding: Pledged, fundingObservedAt: 0, fundingAsset: "",
  administrators: Set(18633264), feeOnTop: true }
pure def canBindProject(p: Program, project: str): bool = p.project == "" and project != ""
pure def bindProject(p: Program, project: str): Program = { ...p, project: project }
pure def ownerMatches(p: Program, owner: VerifiedOwner, by: int): bool =
  owner.actor == by and by > 0 and owner.project == p.project and owner.projectRevision == p.projectRevision
pure def offerShapeValid(p: Program, offer: Offer, revision: int): bool = offer.status != Unpublished and offer.asset != ""
  and T::exclusionLinesValid(offer.excludedFindings)
  and M::validAmount(offer.gross) and M::positiveAmount(offer.gross)
  and (if (offer.split == T::StandardSplit) M::privateSplitPossible(offer.gross)
    else if (offer.split == T::FeeOnTop) true
    else p.project == platformProject and offer.policy == T::AfterApproval and p.splitApprovals.includes(revision))
pure def amountWithinRange(split: T::AwardSplit, gross: M::Amount, maximum: M::Amount): bool =
  M::compareAmounts(if (split == T::FeeOnTop) M::sponsoredReservedAmount(gross) else gross, maximum) <= 0
pure def feeModeKept(p: Program, offer: Offer): bool = if (p.feeOnTop) offer.split != T::StandardSplit else offer.split != T::FeeOnTop
pure val earlierRecord = -2
pure def canRecordEarlierProgram(p: Program, by: int): bool = by == earlierRecord and p.project != "" and p.revision == 0
  and p.feeOnTop and p.offer == noOffer
pure def recordEarlierProgram(p: Program, by: int): Program = { ...p, feeOnTop: false }
pure def fundedEnough(p: Program, offer: Offer): bool =
  offer.status != Open or offer.policy == T::AfterApproval or (p.funding == VerifiedAvailable and p.fundingAsset == offer.asset)
pure def canPublish(p: Program, by: int, owner: VerifiedOwner, offer: Offer, nowMs: int): bool =
  ownerMatches(p, owner, by) and nowMs > 0 and nowMs >= p.publishedAt
    and offerShapeValid(p, offer, p.revision + 1) and feeModeKept(p, offer) and fundedEnough(p, offer)
    and ((offer.status == Open and offer.policy == T::Prefunded) implies (nowMs >= p.fundingObservedAt and nowMs - p.fundingObservedAt <= 1800000))
pure def publish(p: Program, by: int, owner: VerifiedOwner, offer: Offer, nowMs: int): Program =
  { ...p, offer: offer, revision: p.revision + 1, publishedAt: nowMs, revisions: p.revisions.append(p.revision + 1) }
```

### Administrators approve a split exception for one exact future revision

The administrator list is operator configuration (`ADMIN_GITHUB_IDS`,
`deps.adminGithubIds` in `backend/projects/handler.ts`), held in the program
state as a configuration snapshot that no transition changes, as the
enforcement and case machines hold theirs; an owner route refuses any split
change by an account outside it. The approval is an audited record bound to
the platform project and to the next program revision; it grants nothing to
any other project or revision.

```quint
pure def canApproveFullSplit(p: Program, by: int): bool = p.administrators.contains(by) and p.project == platformProject
  and not(p.splitApprovals.includes(p.revision + 1))
pure def approveFullSplit(p: Program, by: int): Program = { ...p, splitApprovals: p.splitApprovals.append(p.revision + 1) }
```

### Funding state comes only from a fresh finalized bounty-vault snapshot

The server sets funding evidence; an owner cannot supply it. A finalized
snapshot of the reviewed bounty vault no older than 30 minutes with a
positive free balance in the asset of the terms being published shows
verified funds for that asset. A missing, stale or empty observation shows a
pledge. A pledge is never treated as money. Development reads the funds of
the next terms' vault when the owner publishes (`securityProgramFunds(next.id,
after)` in `backend/projects/handler.ts`), so a draft whose own vault holds
fresh finalized free funds opens prefunded directly, and the publish guard
reads only an observation made for the published asset no more than 30
minutes before the publish. Only the funding observer sends the observation:
the shell sends it from its own read of the vault snapshots
(`readSecurityProgramFunds` in `backend/security/program-funds.ts`), never
from a request. A later observation never rewrites a published revision. An
administrator's manifest revision is outside this machine: Slop's own
program, a full-award program the S.P. pays directly from 0xbCA4, was
recorded that way on 26 November 2026 with its treasury transfer as the
funding evidence (operator decision).

```quint
type FundingSnapshot = { finalized: bool, observedAt: int, asset: str, free: M::Amount }
pure val fundingObserver = -1
pure def canObserveFunding(p: Program, by: int, snapshot: FundingSnapshot, nowMs: int, offer: Offer): bool = by == fundingObserver
  and nowMs >= snapshot.observedAt and snapshot.observedAt >= p.fundingObservedAt and M::validAmount(snapshot.free)
pure def observeFunding(p: Program, by: int, snapshot: FundingSnapshot, nowMs: int, offer: Offer): Program =
  { ...p, fundingObservedAt: snapshot.observedAt, fundingAsset: offer.asset, funding: if (snapshot.finalized and snapshot.asset == offer.asset
      and offer.asset != "" and nowMs - snapshot.observedAt <= 1800000 and M::positiveAmount(snapshot.free)) VerifiedAvailable else Pledged }
pure def canObserveProjectRevision(p: Program, projectRevision: int): bool = projectRevision > p.projectRevision
pure def observeProjectRevision(p: Program, projectRevision: int): Program = { ...p, projectRevision: projectRevision }
pure def sometimesFundsForOtherAssetRefused(p: Program): bool =
  p.funding == VerifiedAvailable and p.fundingAsset == "usdc" and not(fundedEnough(p, eurcPrefundedOffer))
```

### Receipt terms come only from the open published revision

A report freezes the offer in force at its receipt time. Only an open
program issues paid terms. Pending approval, paused, closed and unpublished
programs issue unpaid receipts with the project revision; a later revision
cannot grant an award to an earlier report. A published revision in force at
receipt is a scope, so its owner exclusion lines are frozen with paid and
unpaid terms alike; an unpublished program gives none.

```quint
pure def receiptTerms(p: Program, receivedAt: int): T::ReceiptTerms =
  val unpaid = T::unpaidTerms(p.projectRevision, receivedAt)
  if (p.offer.status == Open and p.revision > 0 and p.publishedAt <= receivedAt)
    { revision: p.revision, publishedAt: p.publishedAt, receivedAt: receivedAt, paidTerms: true, scoped: true, fundingPolicy: p.offer.policy,
      eligibility: p.offer.eligibility, offeredGross: p.offer.gross, split: p.offer.split, asset: p.offer.asset,
      excludedFindings: p.offer.excludedFindings }
  else if (p.offer.status != Unpublished and p.revision > 0 and p.publishedAt <= receivedAt)
    { ...unpaid, scoped: true, excludedFindings: p.offer.excludedFindings }
  else unpaid
pure def alwaysFullAwardPlatformOnly(p: Program): bool = p.offer.split == T::FullAward and p.offer.status != Unpublished implies
  p.project == platformProject and p.offer.policy == T::AfterApproval and p.splitApprovals.includes(p.revision)
pure def alwaysPublishedOfferExact(p: Program): bool = p.offer.status != Unpublished implies p.revision > 0
  and p.revisions.includes(p.revision) and offerShapeValid(p, p.offer, p.revision)
pure def alwaysUnpublishedHasNoRevision(p: Program): bool = p.offer.status == Unpublished implies p.revision == 0 and p.revisions == List()
pure def stepRevisionsAppendOnly(before: Program, after: Program): bool = after.revision >= before.revision
  and (after.revisions == before.revisions or after.revisions == before.revisions.append(after.revision))
  and (before.project == "" or after.project == before.project)
pure def stepNoRemoval(before: Program, after: Program): bool = before.offer.status != Unpublished implies after.offer.status != Unpublished
pure def alwaysOfferKeepsFeeMode(p: Program): bool = p.offer.status != Unpublished implies feeModeKept(p, p.offer)
pure def stepFeeModeFixed(before: Program, via: str, after: Program): bool = after.feeOnTop == before.feeOnTop
  or (via == "recordEarlierProgram" and before.feeOnTop and not(after.feeOnTop) and before.revision == 0
    and after.revision == 0 and before.offer == noOffer and after.offer == noOffer)
pure def sometimesOnTopOpen(p: Program): bool = p.offer.status == Open and p.offer.split == T::FeeOnTop
pure def sometimesStandardRevised(p: Program): bool = p.offer.status != Unpublished and p.offer.split == T::StandardSplit
  and p.revisions.length() > 1
pure def lawReceiptTermsValid(p: Program, receivedAt: int): bool =
  (alwaysPublishedOfferExact(p) and receivedAt > 0 and p.projectRevision > 0 and p.publishedAt >= 0) implies T::validReceipt(receiptTerms(p, receivedAt))
pure def sometimesOpenPledge(p: Program): bool = p.offer.status == Open and p.offer.policy == T::AfterApproval and p.funding == Pledged
pure def sometimesOpenPrefunded(p: Program): bool = p.offer.status == Open and p.offer.policy == T::Prefunded
pure def sometimesPaused(p: Program): bool = p.offer.status == Paused
pure def sometimesClosedAfterOpen(p: Program): bool = p.offer.status == Closed and p.revisions.length() > 1
pure def sometimesDraftOpenedPrefunded(p: Program): bool = p.offer.status == Open and p.offer.policy == T::Prefunded
  and p.revisions == List(1)
pure def stepAdministratorsConfigured(before: Program, after: Program): bool =
  after.administrators.subseteq(before.administrators) and before.administrators.subseteq(after.administrators)
```

### Simulation samples cover both projects, every split and stale funds

Sender -1 is the funding observer and -2 the registry's record of a program
stored before the change that charges the security fee on top. Maximums
include one below a fee-on-top award plus its fee.

```quint
pure val ownerValues = Set({ actor: 7, project: "umia", projectRevision: 1 }, { actor: 18633264, project: "slopdotcash", projectRevision: 1 },
  { actor: 7, project: "umia", projectRevision: 2 })
pure val byValues = Set(-2, -1, 7, 18633264)
pure val projectValues = Set("umia", "slopdotcash")
pure val standardOffer: Offer = { status: Open, policy: T::AfterApproval, eligibility: T::InScopeSecurity, gross: List(100),
  split: T::StandardSplit, asset: "usdc", excludedFindings: List(3, 300) }
pure val onTopOffer: Offer = { ...standardOffer, split: T::FeeOnTop, gross: List(101) }
pure val eurcPrefundedOffer: Offer = { ...onTopOffer, policy: T::Prefunded, asset: "eurc" }
pure val offerValues = Set(standardOffer, onTopOffer, { ...onTopOffer, policy: T::Prefunded }, { ...onTopOffer, status: Paused },
  { ...onTopOffer, status: Closed }, { ...standardOffer, split: T::FullAward, gross: List(101) }, { ...standardOffer, gross: List(101) },
  { ...onTopOffer, excludedFindings: List(2) }, eurcPrefundedOffer)
pure val snapshotValues = Set({ finalized: true, observedAt: 1, asset: "usdc", free: List(500) },
  { finalized: false, observedAt: 2, asset: "usdc", free: List(500) }, { finalized: true, observedAt: 3, asset: "usdc", free: List(0) },
  { finalized: true, observedAt: 4, asset: "eurc", free: List(500) })
pure val nowMsValues = Set(1, 2, 1800002)
pure val projectRevisionValues = Set(2, 3)
pure val receivedAtValues = Set(0, 1, 3)
pure val splitValues = Set(T::StandardSplit, T::FullAward, T::FeeOnTop)
pure val grossValues = Set(List(100), List(869, 1))
pure val maximumValues = Set(List(100), List(115), List(999, 1))
```
