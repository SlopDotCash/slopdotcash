# Append-only Points journal

PRD sections 2 and 7 publish one Points measure. Monthly and lifetime totals
are views of one append-only history. This machine is that history: a ledger
of revisions keyed by project, recipient, category, source and work unit,
following `src/lib/points.ts` (`PointRevision`, `pointKey`,
`assertRevisionChain`) and the D1 table `points_revisions`.

Every revision names the latest revision of its key as its predecessor,
keeps the key's original occurrence time and records its own recording time.
Any revision may carry a decision; when it does, the decision's delta
reconciles the amount change, its basis is bound to the state that justifies
it and its source names the deciding record (`value:<digest>` for a value
decision). A frozen reward period
refuses any change to the amount or shares of accepted work recorded in it.
A merged PR later removed by GitHub, and a later account ban, leave every
recorded revision unchanged.

Accepted merged work is valued per [work unit](./workUnits.md). The journal
owns the work-unit machine, so a unit's merged-work revision exists only for
a current, accepted unit, carries the unit's whole value (at least 10
Points) and records the [allocation](./allocation.md) of that value between
its recipients. In D1 the adapter writes the unit revision as one row per
recipient share in one transaction; that row split is an adapter obligation.

From reward month 2026-12 a qualifying uploaded trace doubles its
author's own share of a credited unit: a separate trace-doubling revision,
counted as accepted work, equal to that share (owner decision, 30 November
2026; PRD sections 7 and 8).

Participation (welcome and X-connection) awards are not journal categories;
they live in the [participation record](./participation.md). Payout
recognition is a journal category whose only producer is the [payout
recognition record](./payoutRecognition.md). Evaluated awards come only from
manifests admitted here under the rules of [evaluations](./evaluations.md).
Reward weights are derived from this ledger by [reward
weights](./rewardWeights.md).

The evidence records below are produced by named verified services and bind
the exact source they describe. Their verification is an adapter obligation:

- `SourceEvidence`: the GitHub ingestion and scoring producer (accepted
  state, immutable actor kind, repository start month and project
  collection state) for non-merge categories.
- `UnitCredit`: the GitHub ingestion producer with the [commit
  authorship](./authorship.md) recipient lines of the unit (composition
  obligation C8).
- `TraceDoublingInput`: the scoring producer, which binds the doubling to
  a trace in the [trace qualification feed](../contributor/traceServer.md)
  for the exact merged pull request, its author's immutable GitHub user ID,
  the project and repository, `private-trace-v4`, an eligible status and a
  finalization at or before the merge; where the qualification records the
  session's end commit and start and end times, the end commit equals the
  merged pull request's head commit and the session starts no earlier than
  the run's creation and ends no later than the merge, while a qualification
  recorded before those fields were kept binds under the earlier conditions
  alone. It publishes that qualification
  with the leaderboard snapshot that the snapshot validator checks. A run
  backs at most one doubling. A joint unit is doubled only through a member
  merged inside the snapshot window, which the snapshot publishes as a
  reviewed implementation member of that unit in the qualification's
  repository; the snapshot carries no member merge time, so the validator
  bounds the finalization by the unit's completion.
- `SP::Scored`: the [scoring policy](./scoringPolicy.md) state of the unit
  (composition obligation C3).
- `PenaltyEvidence`: the Slopbot penalty journal of
  [penalties](./penalties.md) (composition obligation C2).
- `P::FreezeEvidence`: the monthly settlement lifecycle through
  [periods](./periods.md) (composition obligation C1).
- `RetainedBatch` and `Supersession`: the retained review and evaluator
  batch and the complete leaderboard snapshot applied by
  `scripts/generate-points.ts` (`applyRetainedHistoryBatch`,
  `applyPointsSnapshot`), each with its digest; the snapshot's coverage
  digests are recorded in the journal. The snapshot applier
  (`apps/points/src/journal/snapshot.vibe`) also enforces
  `snapshotMayReallocate`, `omissionAgrees` and the October holds
  (`octoberProtected`, `implementationPoolHeld`), which this machine states
  as predicates and its transitions do not check.
- `PR::VaultPayment`: the public projection of a recipient's finalized
  ordinary vault payments.
- `RH::Retirement` and `RH::RecipientCorrection`: the owner-reviewed
  duplicate retirement and recipient correction verified by the
  [reviewed historical runner](./reviewedHistory.md).

## Story: Preserve accepted work and correct unpaid attribution

### Revisions bind a key, a recorded rule and a reconciling decision

Categories follow `src/lib/points.ts`, with the trace doubling added.
Evidence and payout recognition never count as accepted work; a trace
doubling does, and its key names its unit as both source and work unit, so
an actor has at most one doubling per unit. A penalty records its published debit request and
the debit applied against the month's credit, never positive and never more
than the request; a reversed penalty applies nothing, and every penalty
revision carries its decision. Payout recognition is exactly 25 Points. A
merged-work revision carries its unit's whole value, at least 10 Points, or
zero once superseded, and the exact largest-remainder shares of its
recipients. A decision is optional on every revision; when present its rule
is the v2 score (`ScoreV2`, or `ValueV1`, which is recorded as
`slop-score-v2`) or the penalty table, its source is non-empty (the
adapter parses it as an identifier of 4 to 256 characters of
`[A-Za-z0-9_=-]`, or `value:` and 64 hexadecimal digits), its
effective time is no later than its recording and its delta is the amount
change.
An evaluated award is a multiple of 30 Points up to 240. The revision
identifier is a digest of its body in production and a counter here.

```quint
import periods as P from "./periods"
import payoutRecognition as PR from "./payoutRecognition"
import allocation as A from "./allocation"
import workUnits as W from "./workUnits"
import scoringPolicy as SP from "./scoringPolicy"
import evaluations as E from "./evaluations"
import reviewedHistory as RH from "./reviewedHistory"
type Category = MergedWork | TraceDoubling | ResolvedIssue | MaterialTest | Evidence | Review | Evaluated | PayoutReceived | Penalty
type SourceRule = ScoreV1 | ScoreV2 | MergedHistoryV1 | ValueV1 | VerifiedPayoutV1 | PenaltyTable
type Basis = NoBasis | Reassessment | Reallocation | Ratification | DisputeUpheld | ManifestDecision |
  RetirementBatch | IncidentRecovery | PenaltyChange | Superseded | DuplicateRetirement
type AwardKey = { project: str, actor: int, category: Category, source: int, workUnit: int }
type Decision = { basis: Basis, effectiveAt: int, reason: str, delta: int, source: str, valued: bool }
type Revision = { id: int, previous: int, key: AwardKey, amount: int, priorAmount: int,
  occurredAt: int, recordedAt: int, rule: SourceRule, tableVersion: int, sourceDigest: str,
  provisional: bool, decision: Decision, recipients: List[A::Recipient], completeLines: bool,
  shares: List[A::PointShare], debit: int, reversed: bool }
type FrozenPeriod = { project: str, period: int }
type Ledger = { revisions: List[Revision], nextId: int, now: int, frozen: List[FrozenPeriod],
  removedSources: Set[int], bannedActors: Set[int], units: W::Units, admitted: List[E::Manifest], coverage: Set[str] }
pure val noDecision: Decision = { basis: NoBasis, effectiveAt: 0, reason: "", delta: 0, source: "", valued: false }
pure val noKey: AwardKey = { project: "", actor: 0, category: Evidence, source: 0, workUnit: 0 }
pure val noRevision: Revision = { id: 0, previous: 0, key: noKey, amount: 0, priorAmount: 0,
  occurredAt: 0, recordedAt: 0, rule: ScoreV2, tableVersion: 0, sourceDigest: "",
  provisional: false, decision: noDecision, recipients: List(), completeLines: false, shares: List(), debit: 0, reversed: false }
pure val initial: Ledger = { revisions: List(), nextId: 1, now: 2432000, frozen: List(),
  removedSources: Set(), bannedActors: Set(), units: W::initial, admitted: List(), coverage: Set() }
pure def acceptedWork(cat: Category): bool = cat != Evidence and cat != PayoutReceived and cat != Penalty
pure def amountAllowed(cat: Category, amount: int): bool =
  if (cat == Penalty) amount <= 0 and amount >= 0 - P::maxSafe
  else if (cat == PayoutReceived) amount == 25
  else if (cat == MergedWork) amount == 0 or (amount >= 10 and amount <= P::maxSafe)
  else if (cat == Evaluated) amount >= 0 and amount <= 240 and amount % 30 == 0
  else amount >= 0 and amount <= P::maxSafe
pure def ruleAllowed(cat: Category, rule: SourceRule): bool =
  if (cat == Penalty) rule == PenaltyTable
  else if (cat == PayoutReceived) rule == VerifiedPayoutV1
  else if (cat == TraceDoubling) rule == ScoreV2
  else rule != PenaltyTable and rule != VerifiedPayoutV1
pure def validKey(k: AwardKey): bool =
  k.project != "" and k.source > 0 and k.workUnit > 0 and
  (if (k.category == MergedWork) (k.actor == 0 and k.source == k.workUnit) else k.actor > 0) and
  (k.category == TraceDoubling implies k.source == k.workUnit)
pure def unitAllocation(r: Revision): bool =
  if (r.key.category == MergedWork)
    (if (r.amount == 0) r.previous > 0 and r.shares == A::allocatePoints(0, r.recipients)
     else A::canWriteAllocation(r.amount, r.recipients, r.completeLines, false) and
       r.shares == A::allocatePoints(r.amount, r.recipients) and A::pointTotal(r.shares) == r.amount)
  else r.recipients.length() == 0 and r.shares.length() == 0
pure def decisionRule(cat: Category, rule: SourceRule): bool =
  cat != TraceDoubling and (rule == ScoreV2 or rule == ValueV1 or cat == Penalty)
pure def alwaysNextIdPositive(l: Ledger): bool = l.nextId >= 1
pure def alwaysRevisionsWellFormed(l: Ledger): bool = l.revisions.every(r =>
  r.id > 0 and r.id < l.nextId and r.previous >= 0 and r.previous < r.id and validKey(r.key) and
  amountAllowed(r.key.category, r.amount) and ruleAllowed(r.key.category, r.rule) and unitAllocation(r) and
  r.recordedAt >= r.occurredAt and r.occurredAt >= 0 and r.recordedAt <= l.now and r.sourceDigest != "" and
  (r.provisional implies (r.key.category == MergedWork or r.key.category == Review)) and
  (r.key.category == Penalty implies (not(r.provisional) and r.tableVersion > 0 and r.debit > 0 and
    0 - r.amount <= r.debit and (r.reversed implies r.amount == 0) and r.decision.basis != NoBasis)) and
  (r.key.category != Penalty implies (r.tableVersion == 0 and r.debit == 0 and not(r.reversed))))
pure def alwaysDecisionsReconcile(l: Ledger): bool = l.revisions.every(r =>
  (r.previous == 0 implies r.priorAmount == 0) and
  (r.decision.basis == NoBasis implies r.decision == noDecision) and
  (r.decision.basis != NoBasis implies (r.decision.delta == r.amount - r.priorAmount and
    r.decision.reason != "" and r.decision.effectiveAt <= r.recordedAt and r.decision.source != "" and
    decisionRule(r.key.category, r.rule))))
```

### Undecided policy is refused: an upheld dispute appends no correction

The effect of an upheld Points dispute is undecided (owner decision gate G1).
No transition records a `DisputeUpheld` correction; an upheld
[dispute](./disputes.md) changes no Points until the owner records that
decision and this rule is replaced.

```quint
pure def alwaysNoUpheldDisputeCorrection(l: Ledger): bool = l.revisions.every(r => r.decision.basis != DisputeUpheld)
```

### The latest revision of a key is its current value

```quint
pure def latest(l: Ledger, k: AwardKey): Revision =
  l.revisions.foldl(noRevision, (acc, r) => if (r.key == k) r else acc)
pure def revisionById(l: Ledger, id: int): Revision =
  l.revisions.foldl(noRevision, (acc, r) => if (r.id == id) r else acc)
pure def isFrozen(l: Ledger, project: str, period: int): bool =
  l.frozen.some(f => f.project == project and f.period == period)
pure def unitKey(project: str, unit: int): AwardKey =
  { project: project, actor: 0, category: MergedWork, source: unit, workUnit: unit }
pure def unitCredited(l: Ledger, unit: int): bool =
  l.revisions.some(r => r.key.category == MergedWork and r.key.workUnit == unit)
pure val noUnit: W::Unit = { id: 0, project: "", sources: Set(), commits: Set(), band: 0, value: 0, accepted: false,
  acceptedPeriod: -1, superseded: true, frozen: false, supersededBy: 0 }
pure def unitOf(l: Ledger, unit: int): W::Unit = l.units.units.foldl(noUnit, (acc, u) => if (u.id == unit) u else acc)
pure def sourceHasOrdinaryCredit(l: Ledger, source: int): bool =
  l.revisions.some(r => r.key.source == source and acceptedWork(r.key.category) and r.key.category != Evaluated and
    r.key.category != MergedWork and r.key.category != TraceDoubling and r.amount > 0) or
  l.units.units.some(u => u.sources.contains(source) and unitCredited(l, u.id))
pure def sourceHasEvaluation(l: Ledger, source: int): bool =
  l.revisions.some(r => r.key.source == source and r.key.category == Evaluated)
pure def lastRevision(l: Ledger): Revision = l.revisions.nthOr(l.revisions.length() - 1, noRevision)
```

### Work units are formed, promoted and accepted inside the journal

The journal applies the [work-unit](./workUnits.md) transitions to its own
copy. A new joint unit may supersede a credited unit only when that unit is
a source credited by its own record (one source); the superseded award is
zeroed under the joint decision (`zeroSuperseded`, the own-record merge
absorbed), and the joint unit is credited only once every credited unit it
superseded is zero, as development appends both in one batch. Any other
regrouping of credited units is refused (owner decision gate G4). A group
that names a source with an evaluated award is refused.

```quint
pure def canFormUnit(l: Ledger, g: W::GroupEvidence): bool =
  W::canForm(l.units, g) and
  l.units.units.every(u => W::touches(u, g.sources, g.commits) implies (not(unitCredited(l, u.id)) or u.sources.size() == 1)) and
  g.sources.forall(s => not(sourceHasEvaluation(l, s)))
pure def formUnit(l: Ledger, g: W::GroupEvidence): Ledger = { ...l, units: W::form(l.units, g) }
pure def canRecordPromotion(l: Ledger, g: W::GroupEvidence): bool = W::canRecordPromotion(l.units, g)
pure def recordPromotion(l: Ledger, g: W::GroupEvidence): Ledger = { ...l, units: W::recordPromotion(l.units, g) }
pure def canHoldPromotion(l: Ledger, g: W::GroupEvidence): bool = W::canHoldPromotion(l.units, g)
pure def holdPromotion(l: Ledger, g: W::GroupEvidence): Ledger = { ...l, units: W::holdPromotion(l.units, g) }
pure def canAcceptUnit(l: Ledger, unit: int, at: int): bool = at <= l.now and W::canAccept(l.units, unit, at)
pure def acceptUnit(l: Ledger, unit: int, at: int): Ledger = { ...l, units: W::accept(l.units, unit, at) }
```

### One current accepted unit is credited once with its whole value

The unit must be current and accepted, in the stated project, with its
occurrence in the unit's reward month, on or after the repository's start
month, in a collected project. The recipients' line allocation must be
writable for the unit's value: valid unique recipients, and complete lines
when there is more than one. The revision's shares sum to the unit's value.
The producer's scoring decision is admitted as for a first source revision:
development's `appendPointAward` attaches the producer's decision to every
first award key, work-unit pool keys included. Supplied with no decision,
the first unit revision carries none; supplied with one, it carries a
reassessment under the v2 score or value rule with that decision's source,
effective time in `[0, now]` and reason, and its delta is the unit's whole
value (the prior amount is zero).

Scoring publishes a split between several authors only when its line evidence
is complete, and the journal keeps each author's Points, never a line count.
So when the snapshot carries no line record for a source's own unit, its first
shared revision takes the published split as the recipients' lines, whatever
the source's assessment status. A line record that is present must reproduce
the published split, or the unit is held. A split already recorded still
changes only through a line record (operator decision, 27 December 2026:
shared merges without a line record had been left out of the journal).

A work-unit id names a unit only within its project. Two merged sources of
one project and month that carry one id are one unit and only the first is
credited; the same id in another project names another unit.

```quint
type UnitCredit = { project: str, unit: int, recipients: List[A::Recipient], completeLines: bool, occurredAt: int,
  repositoryCountsFrom: int, projectCollected: bool, rule: SourceRule, provisional: bool, digest: str, decision: Decision }
pure def firstDecisionAllowed(now: int, cat: Category, rule: SourceRule, decision: Decision): bool =
  (decision.basis == NoBasis implies decision == noDecision) and
  (decision.basis != NoBasis implies (decision.basis == Reassessment and decision.reason != "" and decision.source != "" and
    decision.effectiveAt >= 0 and decision.effectiveAt <= now and decisionRule(cat, rule)))
pure def appendRevision(r: Revision, l: Ledger): Ledger =
  { ...l, revisions: l.revisions.append(r), nextId: l.nextId + 1 }
pure def canCreditUnit(l: Ledger, c: UnitCredit): bool =
  val u = unitOf(l, c.unit)
  c.project != "" and c.unit > 0 and u.id == c.unit and W::live(u) and u.accepted and u.project == c.project and
  u.value >= 10 and u.value <= P::maxSafe and not(unitCredited(l, c.unit)) and c.projectCollected and c.digest != "" and
  c.occurredAt >= c.repositoryCountsFrom and c.occurredAt >= 0 and c.occurredAt <= l.now and
  P::periodOf(c.occurredAt) == u.acceptedPeriod and ruleAllowed(MergedWork, c.rule) and
  firstDecisionAllowed(l.now, MergedWork, c.rule, c.decision) and
  A::canWriteAllocation(u.value, c.recipients, c.completeLines, false) and
  u.sources.forall(s => not(sourceHasEvaluation(l, s))) and
  l.units.units.every(o => (o.supersededBy == c.unit and unitCredited(l, o.id)) implies latest(l, unitKey(o.project, o.id)).amount == 0)
pure def creditUnit(l: Ledger, c: UnitCredit): Ledger =
  val u = unitOf(l, c.unit)
  appendRevision({ ...noRevision, id: l.nextId, key: unitKey(c.project, c.unit), amount: u.value,
    occurredAt: c.occurredAt, recordedAt: l.now, rule: c.rule, sourceDigest: c.digest,
    provisional: c.provisional, recipients: c.recipients, completeLines: c.completeLines,
    shares: A::allocatePoints(u.value, c.recipients),
    decision: if (c.decision.basis == Reassessment) { ...c.decision, delta: u.value } else noDecision }, l)
```

### One verified accepted source creates one first revision per key

The ingestion producer supplies `SourceEvidence` for the exact source of a
resolved issue, material test, evidence or review award. Only human GitHub
users of a collected project receive Points, and work before a repository's
start month counts for none. Slopbot and other bots never enter the ledger.
A source with an evaluated award receives no ordinary credit. The
producer's scoring decision is optional on the first revision too, as in
development's `appendPointAward`: supplied with no decision, the first
revision carries none; supplied with one (`scoreDecisionSourceId`), it
carries a reassessment under the v2 score with that decision's source,
effective time and reason, and its delta is the whole amount (the prior
amount is zero).

```quint
type SourceActor = HumanActor | BotActor | SlopbotActor
type SourceEvidence = { source: int, project: str, actor: int, actorKind: SourceActor, accepted: bool,
  occurredAt: int, repositoryCountsFrom: int, projectCollected: bool, workUnit: int, digest: str }
type AwardInput = { key: AwardKey, amount: int, occurredAt: int, rule: SourceRule, provisional: bool, digest: str }
pure def ordinaryCategory(cat: Category): bool =
  cat == ResolvedIssue or cat == MaterialTest or cat == Evidence or cat == Review
pure def evidenceBinds(a: AwardInput, e: SourceEvidence): bool =
  e.source == a.key.source and e.project == a.key.project and e.actor == a.key.actor and
  e.workUnit == a.key.workUnit and e.occurredAt == a.occurredAt and e.digest == a.digest and e.digest != ""
pure def scoreDecisionAllowed(l: Ledger, a: AwardInput, decision: Decision): bool =
  firstDecisionAllowed(l.now, a.key.category, a.rule, decision)
pure def canCredit(l: Ledger, a: AwardInput, e: SourceEvidence, decision: Decision): bool =
  validKey(a.key) and ordinaryCategory(a.key.category) and
  latest(l, a.key) == noRevision and evidenceBinds(a, e) and scoreDecisionAllowed(l, a, decision) and
  e.actorKind == HumanActor and e.accepted and e.projectCollected and
  a.occurredAt >= e.repositoryCountsFrom and a.occurredAt >= 0 and a.occurredAt <= l.now and
  amountAllowed(a.key.category, a.amount) and ruleAllowed(a.key.category, a.rule) and
  (a.provisional implies a.key.category == Review) and
  not(sourceHasEvaluation(l, a.key.source))
pure def credit(l: Ledger, a: AwardInput, e: SourceEvidence, decision: Decision): Ledger =
  appendRevision({ ...noRevision, id: l.nextId, key: a.key, amount: a.amount,
    occurredAt: a.occurredAt, recordedAt: l.now, rule: a.rule, sourceDigest: a.digest,
    provisional: a.provisional,
    decision: if (decision.basis == NoBasis) noDecision else { ...decision, delta: a.amount } }, l)
```

### A qualifying trace doubles its author's own share of a credited unit once, from December 2026

The scoring producer supplies a doubling only for the author of a merged
pull request bound to a qualifying trace (`TraceDoublingInput` above). The
revision's key is the actor and the unit, so a unit of several pull
requests is doubled at most once for each actor. The unit must be credited
and positive, and the doubling equals the actor's own share of its latest
revision, occurs with it, falls in reward month 2026-12 or later and never
in a frozen period. A doubling has no decision and the v2 score rule. When a
rescore changes the unit's share, the doubling follows it with a successor
revision; a snapshot that no longer carries it zeroes it like any other
award. Penalties consume it as accepted work.

```quint
pure val traceDoublingFrom = 24323
type TraceDoublingInput = { key: AwardKey, amount: int, occurredAt: int, digest: str, traceQualified: bool }
pure def doublingBinds(l: Ledger, doubling: TraceDoublingInput): bool =
  val u = latest(l, unitKey(doubling.key.project, doubling.key.workUnit))
  validKey(doubling.key) and doubling.key.category == TraceDoubling and doubling.traceQualified and doubling.digest != "" and
  u.id > 0 and u.amount > 0 and doubling.occurredAt == u.occurredAt and P::periodOf(doubling.occurredAt) >= traceDoublingFrom and
  doubling.amount == shareOf(u.shares, doubling.key.actor) and doubling.amount >= 0 and doubling.amount <= P::maxSafe and
  doubling.occurredAt >= 0 and doubling.occurredAt <= l.now and not(isFrozen(l, doubling.key.project, P::periodOf(doubling.occurredAt)))
pure def canCreditTraceDoubling(l: Ledger, doubling: TraceDoublingInput): bool =
  doublingBinds(l, doubling) and doubling.amount > 0 and latest(l, doubling.key) == noRevision
pure def creditTraceDoubling(l: Ledger, doubling: TraceDoublingInput): Ledger =
  appendRevision({ ...noRevision, id: l.nextId, key: doubling.key, amount: doubling.amount,
    occurredAt: doubling.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: doubling.digest }, l)
pure def canRescoreTraceDoubling(l: Ledger, doubling: TraceDoublingInput): bool =
  val prior = latest(l, doubling.key)
  doublingBinds(l, doubling) and prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and
  prior.occurredAt == doubling.occurredAt and doubling.amount != prior.amount
pure def rescoreTraceDoubling(l: Ledger, doubling: TraceDoublingInput): Ledger =
  val prior = latest(l, doubling.key)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: doubling.key, amount: doubling.amount,
    priorAmount: prior.amount, occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: doubling.digest }, l)
pure def lawTraceDoublingIsAcceptedWork(cat: Category): bool = cat == TraceDoubling implies acceptedWork(cat)
pure def sometimesTraceDoubled(l: Ledger): bool = l.revisions.some(r => r.key.category == TraceDoubling and r.amount > 0)
pure def sometimesTraceDoublingRescored(l: Ledger): bool =
  l.revisions.some(r => r.key.category == TraceDoubling and r.previous > 0 and r.amount > 0)
```

### A doubling that no longer equals its author's unit share is zeroed in the same batch

A snapshot can zero a doubled unit (an explicit supersession or a merge now
scored by its own record) or change the actor's share of it (a rescore or a
reallocation) without zeroing the doubling, whose coverage alone never
zeroes it. After the batch credits the doublings it supplies, the snapshot
applier appends, for each positive latest doubling that no longer equals
the actor's share of its unit's latest revision, one zero successor with the
snapshot digest, the v2 score and no decision. A doubling that still
matches is never zeroed by this rule, and a frozen reward period refuses it.
After the batch no positive doubling remains on a unit that is zero or no
longer gives its actor that share, so a successor unit's doubling never
adds to an orphaned one.

```quint
pure def doublingOrphaned(l: Ledger, k: AwardKey): bool =
  val prior = latest(l, k)
  k.category == TraceDoubling and prior.id > 0 and prior.amount > 0 and
  shareOf(latest(l, unitKey(k.project, k.workUnit)).shares, k.actor) != prior.amount
pure def canZeroOrphanedTraceDoubling(l: Ledger, doubled: AwardKey, snapshotDigest: str): bool =
  val prior = latest(l, doubled)
  validKey(doubled) and doublingOrphaned(l, doubled) and snapshotDigest != "" and prior.id < l.nextId and
  prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  not(isFrozen(l, doubled.project, P::periodOf(prior.occurredAt)))
pure def zeroOrphanedTraceDoubling(l: Ledger, doubled: AwardKey, snapshotDigest: str): Ledger =
  val prior = latest(l, doubled)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: doubled, amount: 0, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: snapshotDigest }, l)
pure def sometimesOrphanedDoublingZeroed(l: Ledger): bool =
  l.revisions.some(r => r.key.category == TraceDoubling and r.amount == 0 and r.previous > 0 and isLatest(l, r) and
    latest(l, unitKey(r.key.project, r.key.workUnit)).amount == 0)
```

### Only an exact fresh collection can journal an unseen allocated review omitted from its rolling score

A human review allocated a positive share under the [review rules](./reviews.md)
keeps its original submission time and assessed share when it precedes the
rolling window. The current census must include the merge or verified unmerged
closure under the cutoff for that lifecycle. The review must fall inside the
allocation window ending at that outcome. Its outside-window exclusion stays
in the snapshot, and its share stays out of
the rolling ledger, standings and payment basis. The omitted share binds the
same repository, pull request, review, actor, assessment and work unit as
its ordinary credit. The adapter may submit it through the ordinary first
credit only when the exact fresh collector digest is verified and the
journal has no previous award for its source or reviewer on this pull request.
A trusted superseded producer can preserve that digest through checked
artifact recovery. Existing history and the [protected project month
checks](./protectedMonths.md) continue to apply.

```quint
type OmittedReviewWindow = { reviewAt: int, outcomeAt: int, from: int, to: int, policyAt: int }
pure def allocatedBeforeSnapshot(w: OmittedReviewWindow): bool =
  w.policyAt <= w.reviewAt and w.reviewAt < w.from and
  w.from <= w.outcomeAt and w.outcomeAt <= w.to and
  w.outcomeAt - (w.to - w.from) <= w.reviewAt
pure def freshSnapshotMatches(freshDigest: str, digest: str): bool =
  freshDigest != "" and freshDigest == digest
pure def unseenOmittedReview(sourceRecorded: bool, reviewerRecorded: bool): bool =
  not(sourceRecorded or reviewerRecorded)
```

### An evaluated award comes only from an admitted reviewed manifest

The journal admits a manifest under the [evaluation](./evaluations.md)
rules: well formed and not duplicating an admitted identity, source, work,
content or reviewer-per-PR. The award is the manifest's 30 to 240 Points for
its actor, project and source. A source with ordinary credit, or in a
credited work unit, refuses an evaluation.

```quint
pure def canAdmitManifest(l: Ledger, m: E::Manifest): bool = E::admissibleIn(l.admitted, m)
pure def admitManifest(l: Ledger, m: E::Manifest): Ledger = { ...l, admitted: l.admitted.append(m) }
pure def evaluationKey(m: E::Manifest): AwardKey =
  { project: m.project, actor: m.actor, category: Evaluated, source: m.source, workUnit: m.workKey }
pure def canCreditEvaluation(l: Ledger, m: E::Manifest): bool =
  l.admitted.includes(m) and E::wellFormed(m) and m.reviewedAt <= l.now and
  latest(l, evaluationKey(m)) == noRevision and not(sourceHasEvaluation(l, m.source)) and
  not(sourceHasOrdinaryCredit(l, m.source))
pure def creditEvaluation(l: Ledger, m: E::Manifest): Ledger =
  appendRevision({ ...noRevision, id: l.nextId, key: evaluationKey(m), amount: E::slopPoints(m),
    occurredAt: m.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: m.decision }, l)
pure def lawEvaluatedAwardInRange(m: E::Manifest): bool =
  E::wellFormed(m) implies amountAllowed(Evaluated, E::slopPoints(m))
```

### A recorded award follows the latest complete snapshot's score

A recorded unit's value follows the score the latest complete snapshot
gives it: its [scoring policy](./scoringPolicy.md) state, which is the
snapshot's value coverage, in phase `Assessed` (a reassessment), `Ratified`
(a ratification) or `LegacyScored` (the legacy v2 score of a later
snapshot). An assessed or ratified score carries the value decision
`value:<record digest>`; a legacy score carries no decision. A provisional
minimum never replaces a recorded value; an award for work
accepted from 1 December 2026 that names its value decision is assessed, not
such a minimum, so it does (operator decision, 23 December 2026). Only a current unit is rescored:
a unit a joint unit superseded stays zero. The new value is divided between
the unit's existing recipients. A frozen reward period refuses the change.

```quint
pure def rescoreBasis(s: SP::Scored): Basis = if (s.phase == SP::Ratified) Ratification else Reassessment
pure def canRescoreUnit(l: Ledger, s: SP::Scored, reason: str, digest: str): bool =
  val prior = latest(l, unitKey(s.project, s.unit))
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  (s.phase == SP::Assessed or s.phase == SP::Ratified or s.phase == SP::LegacyScored) and s.project != "" and s.unit > 0 and
  W::live(unitOf(l, s.unit)) and s.points != prior.amount and s.points >= 10 and s.points <= P::maxSafe and
  not(isFrozen(l, s.project, P::periodOf(prior.occurredAt))) and reason != "" and digest != "" and
  A::canWriteAllocation(s.points, prior.recipients, prior.completeLines, false)
pure def rescoreUnit(l: Ledger, s: SP::Scored, reason: str, digest: str): Ledger =
  val prior = latest(l, unitKey(s.project, s.unit))
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: unitKey(s.project, s.unit), amount: s.points,
    priorAmount: prior.amount, occurredAt: prior.occurredAt, recordedAt: l.now, rule: ValueV1, sourceDigest: digest,
    decision: if (s.phase == SP::LegacyScored) noDecision
      else { basis: rescoreBasis(s), effectiveAt: l.now, reason: reason, delta: s.points - prior.amount, source: digest, valued: true },
    recipients: prior.recipients, completeLines: prior.completeLines, shares: A::allocatePoints(s.points, prior.recipients) }, l)
```

### A reallocation keeps the unit's whole value and changes only its recipients

Rebalancing without a current value assessment preserves the complete
previously recorded total, including a former carrier's share. The new
recipients and lines must be writable for that total. The decision keeps the
pool's latest value decision source when it has one, so assessed work stays
in its value month, and otherwise names the source pull request
(`valueSourceId ?? row.pullRequestId` in development); the digest names the
snapshot or correction that reallocates. A frozen reward period refuses it.

```quint
pure def latestValueDecision(l: Ledger, k: AwardKey): Decision =
  l.revisions.foldl(noDecision, (acc, r) => if (r.key == k and r.decision.valued) r.decision else acc)
pure def canReallocateUnit(l: Ledger, project: str, unit: int, recipients: List[A::Recipient], completeLines: bool,
    reason: str, digest: str, pullRequest: str): bool =
  val prior = latest(l, unitKey(project, unit))
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  project != "" and unit > 0 and recipients != prior.recipients and reason != "" and digest != "" and pullRequest != "" and
  prior.amount >= 10 and prior.amount <= P::maxSafe and
  not(isFrozen(l, project, P::periodOf(prior.occurredAt))) and
  A::canWriteAllocation(prior.amount, recipients, completeLines, false)
pure def reallocateUnit(l: Ledger, project: str, unit: int, recipients: List[A::Recipient], completeLines: bool,
    reason: str, digest: str, pullRequest: str): Ledger =
  val prior = latest(l, unitKey(project, unit))
  val valueSource = latestValueDecision(l, unitKey(project, unit))
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: unitKey(project, unit), amount: prior.amount,
    priorAmount: prior.amount, occurredAt: prior.occurredAt, recordedAt: l.now, rule: ValueV1, sourceDigest: digest,
    decision: { basis: Reallocation, effectiveAt: l.now, reason: reason, delta: 0,
      source: if (valueSource.valued) valueSource.source else pullRequest, valued: valueSource.valued },
    recipients: recipients, completeLines: completeLines, shares: A::allocatePoints(prior.amount, recipients) }, l)
pure def lawReallocationKeepsTotal(total: int, recipients: List[A::Recipient]): bool =
  A::canWriteAllocation(total, recipients, true, false) implies A::pointTotal(A::allocatePoints(total, recipients)) == total
```

### A source re-scored by the ingestion producer appends a reassessment

A resolved issue, material test, evidence or review award changes only with
fresh `SourceEvidence` for the same key. The original occurrence time never
moves. A frozen reward period refuses a changed amount. The producer's
scoring decision is optional, as in development's `applyPointsSnapshot`: a
re-score it supplies with no decision appends a successor with no decision;
one it supplies with a decision (`scoreDecisionSourceId`) appends a
reassessment under the v2 score carrying that decision's source, effective
time and reason, and a changed decision alone also appends. Applying a
snapshot never rewrites a key the retained batch owns (below): the adapter
records the snapshot's coverage (`recordSnapshotCoverage`) before applying
its re-scores, so a re-score whose digest is recorded coverage is a
snapshot's; the retained batch itself updates its own keys this way.

```quint
pure def canRescoreSource(l: Ledger, a: AwardInput, e: SourceEvidence, decision: Decision): bool =
  val prior = latest(l, a.key)
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  ordinaryCategory(a.key.category) and evidenceBinds(a, e) and e.actorKind == HumanActor and e.accepted and
  a.occurredAt == prior.occurredAt and
  amountAllowed(a.key.category, a.amount) and ruleAllowed(a.key.category, a.rule) and
  scoreDecisionAllowed(l, a, decision) and
  (a.provisional implies a.key.category == Review) and
  (a.amount != prior.amount or a.digest != prior.sourceDigest or a.provisional != prior.provisional or
    (decision.basis != NoBasis and (decision.source != prior.decision.source or
      decision.effectiveAt != prior.decision.effectiveAt or decision.reason != prior.decision.reason))) and
  (batchOwned(l, a.key) implies not(l.coverage.contains(a.digest))) and
  (isFrozen(l, a.key.project, P::periodOf(prior.occurredAt)) implies a.amount == prior.amount)
pure def rescoreSource(l: Ledger, a: AwardInput, e: SourceEvidence, decision: Decision): Ledger =
  val prior = latest(l, a.key)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: a.key, amount: a.amount, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: a.rule, sourceDigest: a.digest, provisional: a.provisional,
    decision: if (decision.basis == NoBasis) noDecision else { ...decision, delta: a.amount - prior.amount } }, l)
```

### An evaluated award changes only by a reviewed manifest decision, an omission zero or the incident recovery

A later reviewed maintainer decision sets the admitted award's legacy
points. A retained batch that no longer supplies a batch-owned award, and a
complete snapshot that supersedes one it does not own, zero it (below). The 20 October 2026 retirement batch is the one exact erroneous
zero: recorded at the batch instant, with the batch digest and the v2 rule,
of an award retained before the retirement. The recovery restores the
amount of the retained predecessor, only directly after that batch.

```quint
pure def canDecideEvaluation(l: Ledger, k: AwardKey, d: E::LaterDecision): bool =
  val prior = latest(l, k)
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  validKey(k) and k.category == Evaluated and E::validLaterDecision(d) and d.source == k.source and
  l.admitted.some(m => m.source == k.source and m.project == k.project and m.actor == k.actor) and
  (isFrozen(l, k.project, P::periodOf(prior.occurredAt)) implies 30 * d.points == prior.amount)
pure def decideEvaluation(l: Ledger, k: AwardKey, d: E::LaterDecision): Ledger =
  val prior = latest(l, k)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: k, amount: 30 * d.points, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: d.decision,
    decision: { basis: ManifestDecision, effectiveAt: l.now, reason: d.reason, delta: 30 * d.points - prior.amount,
      source: d.decision, valued: false } }, l)
pure def isRetirementBatch(r: Revision): bool =
  r.key.category == Evaluated and r.amount == 0 and r.recordedAt == E::retirementZeroedAt and
  r.sourceDigest == E::retirementZeroDigest and r.rule == ScoreV2 and r.decision.basis == RetirementBatch
pure def canRecordRetirementBatch(l: Ledger, k: AwardKey): bool =
  val prior = latest(l, k)
  prior.id > 0 and prior.id < l.nextId and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  validKey(k) and k.category == Evaluated and prior.amount > 0 and prior.recordedAt < E::retiredAt and
  l.now == E::retirementZeroedAt and not(isFrozen(l, k.project, P::periodOf(prior.occurredAt)))
pure def recordRetirementBatch(l: Ledger, k: AwardKey): Ledger =
  val prior = latest(l, k)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: k, amount: 0, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: E::retirementZeroDigest,
    decision: { basis: RetirementBatch, effectiveAt: l.now, reason: "retired evaluator batch", delta: 0 - prior.amount,
      source: E::retirementZeroDigest, valued: false } }, l)
pure def canRecoverIncident(l: Ledger, k: AwardKey, reason: str): bool =
  val prior = latest(l, k)
  val retained = revisionById(l, prior.previous)
  prior.id > 0 and prior.id < l.nextId and prior.occurredAt >= 0 and prior.occurredAt <= l.now and prior.recordedAt <= l.now and
  validKey(k) and isRetirementBatch(prior) and prior.key == k and retained.id > 0 and retained.key == k and
  retained.recordedAt < E::retiredAt and retained.amount > 0 and retained.amount <= 240 and retained.amount % 30 == 0 and
  reason != "" and not(isFrozen(l, k.project, P::periodOf(prior.occurredAt)))
pure def recoverIncident(l: Ledger, k: AwardKey, reason: str): Ledger =
  val prior = latest(l, k)
  val retained = revisionById(l, prior.previous)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: k, amount: retained.amount, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: "retired-evaluator-recovery-v1",
    decision: { basis: IncidentRecovery, effectiveAt: l.now, reason: reason, delta: retained.amount - prior.amount,
      source: "retired-evaluator-recovery-v1", valued: false } }, l)
```

### A penalty revision records the debit applied against the month's credit

The penalty journal supplies the item's table version, the published debit
request and whether it was reversed (an upheld appeal or a maintainer
reopen). The recorded amount is the applied debit: the request bounded by
what the actor's counted credit of the project and UTC month leaves after
the earlier requests, in order of occurrence and then work unit, as
development's `reconcilePointPenalties` consumes them; a reversal records
zero. Reconciliation appends a successor whenever the applied debit or the
reversal changes, so a later credit in the month is debited by an earlier
request. A penalty on work before the repository's start month is refused.
The request, table version, category and occurrence of a key never change,
and a reversal is final.

```quint
type PenaltyEvidence = { key: AwardKey, occurredAt: int, repositoryCountsFrom: int, tableVersion: int, requested: int,
  reversed: bool, digest: str, effectiveAt: int, reason: str }
pure def requestOf(p: PenaltyEvidence): int = if (p.reversed) 0 else p.requested
pure def effectiveRequest(r: Revision): int = if (r.reversed) 0 else r.debit
pure def earlierRequests(l: Ledger, k: AwardKey, occurredAt: int): int =
  l.revisions.foldl(0, (acc, o) => if (o.key.project == k.project and o.key.actor == k.actor and o.key.category == Penalty and
    isLatest(l, o) and P::periodOf(o.occurredAt) == P::periodOf(occurredAt) and
    (o.occurredAt < occurredAt or (o.occurredAt == occurredAt and o.key.workUnit < k.workUnit))) acc + effectiveRequest(o) else acc)
pure def boundedRequest(l: Ledger, k: AwardKey, occurredAt: int, request: int): int =
  val room = penaltyCredit(l, k.project, k.actor, P::periodOf(occurredAt)) - earlierRequests(l, k, occurredAt)
  if (request <= 0 or room <= 0) 0 else if (request < room) request else room
pure def penaltyAmount(l: Ledger, p: PenaltyEvidence): int = 0 - boundedRequest(l, p.key, p.occurredAt, requestOf(p))
pure def canRecordPenalty(l: Ledger, p: PenaltyEvidence): bool =
  val prior = latest(l, p.key)
  val amount = penaltyAmount(l, p)
  validKey(p.key) and p.key.category == Penalty and p.tableVersion > 0 and p.digest != "" and
  p.requested >= 1 and p.requested <= P::maxSafe and p.reason != "" and
  p.occurredAt >= p.repositoryCountsFrom and
  p.occurredAt >= 0 and p.occurredAt <= l.now and p.effectiveAt >= p.occurredAt and p.effectiveAt <= l.now and
  prior.id >= 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.amount <= 0 and
  (prior.id > 0 implies (prior.tableVersion == p.tableVersion and prior.occurredAt == p.occurredAt and
     prior.debit == p.requested and (prior.reversed implies p.reversed) and
     (amount != prior.amount or p.reversed != prior.reversed))) and
  (prior.id == 0 implies prior.amount == 0)
pure def recordPenalty(l: Ledger, p: PenaltyEvidence): Ledger =
  val prior = latest(l, p.key)
  val amount = penaltyAmount(l, p)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: p.key, amount: amount, priorAmount: prior.amount,
    occurredAt: p.occurredAt, recordedAt: l.now, rule: PenaltyTable, tableVersion: p.tableVersion,
    sourceDigest: p.digest, debit: p.requested, reversed: p.reversed,
    decision: { basis: PenaltyChange, effectiveAt: p.effectiveAt, reason: p.reason, delta: amount - prior.amount,
      source: p.digest, valued: false } }, l)
```

### A retained-batch award the batch no longer supplies is zeroed once

A key is owned by the retained review and evaluator batch when its latest
revision is positive, a review or evaluated award under the v2 score, with a
digest no applied snapshot recorded in its coverage and no value decision.
A retained batch appends, with its own digest, the v2 score and no decision,
one zero successor for each owned key it does not supply, unless the key's
project is no longer listed. An award already zero is not owned, so a replay
appends nothing. A frozen reward period refuses it.

```quint
type RetainedBatch = { digest: str, supplied: List[AwardKey], listedProjects: Set[str] }
pure def batchOwned(l: Ledger, k: AwardKey): bool =
  val r = latest(l, k)
  r.id > 0 and r.amount > 0 and (k.category == Review or k.category == Evaluated) and r.rule == ScoreV2 and
  not(l.coverage.contains(r.sourceDigest)) and not(r.decision.valued)
pure def canZeroRetainedOmission(l: Ledger, k: AwardKey, batch: RetainedBatch): bool =
  val prior = latest(l, k)
  validKey(k) and batchOwned(l, k) and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and
  prior.occurredAt <= l.now and batch.digest != "" and not(batch.supplied.includes(k)) and
  batch.listedProjects.contains(k.project) and not(isFrozen(l, k.project, P::periodOf(prior.occurredAt)))
pure def zeroRetainedOmission(l: Ledger, k: AwardKey, batch: RetainedBatch): Ledger =
  val prior = latest(l, k)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: k, amount: 0, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: batch.digest,
    provisional: prior.provisional }, l)
pure def sometimesRetainedOmissionZeroed(l: Ledger): bool =
  l.revisions.some(r => r.key.category == Review and r.amount == 0 and r.previous > 0 and r.decision.basis == NoBasis)
```

### A complete newer snapshot zeroes superseded credit inside its window

A complete snapshot of a collected project zeroes a positive latest award
it no longer contains (not payout recognition, not a penalty, not owned by
the retained batch) when the award occurred inside the snapshot's window,
or is a review with an adverse exclusion, or is a merged-work award whose
deciding assessment is explicitly named as superseded by a successor
published in this snapshot (`explicitSupersession`, carrying the successor's
value decision, regardless of window or source coverage). A pull request's
award is otherwise zeroed only when its value coverage is assessed,
human-ratified or legacy-policy, or a merge now scored by its own record
absorbs its joint unit, or its coverage is `reverted` or `revert` (a merge a
later merge reverted, or a revert itself, as [reverts](./reverts.md)
describes; operator decision, 4 December 2026), which zeroes its merge,
trace doubling and review awards alike: a missing valuation, or a pull request absent from coverage, never
zeroes it, and a held unassessed pool is skipped (the holds of the next rule,
and a source with missing or legacy-policy coverage and a recorded merge
pool). A review of a source whose implementation is held for joint review,
with its own review assessment digest (`incomplete` coverage carrying
`reviewAssessmentDigest`, `CoverageReviewAssessed`), is value covered, so
the snapshot that drops it zeroes it; that source's merge award stays a
held pool. A reviewed historical replay (`preserveHeldImplementation`)
also keeps every merge award whose exact source has a coverage row that is
not assessed, human-ratified or legacy-policy (unless explicitly superseded).
A held pool gets no allocation-only reallocation from a rolling snapshot when
the latest revision of the pool carries the verified historical allocation
decision, nor in a reviewed historical replay (`snapshotMayReallocate`). A
review omitted for the value policy boundary or for the window never zeroes;
the omission must agree with the recorded occurrence and the policy boundary,
which is never earlier than September 2026 (`omissionAgrees`), or the whole
snapshot is refused. The snapshot applier skips such a reallocation and
refuses such a snapshot before it appends anything; the journal's
transitions do not check either predicate (adapter obligation). The zero carries the superseding decision
when there is one (none for a trace doubling). A frozen reward period refuses it;
for a `reverted` or `revert` source the applier then appends nothing and
reports the award for owner review, naming the revert, so the owner can cut
the row before the month's cutoff.
A joint decision whose exact completion source is now stale or incomplete
still stands, as an assessment of one pull request does while it waits for
the next: it keeps its credit until a newer assessment supersedes it or an
assessed record of the source itself absorbs it, and any award the snapshot
offers for that source in its own unit (the ordinary minimum) is neither
credited nor allowed to absorb the joint unit (`jointStands`), and neither is
its trace doubling, so the joint unit's doubling stands with it. A re-assessment that then goes stale again does not un-decide the joint: the joint is decided by any earlier value record for the source, not only by the latest record digest, so a newer digest alone never withdraws its credit. Any edit or
comment on any pull request of the group makes its decision stale, so
withdrawing the credit then would let anyone take a contributor's accepted
work to zero (operator decision, 3 December 2026).

```quint
type SourceCoverage = CoverageNotApplicable | CoverageAbsent | CoverageAssessed | CoverageRatified | CoverageLegacy |
  CoverageStale | CoverageIncomplete | CoverageMissing | CoverageReviewAssessed | CoverageReverted
type ReviewOmission = NotOmitted | OmittedBeforePolicy | OmittedOutsideWindow | AdverseExclusion
type Supersession = { snapshotDigest: str, windowFrom: int, windowTo: int, policyFrom: int, supplied: List[AwardKey],
  projectCollected: bool, heldPool: bool, coverage: SourceCoverage, ownRecordAbsorbs: bool,
  explicitSupersession: bool, review: ReviewOmission, decision: Decision, preserveHeld: bool }
pure def exactSourceUnassessed(coverage: SourceCoverage): bool =
  coverage == CoverageStale or coverage == CoverageIncomplete or coverage == CoverageMissing or coverage == CoverageReviewAssessed
pure def replayKeepsPool(cat: Category, snapshot: Supersession): bool =
  snapshot.preserveHeld and cat == MergedWork and exactSourceUnassessed(snapshot.coverage) and not(snapshot.explicitSupersession)
pure def inWindow(at: int, snapshot: Supersession): bool = at >= snapshot.windowFrom and at < snapshot.windowTo
pure def coverageAllowsZero(snapshot: Supersession): bool =
  snapshot.coverage == CoverageNotApplicable or snapshot.coverage == CoverageAssessed or
  snapshot.coverage == CoverageRatified or snapshot.coverage == CoverageLegacy or
  snapshot.coverage == CoverageReverted or snapshot.ownRecordAbsorbs or snapshot.explicitSupersession
pure def omissionAgrees(at: int, snapshot: Supersession): bool =
  if (snapshot.review == OmittedBeforePolicy) snapshot.policyFrom >= P::september2026Start and at < snapshot.policyFrom
  else if (snapshot.review == OmittedOutsideWindow) not(inWindow(at, snapshot))
  else true
pure def supersedingDecision(snapshot: Supersession, prior: Revision): Decision =
  if (snapshot.decision.basis == NoBasis) noDecision else { ...snapshot.decision, delta: 0 - prior.amount }
pure def snapshotMayZero(cat: Category, inside: bool, snapshot: Supersession): bool =
  cat != PayoutReceived and cat != Penalty and snapshot.snapshotDigest != "" and snapshot.windowFrom < snapshot.windowTo and
  snapshot.projectCollected and not(snapshot.heldPool) and
  (snapshot.review == NotOmitted or (cat == Review and snapshot.review == AdverseExclusion)) and
  (inside or (cat == Review and snapshot.review == AdverseExclusion) or (cat == MergedWork and snapshot.explicitSupersession)) and
  (snapshot.explicitSupersession implies (cat == MergedWork and snapshot.decision.basis == Superseded and snapshot.decision.valued)) and
  (cat == TraceDoubling implies snapshot.decision.basis == NoBasis) and
  not(replayKeepsPool(cat, snapshot)) and
  (coverageAllowsZero(snapshot) or (cat == Review and snapshot.coverage == CoverageReviewAssessed))
pure def canZeroSuperseded(l: Ledger, k: AwardKey, snapshot: Supersession): bool =
  val prior = latest(l, k)
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  validKey(k) and prior.amount > 0 and not(batchOwned(l, k)) and not(snapshot.supplied.includes(k)) and
  snapshotMayZero(k.category, inWindow(prior.occurredAt, snapshot), snapshot) and
  (snapshot.decision.basis == NoBasis implies snapshot.decision == noDecision) and
  (snapshot.decision.basis != NoBasis implies (snapshot.decision.basis == Superseded and snapshot.decision.source != "" and
    snapshot.decision.reason != "" and snapshot.decision.effectiveAt <= l.now)) and
  not(isFrozen(l, k.project, P::periodOf(prior.occurredAt)))
pure def zeroSuperseded(l: Ledger, k: AwardKey, snapshot: Supersession): Ledger =
  val prior = latest(l, k)
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: k, amount: 0, priorAmount: prior.amount,
    occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: snapshot.snapshotDigest,
    provisional: prior.provisional, decision: supersedingDecision(snapshot, prior), recipients: prior.recipients,
    completeLines: prior.completeLines, shares: A::allocatePoints(0, prior.recipients) }, l)
pure def lawPolicyOmissionNeverZeroes(cat: Category, inside: bool, snapshot: Supersession): bool =
  (snapshot.review == OmittedBeforePolicy or snapshot.review == OmittedOutsideWindow) implies
    not(snapshotMayZero(cat, inside, snapshot))
pure def lawMissingValuationNeverZeroes(cat: Category, inside: bool, snapshot: Supersession): bool =
  ((snapshot.coverage == CoverageAbsent or snapshot.coverage == CoverageMissing) and
    not(snapshot.ownRecordAbsorbs) and not(snapshot.explicitSupersession)) implies not(snapshotMayZero(cat, inside, snapshot))
pure def lawHeldImplementationReviewOnlyZeroesReviews(cat: Category, inside: bool, snapshot: Supersession): bool =
  (snapshot.coverage == CoverageReviewAssessed and cat != Review and
    not(snapshot.ownRecordAbsorbs) and not(snapshot.explicitSupersession)) implies not(snapshotMayZero(cat, inside, snapshot))
pure def jointStands(coverage: SourceCoverage, decidedByRecord: bool): bool =
  (coverage == CoverageStale or coverage == CoverageIncomplete) and decidedByRecord
pure def lawStaleJointNeverZeroes(cat: Category, inside: bool, snapshot: Supersession): bool =
  ((snapshot.coverage == CoverageStale or snapshot.coverage == CoverageIncomplete) and not(snapshot.ownRecordAbsorbs) and
    not(snapshot.explicitSupersession)) implies not(snapshotMayZero(cat, inside, snapshot))
pure def lawOnlyUnassessedJointStands(coverage: SourceCoverage, decidedByRecord: bool): bool =
  jointStands(coverage, decidedByRecord) implies (decidedByRecord and exactSourceUnassessed(coverage))
pure def lawReplayKeepsUnassessedMergePool(inside: bool, snapshot: Supersession): bool =
  (snapshot.preserveHeld and exactSourceUnassessed(snapshot.coverage) and not(snapshot.explicitSupersession)) implies not(snapshotMayZero(MergedWork, inside, snapshot))
pure val verifiedAllocationReason =
  "Verified primary-commit changed lines reallocate this unchanged historical implementation Points pool; its value and occurrence date are preserved."
pure def carriesVerifiedAllocation(l: Ledger, k: AwardKey): bool =
  l.revisions.some(r => r.key == k and isLatest(l, r) and r.decision.reason == verifiedAllocationReason)
pure def snapshotMayReallocate(l: Ledger, k: AwardKey, preserveHeld: bool): bool =
  not(preserveHeld) and not(carriesVerifiedAllocation(l, k))
pure def sometimesHeldImplementationReviewZeroed(l: Ledger): bool =
  l.revisions.some(r => r.key.category == Review and r.amount == 0 and r.previous > 0 and r.sourceDigest == "s3")
pure def sometimesSupersededZeroed(l: Ledger): bool =
  l.revisions.some(r => r.amount == 0 and r.previous > 0 and r.decision.basis == Superseded)
pure def sometimesReviewSupersededZeroed(l: Ledger): bool =
  l.revisions.some(r => r.key.category == Review and r.amount == 0 and r.previous > 0 and r.sourceDigest == "s1")
pure def sometimesJointAbsorbedOwnRecord(l: Ledger): bool =
  l.units.units.some(u => u.superseded and unitCredited(l, u.id) and latest(l, unitKey(u.project, u.id)).amount == 0) and
  l.revisions.some(r => r.key.category == MergedWork and r.amount > 0 and isLatest(l, r))
```

### A later assessment that reaches an October-protected source holds the overlapping work and records each hold

A source is October-protected when the latest revision of one of its
merged-work awards occurred in October 2026 and carries the owner's
original-contributor, reviewed accepted-lines, or duplicate-retirement
decision. A snapshot's exact
reviewed membership (`reviewedImplementationUnits`: per source, each
assessed record digest, work unit and membership group) then holds every
reviewed unit of a group that contains a protected source, and the sources
of those units. Where the snapshot has no exact membership for the
protected source's assessed record, every source assessed under that record
digest, and every merge the snapshot decides by it, is held. A source whose
coverage is missing or legacy-policy with a recorded merge pool is held as
well. The snapshot applier never credits, rescores or reallocates a held
source's merge award again from the snapshot, and never zeroes it by
omission (`heldPool` above). This machine states `octoberProtected` and
`implementationPoolHeld` as predicates and its crediting transitions take
no hold input, so building `protectedSources` from `octoberProtected` and
leaving a held pool out of crediting is an adapter obligation, not a guard
this machine proves; an independent reviewed
unit of a held source may still score when its completion has no positive
ordinary prior pool (development `applyPointsSnapshot`
`holdsImplementation`). The adapter appends one hold record, with its
reason, for each held source or unit; a hold appends no revision.

```quint
pure val octoberOriginalContributorReason =
  "The verified original contributor receives the full October 2026 replacement PR implementation Points. The pool value and occurrence date are preserved."
pure val octoberReviewedAcceptedLinesReason =
  "Owner-reviewed accepted lines determine the recipients' shares of this October 2026 implementation Points pool. The pool value and occurrence date are preserved."
pure val octoberDuplicateRetirementReason = "Owner-reviewed duplicate accepted work already rewarded by earlier sources."
pure def octoberProtectionReason(reason: str): bool =
  reason == octoberOriginalContributorReason or reason == octoberReviewedAcceptedLinesReason or reason == octoberDuplicateRetirementReason
pure def octoberProtected(l: Ledger, source: int): bool =
  l.revisions.some(r => isLatest(l, r) and r.key.category == MergedWork and P::periodOf(r.occurredAt) == P::october2026 and
    octoberProtectionReason(r.decision.reason) and
    unitOf(l, r.key.workUnit).sources.contains(source))
type ReviewedUnit = { source: int, recordDigest: str, workUnit: int, groupId: str }
type AssessedSource = { source: int, recordDigest: str }
type DecidedMerge = { source: int, recordDigest: str, workUnit: int }
type JointHoldInput = { protectedSources: List[int], reviewed: List[ReviewedUnit], assessed: List[AssessedSource],
  decided: List[DecidedMerge], fallbackHeld: List[int] }
type JointHoldReason = HeldProtectedSource | HeldSharedRecord | HeldReviewedGroup | HeldUnassessedPool
pure def protectedGroups(h: JointHoldInput): List[str] =
  h.reviewed.select(u => h.protectedSources.includes(u.source)).listMap(u => u.groupId)
pure def protectedMemberships(h: JointHoldInput): List[AssessedSource] =
  h.reviewed.select(u => h.protectedSources.includes(u.source)).listMap(u => { source: u.source, recordDigest: u.recordDigest })
pure def heldRecords(h: JointHoldInput): List[str] =
  val memberships = protectedMemberships(h)
  h.assessed.select(a => h.protectedSources.includes(a.source) and not(memberships.includes(a))).listMap(a => a.recordDigest)
pure def sharedRecordHeld(h: JointHoldInput, source: int): bool =
  val records = heldRecords(h)
  h.assessed.some(a => a.source == source and records.includes(a.recordDigest)) or
  h.decided.some(d => d.source == source and records.includes(d.recordDigest))
pure def reviewedUnitHeld(h: JointHoldInput, recordDigest: str, workUnit: int): bool =
  val groups = protectedGroups(h)
  h.reviewed.some(u => u.recordDigest == recordDigest and u.workUnit == workUnit and groups.includes(u.groupId))
pure def reviewedSourceHeld(h: JointHoldInput, source: int): bool =
  val groups = protectedGroups(h)
  h.reviewed.some(u => u.source == source and groups.includes(u.groupId)) or
  h.decided.some(d => d.source == source and reviewedUnitHeld(h, d.recordDigest, d.workUnit))
pure def knownReviewedUnit(h: JointHoldInput, recordDigest: str, workUnit: int): bool =
  h.reviewed.some(u => u.recordDigest == recordDigest and u.workUnit == workUnit)
pure def unassessedSourceHeld(h: JointHoldInput, source: int): bool =
  h.protectedSources.includes(source) or sharedRecordHeld(h, source) or h.fallbackHeld.includes(source)
pure def implementationPoolHeld(h: JointHoldInput, source: int, recordDigest: str, workUnit: int, priorOrdinaryPool: bool): bool =
  unassessedSourceHeld(h, source) or reviewedUnitHeld(h, recordDigest, workUnit) or
  (reviewedSourceHeld(h, source) and (not(knownReviewedUnit(h, recordDigest, workUnit)) or priorOrdinaryPool))
pure def jointHoldReason(h: JointHoldInput, source: int): JointHoldReason =
  if (h.protectedSources.includes(source)) HeldProtectedSource
  else if (sharedRecordHeld(h, source)) HeldSharedRecord
  else if (h.fallbackHeld.includes(source)) HeldUnassessedPool
  else HeldReviewedGroup
pure val protectedUnit: ReviewedUnit = { source: 1, recordDigest: "r1", workUnit: 1, groupId: "g1" }
pure val holdSample: JointHoldInput = { protectedSources: List(1),
  reviewed: List(protectedUnit, { ...protectedUnit, source: 2, workUnit: 2 }, { source: 3, recordDigest: "r1", workUnit: 3, groupId: "g2" }),
  assessed: List({ source: 1, recordDigest: "r1" }, { source: 3, recordDigest: "r1" }), decided: List(), fallbackHeld: List() }
pure def lawProtectedGroupHeld(priorOrdinaryPool: bool): bool =
  implementationPoolHeld(holdSample, 2, "r1", 2, priorOrdinaryPool) and implementationPoolHeld(holdSample, 1, "r1", 1, priorOrdinaryPool)
pure def lawIndependentReviewedUnitScores(priorOrdinaryPool: bool): bool =
  not(implementationPoolHeld(holdSample, 3, "r1", 3, priorOrdinaryPool))
pure def lawWithoutMembershipTheRecordIsHeld(priorOrdinaryPool: bool): bool =
  implementationPoolHeld({ ...holdSample, reviewed: List() }, 3, "r1", 3, priorOrdinaryPool) and
  jointHoldReason({ ...holdSample, reviewed: List() }, 3) == HeldSharedRecord
pure def lawNothingProtectedHoldsNothing(source: int, priorOrdinaryPool: bool): bool =
  not(implementationPoolHeld({ ...holdSample, protectedSources: List() }, source, "r1", source, priorOrdinaryPool))
pure val priorOrdinaryPoolValues = Set(true, false)
```

### An owner-reviewed duplicate retirement zeroes the October pool it covers

The [reviewed historical runner](./reviewedHistory.md) zeroes a source's
October implementation pool when every claim is already covered by an
earlier accepted source, with the decision `owner_duplicate_<dossier digest>`
and the v2 score, only inside a reviewed packet the run admits: one that
previews for a preview run, one that applies for an apply run
(`reconstructHistoricalPoints` refuses the whole packet otherwise). The
retired source is one of the unit's sources. The pool must be positive and in October
2026. A frozen reward period refuses it.

```quint
pure def canRetireDuplicate(l: Ledger, project: str, unit: int, retirement: RH::Retirement, packetRun: RH::PacketRun,
    reason: str, digest: str): bool =
  val prior = latest(l, unitKey(project, unit))
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  project != "" and unit > 0 and prior.amount > 0 and P::periodOf(prior.occurredAt) == P::october2026 and
  unitOf(l, unit).sources.contains(retirement.source) and RH::retirementApplies(retirement) and RH::packetAdmits(packetRun) and
  reason != "" and digest != "" and not(isFrozen(l, project, P::periodOf(prior.occurredAt)))
pure def retireDuplicate(l: Ledger, project: str, unit: int, retirement: RH::Retirement, packetRun: RH::PacketRun,
    reason: str, digest: str): Ledger =
  val prior = latest(l, unitKey(project, unit))
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: unitKey(project, unit), amount: 0,
    priorAmount: prior.amount, occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: digest,
    decision: { basis: DuplicateRetirement, effectiveAt: l.now, reason: reason, delta: 0 - prior.amount, source: digest,
      valued: false },
    recipients: prior.recipients, completeLines: prior.completeLines, shares: A::allocatePoints(0, prior.recipients) }, l)
pure def sometimesDuplicateRetired(l: Ledger): bool = l.revisions.some(r => r.decision.basis == DuplicateRetirement)
```

### An owner-reviewed recipient correction redivides the October pool it covers

The [reviewed historical runner](./reviewedHistory.md) redivides a source's
October implementation pool, unchanged since the owner's review, between the
reviewed recipients by their reviewed weights. The pool keeps its total; the
revision is recorded under the v2 score with the decision
`owner_october_<dossier digest>` and the reviewed accepted-lines reason, only
inside a
reviewed packet the run admits: one that previews for a preview run, one
that applies for an apply run. A frozen reward period refuses it.

```quint
pure def canCorrectRecipients(l: Ledger, project: str, unit: int, correction: RH::RecipientCorrection,
    packetRun: RH::PacketRun, reason: str, digest: str): bool =
  val prior = latest(l, unitKey(project, unit))
  prior.id > 0 and prior.id < l.nextId and prior.recordedAt <= l.now and prior.occurredAt >= 0 and prior.occurredAt <= l.now and
  project != "" and unit > 0 and prior.amount >= 10 and prior.amount <= P::maxSafe and correction.pool == prior.amount and
  P::periodOf(prior.occurredAt) == P::october2026 and RH::recipientCorrectionApplies(correction) and
  RH::packetAdmits(packetRun) and A::canWriteAllocation(prior.amount, correction.recipients, true, false) and
  reason == octoberReviewedAcceptedLinesReason and digest != "" and not(isFrozen(l, project, P::periodOf(prior.occurredAt)))
pure def correctRecipients(l: Ledger, project: str, unit: int, correction: RH::RecipientCorrection,
    packetRun: RH::PacketRun, reason: str, digest: str): Ledger =
  val prior = latest(l, unitKey(project, unit))
  appendRevision({ ...noRevision, id: l.nextId, previous: prior.id, key: unitKey(project, unit), amount: prior.amount,
    priorAmount: prior.amount, occurredAt: prior.occurredAt, recordedAt: l.now, rule: ScoreV2, sourceDigest: digest,
    decision: { basis: Reallocation, effectiveAt: l.now, reason: reason, delta: 0, source: digest, valued: false },
    recipients: correction.recipients, completeLines: true,
    shares: RH::correctedShares(correction) }, l)
pure def sometimesOwnerCorrected(l: Ledger): bool =
  l.revisions.some(r => r.key.category == MergedWork and r.rule == ScoreV2 and r.decision.basis == Reallocation)
```

### Payout recognition is appended once per recipient, project and cycle

The [payout recognition record](./payoutRecognition.md) is the only producer.
It supplies the verified paid cycle, or a finalized ordinary monthly vault
payment; the work unit and source are the month (a cycle is a month).
Recognition is appended once per project, month and actor over every earlier
payout revision, whichever source and network supplied it, and is never
withdrawn. Recognition never counts as accepted work. An actor number is the
interned code-unit rank of a GitHub node ID (see [allocation](./allocation.md)),
so the model compares node IDs: development keys the check on the numeric
GitHub ID decoded from any node-ID spelling (`githubUserIdFromNodeId`), and
treating two spellings of one numeric ID as one actor is the adapter's
obligation, which this model does not express.

```quint
pure def recognitionKey(paid: PR::PaidRecipient): AwardKey =
  { project: paid.project, actor: paid.actor, category: PayoutReceived, source: paid.cycle, workUnit: paid.cycle }
pure def recognizedIn(l: Ledger, project: str, month: int, actor: int): bool =
  l.revisions.some(r => r.key.category == PayoutReceived and r.key.project == project and r.key.source == month and
    r.key.actor == actor)
pure def canRecognize(l: Ledger, paid: PR::PaidRecipient): bool =
  PR::eligible(paid) and paid.settledAt <= l.now and not(recognizedIn(l, paid.project, paid.cycle, paid.actor))
pure def recognize(l: Ledger, paid: PR::PaidRecipient): Ledger =
  appendRevision({ ...noRevision, id: l.nextId, key: recognitionKey(paid), amount: PR::recognitionAmount(paid),
    occurredAt: paid.settledAt, recordedAt: l.now, rule: VerifiedPayoutV1, sourceDigest: paid.settlementDigest }, l)
pure def vaultKey(v: PR::VaultPayment): AwardKey =
  { project: v.project, actor: v.actor, category: PayoutReceived, source: v.month, workUnit: v.month }
pure def canRecognizeVaultPayment(l: Ledger, v: PR::VaultPayment): bool =
  PR::vaultEligible(v) and v.indexedAt <= l.now and not(recognizedIn(l, v.project, v.month, v.actor))
pure def recognizeVaultPayment(l: Ledger, v: PR::VaultPayment): Ledger =
  appendRevision({ ...noRevision, id: l.nextId, key: vaultKey(v), amount: PR::vaultRecognitionAmount(v),
    occurredAt: v.indexedAt, recordedAt: l.now, rule: VerifiedPayoutV1, sourceDigest: v.digest }, l)
pure def alwaysRecognizedOncePerMonth(l: Ledger): bool = l.revisions.every(r => r.key.category == PayoutReceived implies
  l.revisions.select(o => o.key.category == PayoutReceived and o.key.project == r.key.project and
    o.key.source == r.key.source and o.key.actor == r.key.actor).length() == 1)
```

### A frozen reward period, a removed PR and a ban never rewrite recorded Points

Monthly settlement supplies the freeze when the month's allocation is
frozen, reserved or completed, or an approved, funded, scheduled or paid
obligation exists. A freeze is never lifted, and it also freezes the
project's accepted units of that month. A removal or ban observation records
the fact and appends no revision. A removed PR has no value coverage, so a
snapshot that omits it never zeroes its award; recording a snapshot's
coverage digests appends nothing either.

```quint
pure def canFreeze(l: Ledger, f: P::FreezeEvidence): bool = P::freezes(f) and not(isFrozen(l, f.project, f.period))
pure def freeze(l: Ledger, f: P::FreezeEvidence): Ledger =
  { ...l, frozen: l.frozen.append({ project: f.project, period: f.period }),
    units: { ...l.units, units: l.units.units.listMap(u =>
      if (W::live(u) and u.accepted and u.project == f.project and u.acceptedPeriod == f.period) { ...u, frozen: true } else u) } }
pure def canObserveRemoved(l: Ledger, source: int): bool = source > 0 and not(l.removedSources.contains(source))
pure def observeRemoved(l: Ledger, source: int): Ledger = { ...l, removedSources: l.removedSources.union(Set(source)) }
pure def canObserveBan(l: Ledger, actor: int): bool = actor > 0 and not(l.bannedActors.contains(actor))
pure def observeBan(l: Ledger, actor: int): Ledger = { ...l, bannedActors: l.bannedActors.union(Set(actor)) }
pure def canRecordSnapshotCoverage(l: Ledger, snapshotDigest: str): bool =
  snapshotDigest != "" and not(l.coverage.contains(snapshotDigest))
pure def recordSnapshotCoverage(l: Ledger, snapshotDigest: str): Ledger =
  { ...l, coverage: l.coverage.union(Set(snapshotDigest)) }
pure def canAdvance(l: Ledger, at: int): bool = at > l.now and at <= P::maxSafe
pure def advance(l: Ledger, at: int): Ledger = { ...l, now: at }
```

### History is append-only, chained and never moves an occurrence time

Each appended revision names the previous latest revision of its key, keeps
that revision's occurrence time and records no earlier than it. A frozen
reward period keeps every accepted-work amount and share it had.
Observations of removal and bans and unit transitions change no revision.

```quint
pure def stepAppendOnly(before: Ledger, after: Ledger): bool =
  after.revisions.length() >= before.revisions.length() and
  before.revisions.every(r => after.revisions.includes(r)) and after.now >= before.now and
  before.frozen.every(f => after.frozen.includes(f)) and
  before.removedSources.subseteq(after.removedSources) and before.bannedActors.subseteq(after.bannedActors) and
  before.admitted.every(m => after.admitted.includes(m)) and before.coverage.subseteq(after.coverage)
pure def chainsTo(before: Ledger, r: Revision): bool =
  val prior = latest(before, r.key)
  r.id == before.nextId and r.previous == prior.id and r.priorAmount == prior.amount and
  (prior.id > 0 implies (r.occurredAt == prior.occurredAt and r.recordedAt >= prior.recordedAt))
pure def frozenKeeps(before: Ledger, r: Revision): bool =
  (isFrozen(before, r.key.project, P::periodOf(r.occurredAt)) and r.key.category != Penalty and r.previous > 0)
    implies (r.amount == r.priorAmount and (r.key.category == MergedWork implies r.shares == latest(before, r.key).shares))
pure def stepChained(before: Ledger, after: Ledger): bool =
  after.revisions.length() == before.revisions.length() or
  (after.revisions.length() == before.revisions.length() + 1 and chainsTo(before, lastRevision(after)))
pure def stepFrozenAcceptedWorkUnchanged(before: Ledger, after: Ledger): bool =
  after.revisions.length() == before.revisions.length() or frozenKeeps(before, lastRevision(after))
pure def stepObservationsAppendNothing(before: Ledger, via: str, after: Ledger): bool =
  (via == "observeRemoved" or via == "observeBan" or via == "freeze" or via == "advance" or via == "formUnit" or
   via == "recordPromotion" or via == "holdPromotion" or via == "acceptUnit" or via == "admitManifest" or
   via == "recordSnapshotCoverage") implies
    after.revisions == before.revisions
pure def alwaysFrozenPeriodsValid(l: Ledger): bool = l.frozen.every(f => f.project != "" and f.period >= 0)
```

### A batch records the collection mode that produced it, and payout readers take only strict batches

Operator decision, 12 December 2026: month-end stays strict. Every imported
batch records the mode of the collection that produced it, `strict`, `full`
or `delta` (`points_batches.collection_mode`). The mode travels with the data
(operator decision, 12 December 2026): the import takes it from the
`source.collectionMode` label of the snapshot it imports, and a snapshot with
no label is `strict`, since only collectors from before modes existed write
one. The import never reads `SLOP_COLLECTION_MODE`, which tells a collector
what to do, not what a finished snapshot is. The import's optional `--mode`
flag may name `strict`, `full` or `delta` only to confirm the label: a named
mode that differs from the label, or any other value, is refused (operator
decision, 12 December 2026). A batch recorded before modes existed
is `strict`. A recorded
batch keeps its mode, and a payout-recognition repair batch takes the mode
of the batch it extends. A reviewed correction import takes the mode of the
newest stored batch (operator decision, 12 December 2026), `strict` when no
batch is stored, so a correction applied over a `full` or `delta` head is
never recorded as strict and reaches a payout only with the next strict
collection. Every reader that feeds money or a payout decision
takes the newest `strict` batch and only the revisions inside that batch's
prefix: the closeout and October guards and the closeout ledger. A newer
`full` or `delta` batch and the revisions it appended never reach them.
Operator decision, 20 December 2026: the closed-month ledger is an exception.
Operator decision, 21 December 2026 (Drew): so is every finished split-prize
window, event pool windows included, which reads exactly as the closed-month
ledger does. Each takes the newest batch of any mode once a full read made
after the month or window ended stands behind it
("A full snapshot records which repositories it read in full"), and the newest
`strict` batch otherwise. The site's display readers keep the newest batch of
any mode.

```quint
type BatchMode = StrictBatch | FullBatch | DeltaBatch
pure def payoutReadable(mode: BatchMode): bool = mode == StrictBatch
pure def lawOnlyStrictBatchesFeedPayouts(mode: BatchMode): bool = payoutReadable(mode) == (mode == StrictBatch)
pure def lawDeltaBatchNeverFeedsAPayout(mode: BatchMode): bool = (mode == DeltaBatch or mode == FullBatch) implies not(payoutReadable(mode))
pure def importAccepted(label: BatchMode, named: bool, namedMode: BatchMode): bool =
  not(named) or namedMode == label
pure def lawNamedModeMustMatchTheLabel(label: BatchMode, namedMode: BatchMode): bool =
  importAccepted(label, true, namedMode) == (namedMode == label)
pure def lawUnnamedImportTakesTheLabel(label: BatchMode, namedMode: BatchMode): bool = importAccepted(label, false, namedMode)
```

### Only a strict snapshot records repository coverage; a full or delta snapshot records one marker

Operator decision, 12 December 2026: the journal's coverage list says which
repositories were read over which interval, and a closed month, a closeout
and a complete prize or event window are only as good as that reading. A
snapshot a `strict` collection produced adds one range for each of its
repositories, exactly as before modes existed, so a history of strict
snapshots alone is the same journal, byte for byte. A snapshot a `full` or
`delta` collection produced adds no repository range. It adds one
entry whose repository is the marker `_collection/full` or
`_collection/delta`, with the snapshot's window and digest. The marker
records that the snapshot was applied, so it is never applied twice. It is the
only growth of the list a `delta` run causes; a `full` run also adds the
entries of the next rule. No registered
repository can carry a marker's name, because a GitHub owner name never
starts with an underscore, and every reader that decides whether a
repository is covered leaves the markers out. Days that only non-strict
runs read are therefore not covered: a strict batch whose own window starts
after those days does not complete the month, however many full or delta
batches came before it.

Operator decision, 12 December 2026: a strict range also stops counting
once a full or delta snapshot has read the same days after it. Between two
strict runs the non-strict runs append revisions for those days, and a later
strict snapshot re-scores only its own window, so the earlier strict range
no longer says the journal holds a strict reading of them. In a batch's own
coverage list a strict range therefore counts toward a period only when it
stands after the last marker whose window overlaps that period. "After" is
the position in that batch's stored list, which is the order snapshots were
applied in: the journal only appends to the list, and a stored batch row,
its coverage included, can never be replaced, so no later import can
reorder it. A marker recorded after a strict batch is in a later batch's
list, not in that batch's, and cannot un-cover it. With no marker
overlapping the period, a history of strict snapshots or markers that never
touch it, coverage is as it was, ranges chaining one into the next. The
closed-month ledger, a complete prize or event window, the closeout ledger
and the closeout guard all apply it.

```quint
pure def rangeCounts(rangeAt: int, lastOverlappingMarkerAt: int): bool = rangeAt > lastOverlappingMarkerAt
pure def lawRangeBeforeAnOverlappingMarkerNeverCounts(rangeAt: int, markerAt: int): bool =
  rangeAt < markerAt implies not(rangeCounts(rangeAt, markerAt))
pure def lawNoOverlappingMarkerCountsEveryRange(rangeAt: int): bool =
  rangeAt >= 0 implies rangeCounts(rangeAt, -1)
pure val rangeAtValues = Set(0, 1, 5)
pure val markerAtValues = Set(-1, 0, 3, 9)
pure val fullCollectionMarker = "_collection/full"
pure val deltaCollectionMarker = "_collection/delta"
pure def collectionMarker(mode: BatchMode): str =
  if (mode == FullBatch) fullCollectionMarker else if (mode == DeltaBatch) deltaCollectionMarker else ""
pure def coverageRepositories(mode: BatchMode, repositories: List[str]): List[str] =
  if (mode == StrictBatch) repositories else List(collectionMarker(mode))
pure def coverageCounts(repository: str): bool =
  repository != fullCollectionMarker and repository != deltaCollectionMarker
pure val coverageSample: List[str] = List("acme/widgets", "acme/gears", "acme/legacy-widgets")
pure def lawStrictSnapshotCoversItsRepositories(mode: BatchMode): bool =
  mode == StrictBatch implies
    (coverageRepositories(mode, coverageSample) == coverageSample and coverageSample.every(r => coverageCounts(r)))
pure def lawNonStrictSnapshotCoversNoRepository(mode: BatchMode): bool =
  mode != StrictBatch implies
    (coverageRepositories(mode, coverageSample).length() == 1 and
     coverageRepositories(mode, coverageSample).every(r => not(coverageCounts(r))))
```

### A full snapshot records which repositories it read in full

Operator decision, 20 December 2026: after its marker, a `full` snapshot adds
one entry for each repository it collected, named `_full.` followed
by the repository, with the snapshot's window and digest. Only the closed-month
ledger and a prize window read these entries (spec/settlement/monthly.md, "A
month is proposed only from a full read made after it ended, or from a strict
batch"; spec/settlement/prizePots.md, "A list is written only once the window
is over and its data is complete"); no other reader counts them, because a GitHub owner name never starts with an underscore. An
entry stands for a whole month when its window starts no later than the
month's first counted moment and ends no earlier than the month's end, so it
was read after the month ended. It stops standing when a later `full` snapshot
read days of the month without that repository. A later `delta` never undoes
it: a delta reads again whatever changed or was left out since its own base, and
its batch carries its own list of what is still left out.

```quint
pure val fullReadPrefix = "_full."
pure def recordsFullReads(mode: BatchMode): bool = mode == FullBatch
pure def lawOnlyAFullSnapshotRecordsFullReads(mode: BatchMode): bool = recordsFullReads(mode) == (mode == FullBatch)
pure def fullReadStands(startsBy: bool, endsAfter: bool, laterFullWithoutIt: bool): bool =
  startsBy and endsAfter and not(laterFullWithoutIt)
pure def lawAReadBeforeTheMonthEndedNeverStands(startsBy: bool, laterFullWithoutIt: bool): bool =
  not(fullReadStands(startsBy, false, laterFullWithoutIt))
pure def lawALaterFullReadWithoutTheRepositoryUndoesIt(startsBy: bool, endsAfter: bool): bool =
  not(fullReadStands(startsBy, endsAfter, true))
```

### An import stages only the revisions after a stored batch whose revisions are an exact prefix of the journal

Operator decision, 12 December 2026: a journal import may stage only the
revisions after the newest stored batch, naming that batch
(`points_batches.extends_digest`), when the stored revisions are an exact
prefix of the journal. The database proves the prefix itself, in the
statement that activates the batch: the batch it extends holds every stored
revision, and a fingerprint of the stored revision ids, by position, equals
the fingerprint of the journal's first revisions. Otherwise, or when
`journal import --full` asks for it, the import stages every revision as
before, and that path is unchanged; a journal whose first revisions differ
from the stored ones is refused on both paths and the stored ledger stays as
it was. Staging rows left by an earlier attempt
never change what is applied. The ledger is identical either way: the
stored revisions followed by the journal's later revisions are the journal.
After either path the import reads back the batch, and a batch already
recorded under another collection mode refuses the import. The prefix
check lives only in the importer's activating statement, not in the
database trigger, so any other writer of an extending batch must repeat it.
Operator decision, 12 December 2026: every attempt first reads whether the
batch is already recorded, and then only clears its staging rows instead of
staging again; and a database that does not yet have the
`extends_digest` column stages every revision instead of failing.

```quint
pure def extendsBy(stored: List[str], journal: List[str], added: List[str]): bool = stored.concat(added) == journal
pure def stagedRevisions(stored: List[str], journal: List[str], added: List[str]): List[str] =
  if (extendsBy(stored, journal, added)) added else journal
pure def importedLedger(stored: List[str], journal: List[str], added: List[str]): List[str] =
  if (extendsBy(stored, journal, added)) stored.concat(stagedRevisions(stored, journal, added)) else stored
pure def lawSuffixImportLeavesTheJournal(stored: List[str], journal: List[str], added: List[str]): bool =
  extendsBy(stored, journal, added) implies importedLedger(stored, journal, added) == journal
pure def lawNoPrefixStagesEveryRevision(stored: List[str], journal: List[str], added: List[str]): bool =
  not(extendsBy(stored, journal, added)) implies stagedRevisions(stored, journal, added) == journal
pure def lawNoPrefixLeavesTheStoredLedger(stored: List[str], journal: List[str], added: List[str]): bool =
  not(extendsBy(stored, journal, added)) implies importedLedger(stored, journal, added) == stored
```

### Public totals are views of the latest revisions, with penalties bounded by the month's credit

A merged-work revision credits each recipient its share. The earned awards
of an actor are counted once per group of project, category, month of the
award for a value-decided key, and canonical review for a non-provisional
review or else work unit: the group keeps the highest amount, then the
earlier occurrence, then the smaller source, then the key recorded first. A
review is not counted when the same actor holds a positive evaluated award
for the same review. Recorded penalty amounts, already the debits applied
against the month's counted credit, add by signed sum. An actor whose only
awards are value-decided zeros is still a member, with total zero. The
counted credit of a month bounds penalties; reward weights keep their own
accepted-work credit and requests.

```quint
pure def isLatest(l: Ledger, r: Revision): bool = latest(l, r.key).id == r.id
pure def shareOf(shares: List[A::PointShare], actor: int): int =
  shares.foldl(0, (acc, s) => if (s.actor == actor) acc + s.points else acc)
pure def actorAmount(r: Revision, actor: int): int =
  if (r.key.category == MergedWork) shareOf(r.shares, actor) else if (r.key.actor == actor) r.amount else 0
pure def involves(r: Revision, actor: int): bool =
  if (r.key.category == MergedWork) r.shares.some(x => x.actor == actor) else r.key.actor == actor
pure def valueMonth(r: Revision): int = if (r.decision.valued) P::periodOf(r.occurredAt) else -1
pure def groupUnit(r: Revision): int = if (r.key.category == Review and not(r.provisional)) r.key.source else r.key.workUnit
pure def sameGroup(here: Revision, there: Revision): bool =
  here.key.project == there.key.project and here.key.category == there.key.category and valueMonth(here) == valueMonth(there) and
  groupUnit(here) == groupUnit(there)
pure def firstIdOf(l: Ledger, k: AwardKey): int = l.revisions.foldl(0, (acc, x) => if (acc == 0 and x.key == k) x.id else acc)
pure def suppressedReview(l: Ledger, r: Revision, actor: int): bool =
  r.key.category == Review and l.revisions.some(o => o.key.category == Evaluated and o.key.actor == actor and o.amount > 0 and
    o.key.source == r.key.source and isLatest(l, o))
pure def earned(l: Ledger, r: Revision, actor: int): bool =
  r.key.category != Penalty and actorAmount(r, actor) > 0 and isLatest(l, r) and not(suppressedReview(l, r, actor))
pure def beats(l: Ledger, o: Revision, r: Revision, actor: int): bool =
  val a = actorAmount(o, actor)
  val b = actorAmount(r, actor)
  a > b or (a == b and (o.occurredAt < r.occurredAt or (o.occurredAt == r.occurredAt and
    (o.key.source < r.key.source or (o.key.source == r.key.source and firstIdOf(l, o.key) < firstIdOf(l, r.key))))))
pure def counted(l: Ledger, r: Revision, actor: int): bool =
  earned(l, r, actor) and not(l.revisions.some(o => o.id != r.id and sameGroup(o, r) and earned(l, o, actor) and beats(l, o, r, actor)))
pure def acceptedWorkCredit(l: Ledger, project: str, actor: int, period: int): int =
  l.revisions.foldl(0, (acc, r) => if (r.key.project == project and acceptedWork(r.key.category) and
    P::periodOf(r.occurredAt) == period and isLatest(l, r)) acc + actorAmount(r, actor) else acc)
pure def penaltyCredit(l: Ledger, project: str, actor: int, period: int): int =
  l.revisions.foldl(0, (acc, r) => if (r.key.project == project and r.key.category != PayoutReceived and
    P::periodOf(r.occurredAt) == period and counted(l, r, actor)) acc + actorAmount(r, actor) else acc)
pure def penaltyRequested(l: Ledger, project: str, actor: int, period: int): int =
  l.revisions.foldl(0, (acc, r) => if (r.key.project == project and r.key.actor == actor and
    r.key.category == Penalty and P::periodOf(r.occurredAt) == period and isLatest(l, r)) acc + effectiveRequest(r) else acc)
pure def boundedDebit(credit: int, requested: int): int =
  if (credit <= 0) 0 else if (requested < credit) requested else credit
pure def penaltyDebit(l: Ledger, project: str, actor: int, period: int): int =
  boundedDebit(acceptedWorkCredit(l, project, actor, period), penaltyRequested(l, project, actor, period))
pure def appliedDebit(l: Ledger, r: Revision): int = boundedRequest(l, r.key, r.occurredAt, effectiveRequest(r))
pure def isMember(l: Ledger, actor: int): bool =
  l.revisions.some(r => counted(l, r, actor) or (r.decision.valued and r.amount == 0 and involves(r, actor) and isLatest(l, r)))
pure def publicTotal(l: Ledger, actor: int): int =
  l.revisions.foldl(0, (acc, r) => if (r.key.category == Penalty and r.key.actor == actor and isLatest(l, r)) acc + r.amount
    else if (counted(l, r, actor)) acc + actorAmount(r, actor) else acc)
pure def lawDebitBounded(credit: int, requested: int): bool =
  (requested >= 0) implies (boundedDebit(credit, requested) >= 0 and boundedDebit(credit, requested) <= requested and
    (credit > 0 implies boundedDebit(credit, requested) <= credit))
pure def lawLateCreditIsDebited(credit: int, requested: int): bool =
  (requested > 0 and credit >= requested) implies boundedDebit(credit, requested) == requested
```

### Credited, corrected, penalized, recognized and frozen states are reachable

```quint
pure def sometimesUnitCredited(l: Ledger): bool = l.revisions.some(r => r.key.category == MergedWork and r.shares.length() > 1)
pure def sometimesRescored(l: Ledger): bool = l.revisions.some(r => r.key.category == MergedWork and r.decision.basis == Reassessment)
pure def sometimesRatified(l: Ledger): bool = l.revisions.some(r => r.decision.basis == Ratification)
pure def sometimesReallocated(l: Ledger): bool = l.revisions.some(r => r.decision.basis == Reallocation)
pure def sometimesFirstCreditDecided(l: Ledger): bool =
  l.revisions.some(r => r.previous == 0 and ordinaryCategory(r.key.category) and r.decision.basis == Reassessment)
pure def sometimesSourceRescored(l: Ledger): bool = l.revisions.some(r => r.key.category == Review and r.previous > 0)
pure def sometimesPenalized(l: Ledger): bool = l.revisions.some(r => r.key.category == Penalty and r.amount < 0)
pure def sometimesPenaltyExceedsCredit(l: Ledger): bool = l.revisions.some(r => r.key.category == Penalty and isLatest(l, r) and
  r.amount < 0 and 0 - r.amount < effectiveRequest(r))
pure def sometimesPenaltyReversed(l: Ledger): bool = l.revisions.some(r => r.key.category == Penalty and r.reversed and r.previous > 0)
pure def sometimesVaultRecognized(l: Ledger): bool = l.revisions.some(r => r.key.category == PayoutReceived and r.sourceDigest == "vault")
pure def sometimesValueZeroMember(l: Ledger): bool = l.revisions.some(r => isLatest(l, r) and r.decision.valued and r.amount == 0)
pure def sometimesRecognized(l: Ledger): bool = l.revisions.some(r => r.key.category == PayoutReceived)
pure def sometimesEvaluated(l: Ledger): bool = l.revisions.some(r => r.key.category == Evaluated)
pure def sometimesIncidentRecovered(l: Ledger): bool = l.revisions.some(r => r.decision.basis == IncidentRecovery)
pure def sometimesManifestDecided(l: Ledger): bool = l.revisions.some(r => r.decision.basis == ManifestDecision)
pure def sometimesFrozenUnitCredited(l: Ledger): bool = l.revisions.some(r =>
  r.key.category == MergedWork and isFrozen(l, r.key.project, P::periodOf(r.occurredAt)))
pure def sometimesRemovedKeepsCredit(l: Ledger): bool = l.revisions.some(r => l.removedSources.contains(r.key.source) and r.amount > 0)
pure def sometimesBannedKeepsCredit(l: Ledger): bool = l.revisions.some(r => l.bannedActors.contains(r.key.actor) and r.amount > 0)
```

### Simulation samples bind matching and mismatched evidence

These input sets bound simulation only.

```quint
pure val gValues = Set(
  { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion },
  { project: "p", sources: Set(1, 2), commits: Set(11, 12), band: 2, hashesVerified: true, digest: "c", promotion: W::NotPromotion },
  { project: "p", sources: Set(5), commits: Set(11), band: 0, hashesVerified: true, digest: "e",
    promotion: W::PromotionTrees({ base: "t", head: "t", merge: "t" }) })
pure val unitValues = Set(1, 2)
pure val atValues = Set(2432005, 2432119, 2432210)
pure val twoRecipients: List[A::Recipient] = List({ actor: 1, lines: 1 }, { actor: 2, lines: 3 })
pure val cValues = Set(
  { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u1", decision: noDecision },
  { project: "p", unit: 2, recipients: List({ actor: 1, lines: 0 }), completeLines: true, occurredAt: 2432005,
    repositoryCountsFrom: 2432000, projectCollected: true, rule: ValueV1, provisional: true, digest: "u2", decision: noDecision },
  { project: "p", unit: 1, recipients: twoRecipients, completeLines: false, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u3", decision: noDecision },
  { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432110, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u4", decision: noDecision },
  { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u5",
    decision: { basis: Reassessment, effectiveAt: 2432000, reason: "scored", delta: 0, source: "value:u5", valued: true } },
  { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u6",
    decision: { basis: Reassessment, effectiveAt: 2432000, reason: "", delta: 0, source: "value:u6", valued: true } })
pure val sValues = Set({ ...SP::initial, phase: SP::Assessed, project: "p", unit: 1, head: "h", acceptedAt: 2432005, points: 90 },
  { ...SP::initial, phase: SP::Ratified, project: "p", unit: 1, head: "h", acceptedAt: 2432005, points: 30 },
  { ...SP::initial, phase: SP::Provisional, project: "p", unit: 1, head: "h", acceptedAt: 2432005, points: 10 },
  { ...SP::initial, phase: SP::LegacyScored, project: "p", unit: 1, head: "h", acceptedAt: 2432005, legacyPoints: 30, points: 30 })
pure val recipientsValues = Set(List({ actor: 2, lines: 1 }), twoRecipients)
pure val completeLinesValues = Set(true, false)
pure val reasonValues = Set("checked", "")
pure val digestValues = Set("d9")
pure val pullRequestValues = Set("PR_kwDOAAAB")
pure val snapshotDigestValues = Set("r1", "r2", "s1")
pure val decisionValues = Set(noDecision,
  { basis: Reassessment, effectiveAt: 2432000, reason: "scored", delta: 0, source: "value:r2", valued: true },
  { basis: Reassessment, effectiveAt: 2432000, reason: "", delta: 0, source: "value:r2", valued: true })
pure val projectValues = Set("p")
pure val keyReview: AwardKey = { project: "p", actor: 1, category: Review, source: 3, workUnit: 3 }
pure val keyEval: AwardKey = { project: "p", actor: 1, category: Evaluated, source: 4, workUnit: 104 }
pure val keyPenalty: AwardKey = { project: "p", actor: 1, category: Penalty, source: 6, workUnit: 6 }
pure val goodEvidence: SourceEvidence = { source: 3, project: "p", actor: 1, actorKind: HumanActor, accepted: true,
  occurredAt: 2432005, repositoryCountsFrom: 2432000, projectCollected: true, workUnit: 3, digest: "r1" }
pure val aValues = Set(
  { key: keyReview, amount: 30, occurredAt: 2432005, rule: ScoreV2, provisional: false, digest: "r1" },
  { key: keyReview, amount: 60, occurredAt: 2432005, rule: ScoreV2, provisional: false, digest: "r2" },
  { key: { ...keyReview, category: MergedWork }, amount: 30, occurredAt: 2432005, rule: ScoreV2, provisional: false, digest: "r1" })
pure val eValues = Set(goodEvidence, { ...goodEvidence, digest: "r2" }, { ...goodEvidence, actorKind: BotActor },
  { ...goodEvidence, projectCollected: false }, { ...goodEvidence, repositoryCountsFrom: 2432100 })
pure val manifest: E::Manifest = { id: 1, project: "p", actor: 1, actorKind: E::User, source: 4, kind: E::ReviewSource,
  workKey: 104, contentDigest: 0, pullRequest: 5, points: 2, occurredAt: 2432003, capturedAt: 0,
  reviewedAt: 2432004, reviewer: 9, decision: "review", reason: "useful" }
pure val mValues = Set(manifest, { ...manifest, id: 2, source: 1, workKey: 105 }, { ...manifest, id: 3, reviewer: 0, source: 7, workKey: 107 })
pure val kValues = Set(keyEval, keyReview, unitKey("p", 1))
pure val batchValues = Set({ digest: "b1", supplied: List(), listedProjects: Set("p") },
  { digest: "b2", supplied: List(keyReview), listedProjects: Set("p") }, { digest: "b3", supplied: List(), listedProjects: Set("q") })
pure val supersedingSample: Supersession = { snapshotDigest: "s1", windowFrom: 2432000, windowTo: 2432200, policyFrom: 2432000,
  supplied: List(), projectCollected: true, heldPool: false, coverage: CoverageAssessed,
  ownRecordAbsorbs: false, explicitSupersession: false, review: NotOmitted,
  decision: { basis: Superseded, effectiveAt: 2432000, reason: "superseded", delta: 0, source: "value:s1", valued: true },
  preserveHeld: false }
pure val snapshotValues = Set(supersedingSample, { ...supersedingSample, decision: noDecision, coverage: CoverageLegacy },
  { ...supersedingSample, snapshotDigest: "s3", decision: noDecision, coverage: CoverageReviewAssessed },
  { ...supersedingSample, preserveHeld: true, coverage: CoverageMissing, ownRecordAbsorbs: true },
  { ...supersedingSample, coverage: CoverageMissing, ownRecordAbsorbs: true },
  { ...supersedingSample, coverage: CoverageAbsent }, { ...supersedingSample, review: OmittedOutsideWindow },
  { ...supersedingSample, decision: noDecision, coverage: CoverageStale },
  { ...supersedingSample, decision: noDecision, coverage: CoverageIncomplete, ownRecordAbsorbs: true },
  { ...supersedingSample, windowFrom: 2432100, review: AdverseExclusion },
  { ...supersedingSample, windowFrom: 2432100, coverage: CoverageAbsent, explicitSupersession: true })
pure val retirementValues = Set(RH::readyRetirement, { ...RH::readyRetirement, claimedPaths: 2 }, RH::nativeRetirement)
pure val packetRunValues = Set(RH::readyRun, { ...RH::readyRun, candidateMatches: false },
  { ...RH::readyRun, preview: true, qualifiedReplay: false, assessmentCurrent: false, baselineCurrent: false },
  { ...RH::readyRun, qualifiedReplay: false })
pure val ownerCorrection: RH::RecipientCorrection = { ...RH::readyCorrection, pool: 10,
  recipients: List({ actor: 1, lines: 1 }, { actor: 2, lines: 2 }),
  reviewedShares: List({ actor: 1, points: 3 }, { actor: 2, points: 7 }) }
pure val correctionValues = Set(ownerCorrection, { ...ownerCorrection, poolUnchanged: false }, { ...ownerCorrection, pool: 30 })
pure val dValues = Set({ source: 4, points: 0, reviewer: 9, decision: "withdrawn", reason: "duplicate" },
  { source: 4, points: 3, reviewer: 0, decision: "raise", reason: "x" })
pure val pValues = Set(
  { key: keyPenalty, occurredAt: 2432006, repositoryCountsFrom: 2432000, tableVersion: 1, requested: 30, reversed: false,
    digest: "pd", effectiveAt: 2432006, reason: "spam" },
  { key: keyPenalty, occurredAt: 2432006, repositoryCountsFrom: 2432000, tableVersion: 1, requested: 30, reversed: true,
    digest: "pd2", effectiveAt: 2432119, reason: "reopen" },
  { key: { ...keyPenalty, source: 8, workUnit: 8 }, occurredAt: 2432006, repositoryCountsFrom: 2432100, tableVersion: 1,
    requested: 240, reversed: false, digest: "pd3", effectiveAt: 2432006, reason: "early" },
  { key: { ...keyPenalty, source: 9, workUnit: 9 }, occurredAt: 2432007, repositoryCountsFrom: 2432000, tableVersion: 1,
    requested: 240, reversed: false, digest: "pd4", effectiveAt: 2432007, reason: "large" })
pure val paidValues = Set({ ...PR::paidSample, settledAt: 2432010 }, { ...PR::paidSample, state: PR::CycleHeld, settledAt: 2432010 })
pure val fValues = Set({ project: "p", period: 24320, phase: P::Frozen, obligationExists: false },
  { project: "p", period: 24320, phase: P::Collecting, obligationExists: false },
  { project: "p", period: 24320, phase: P::Proposed, obligationExists: true })
pure val sourceValues = Set(0, 1, 3)
pure val actorValues = Set(0, 1)
pure val creditValues = Set(0, 10, 30)
pure val requestedValues = Set(0, 30, 240)
pure val totalValues = Set(10, 30)
pure val catValues = Set(TraceDoubling, Evidence)
pure val keyDoubling: AwardKey = { project: "p", actor: 1, category: TraceDoubling, source: 1, workUnit: 1 }
pure val decemberUnit: UnitCredit = { project: "p", unit: 1, recipients: List({ actor: 1, lines: 0 }), completeLines: true,
  occurredAt: 2432305, repositoryCountsFrom: 2432000, projectCollected: true, rule: ScoreV2, provisional: false, digest: "u7",
  decision: noDecision }
pure val doublingValues = Set(
  { key: keyDoubling, amount: 10, occurredAt: 2432305, digest: "t1", traceQualified: true },
  { key: keyDoubling, amount: 10, occurredAt: 2432005, digest: "t2", traceQualified: true },
  { key: keyDoubling, amount: 20, occurredAt: 2432305, digest: "t3", traceQualified: true },
  { key: { ...keyDoubling, actor: 2 }, amount: 10, occurredAt: 2432305, digest: "t4", traceQualified: true },
  { key: keyDoubling, amount: 10, occurredAt: 2432305, digest: "t5", traceQualified: false },
  { key: keyDoubling, amount: 30, occurredAt: 2432305, digest: "t6", traceQualified: true })
pure val eval_witness_sometimesTraceDoubled = (
  ("advance", 2432305),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432305),
  ("creditUnit", decemberUnit),
  ("creditTraceDoubling", { key: keyDoubling, amount: 10, occurredAt: 2432305, digest: "t1", traceQualified: true }))
pure val eval_witness_sometimesTraceDoublingRescored = (
  ("advance", 2432305),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432305),
  ("creditUnit", decemberUnit),
  ("creditTraceDoubling", { key: keyDoubling, amount: 10, occurredAt: 2432305, digest: "t1", traceQualified: true }),
  ("rescoreUnit", { ...SP::initial, phase: SP::Ratified, project: "p", unit: 1, head: "h", acceptedAt: 2432305, points: 30 }, "checked", "d9"),
  ("rescoreTraceDoubling", { key: keyDoubling, amount: 30, occurredAt: 2432305, digest: "t6", traceQualified: true }))
pure val doubledValues = Set(keyDoubling, { ...keyDoubling, actor: 2 })
pure val eval_witness_sometimesOrphanedDoublingZeroed = (
  ("advance", 2432305),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432305),
  ("creditUnit", decemberUnit),
  ("creditTraceDoubling", { key: keyDoubling, amount: 10, occurredAt: 2432305, digest: "t1", traceQualified: true }),
  ("zeroSuperseded", unitKey("p", 1), { ...supersedingSample, windowFrom: 2432300, windowTo: 2432400 }),
  ("zeroOrphanedTraceDoubling", keyDoubling, "s1"))
pure val eval_witness_sometimesRetainedOmissionZeroed = (
  ("advance", 2432005),
  ("credit", { key: keyReview, amount: 30, occurredAt: 2432005, rule: ScoreV2, provisional: false, digest: "r1" }, goodEvidence, noDecision),
  ("zeroRetainedOmission", keyReview, { digest: "b1", supplied: List(), listedProjects: Set("p") }))
pure val eval_witness_sometimesIncidentRecovered = (
  ("advance", 2432005),
  ("admitManifest", manifest),
  ("creditEvaluation", manifest),
  ("advance", E::retirementZeroedAt),
  ("recordRetirementBatch", keyEval),
  ("recoverIncident", keyEval, "checked"))
pure val eval_witness_sometimesJointAbsorbedOwnRecord = (
  ("advance", 2432005),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432005),
  ("creditUnit", { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u1", decision: noDecision }),
  ("formUnit", { project: "p", sources: Set(1, 2), commits: Set(11, 12), band: 2, hashesVerified: true, digest: "c", promotion: W::NotPromotion }),
  ("acceptUnit", 2, 2432005),
  ("zeroSuperseded", unitKey("p", 1), supersedingSample),
  ("creditUnit", { project: "p", unit: 2, recipients: List({ actor: 1, lines: 0 }), completeLines: true, occurredAt: 2432005,
    repositoryCountsFrom: 2432000, projectCollected: true, rule: ValueV1, provisional: true, digest: "u2", decision: noDecision }))
pure val eval_witness_sometimesHeldImplementationReviewZeroed = (
  ("advance", 2432005),
  ("credit", { key: keyReview, amount: 30, occurredAt: 2432005, rule: ScoreV2, provisional: false, digest: "r1" }, goodEvidence, noDecision),
  ("recordSnapshotCoverage", "r1"),
  ("zeroSuperseded", keyReview, { ...supersedingSample, snapshotDigest: "s3", decision: noDecision, coverage: CoverageReviewAssessed }))
pure val eval_witness_sometimesDuplicateRetired = (
  ("advance", 2432119),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432110),
  ("creditUnit", { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432110, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u1", decision: noDecision }),
  ("retireDuplicate", "p", 1, RH::readyRetirement, RH::readyRun, "checked", "d9"))
pure val eval_witness_sometimesOwnerCorrected = (
  ("advance", 2432119),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432110),
  ("creditUnit", { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432110, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u1", decision: noDecision }),
  ("correctRecipients", "p", 1, ownerCorrection, RH::readyRun, octoberReviewedAcceptedLinesReason, "d9"))
pure val eval_witness_sometimesRatified = (
  ("advance", 2432005),
  ("formUnit", { project: "p", sources: Set(1), commits: Set(11), band: -1, hashesVerified: true, digest: "a", promotion: W::NotPromotion }),
  ("acceptUnit", 1, 2432005),
  ("creditUnit", { project: "p", unit: 1, recipients: twoRecipients, completeLines: true, occurredAt: 2432005, repositoryCountsFrom: 2432000,
    projectCollected: true, rule: ScoreV2, provisional: false, digest: "u1", decision: noDecision }),
  ("rescoreUnit", { ...SP::initial, phase: SP::Ratified, project: "p", unit: 1, head: "h", acceptedAt: 2432005, points: 30 }, "checked", "d9"))
```
