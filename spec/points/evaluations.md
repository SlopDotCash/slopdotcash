# Evaluation manifests

PRD section 7 uses reviewed evaluation manifests only for useful work that
ordinary scoring does not cover, and never rewards a source twice. Unusual
useful work may score only through a strict reviewed `evaluations/` manifest
(CLAUDE.md, "Scoring and work selection"). This machine follows
`src/lib/evaluator-awards.ts` (manifest validation and duplicate refusal) and
`scripts/generate-points.ts` (`retiredEvaluatorAwards`, the retired-evaluator
incident and its recovery), and the legacy `evaluated_award_import` and
`points_retained_provenance` models.

The maintainer-reviewed manifest merged into the repository is the only
source: raw model output never reaches the ledger. The [Points
journal](./journal.md) refuses an evaluated credit for a source that already
has ordinary credit, and ordinary credit for a source that has an evaluation.
The repository review that merged the manifest is verified by the repository
check; the manifest names the reviewer, the decision and the reason.

## Story: Import reviewed evaluation awards once and recover the retirement incident

### A manifest is admitted only with a review, a bounded award and evidence in time order

The manifest's award is 1 to 8 legacy points, 30 Slop Points each, to a
user account, never a bot. Its review cannot precede the contribution.
Only external evidence carries a content digest and a capture time, and it
is captured between the contribution and its review. A review award names
the pull request it reviewed. A later reviewed maintainer
decision on an admitted award names its reviewer, decision and reason and
sets 0 to 8 legacy points.

```quint
type SourceKind = PullRequestSource | IssueSource | ReviewSource | CommentSource | ExternalSource
type ActorKind = User | Bot
type Manifest = { id: int, project: str, actor: int, actorKind: ActorKind, source: int, kind: SourceKind,
  workKey: int, contentDigest: int, pullRequest: int, points: int, occurredAt: int, capturedAt: int,
  reviewedAt: int, reviewer: int, decision: str, reason: str }
pure def slopPoints(m: Manifest): int = 30 * m.points
pure def wellFormed(m: Manifest): bool =
  m.id > 0 and m.project != "" and m.actor > 0 and m.actorKind == User and m.source > 0 and m.workKey > 0 and
  m.points >= 1 and m.points <= 8 and m.occurredAt >= 0 and m.reviewedAt >= m.occurredAt and
  m.reviewer > 0 and m.decision != "" and m.reason != "" and
  (m.kind == ExternalSource implies (m.contentDigest > 0 and m.capturedAt >= m.occurredAt and m.capturedAt <= m.reviewedAt)) and
  (m.kind != ExternalSource implies (m.contentDigest == 0 and m.capturedAt == 0)) and
  (m.kind == ReviewSource implies m.pullRequest > 0)
pure def lawAwardBounds(m: Manifest): bool = wellFormed(m) implies (slopPoints(m) >= 30 and slopPoints(m) <= 240)
type LaterDecision = { source: int, points: int, reviewer: int, decision: str, reason: str }
pure def validLaterDecision(d: LaterDecision): bool =
  d.source > 0 and d.points >= 0 and d.points <= 8 and d.reviewer > 0 and d.decision != "" and d.reason != ""
```

### Identity, source, work, content and reviewer-per-PR are each awarded once

A manifest is refused when an admitted manifest has its id, its source or
its work key. External evidence is also refused when its content digest
matches an admitted award in the same project. A review award is also
refused when the same reviewer already has a review award for that pull
request in that project.

```quint
type Evaluations = { admitted: List[Manifest] }
pure def duplicates(s: Evaluations, m: Manifest): bool = s.admitted.some(o =>
  o.id == m.id or o.source == m.source or o.workKey == m.workKey or
  (m.contentDigest > 0 and o.project == m.project and o.contentDigest == m.contentDigest) or
  (m.kind == ReviewSource and o.kind == ReviewSource and o.project == m.project and o.actor == m.actor and o.pullRequest == m.pullRequest))
pure def admissible(s: Evaluations, m: Manifest): bool = wellFormed(m) and not(duplicates(s, m))
pure def admissibleIn(admitted: List[Manifest], m: Manifest): bool = admissible({ admitted: admitted }, m)
pure def admittedUnique(s: Evaluations): bool = s.admitted.every(m => wellFormed(m) and
  s.admitted.select(o => o.id == m.id or o.source == m.source or o.workKey == m.workKey).length() == 1)
```

### Awards retained before retirement survive the erroneous zeroing batch

The 19 October 2026 retirement of the evaluator manifests did not revoke
their awards. Only an award recorded before the retirement instant is
retained. One exact later batch zeroed some of them in error: the batch
recorded on 20 October 2026 with digest `782097…aa37`, rule
`slop-score-v2` and the retained award at amount 0 (`scripts/generate-points.ts`,
`RETIREMENT_ZEROED_AT`, `RETIREMENT_ZERO_DIGEST`). Recovery restores the
amount retained before retirement, once. Any other later revision of the
award, including another zero, an explicit zero or an unchanged maintainer
decision, ends the protection, so an unrelated zero never recovers. The
[Points journal](./journal.md) checks the same batch identity against its
own revisions before it appends a recovery.

```quint
type Protection = Retained | IncidentZeroed | Recovered | Ended
type Retirement = { amount: int, phase: Protection, endedAfter: Protection }
type RetiredAwards = { evaluations: Evaluations, keys: List[int], awards: int -> Retirement }
pure val retainedPhase: Protection = Retained
pure val untracked: Retirement = { amount: 0, phase: Ended, endedAfter: Ended }
pure val initial: RetiredAwards = { evaluations: { admitted: List() }, keys: List(), awards: Map() }
pure def canAdmitManifest(s: RetiredAwards, m: Manifest): bool = admissible(s.evaluations, m)
pure def admitManifest(s: RetiredAwards, m: Manifest): RetiredAwards =
  { ...s, evaluations: { admitted: s.evaluations.admitted.append(m) } }
pure def tracked(s: RetiredAwards, key: int): bool = s.awards.keys().contains(key)
pure def award(s: RetiredAwards, key: int): Retirement = if (s.awards.keys().contains(key)) s.awards.get(key) else untracked
pure def inPhase(s: RetiredAwards, key: int, phase: Protection): bool = tracked(s, key) and award(s, key).phase == phase
type ZeroBatch = { recordedAt: int, digest: str, rule: str, amount: int }
pure val retiredAt = 2432118
pure val retirementZeroedAt = 2432119
pure val retirementZeroDigest = "782097740ab32fa43352c9b7d43b34cc4586f8611068c40a9cddcc58edc9aa37"
pure val retirementZeroRule = "slop-score-v2"
pure def isIncidentBatch(b: ZeroBatch): bool =
  b.recordedAt == retirementZeroedAt and b.digest == retirementZeroDigest and b.rule == retirementZeroRule and b.amount == 0
pure def canRetain(s: RetiredAwards, key: int, amount: int, recordedAt: int): bool =
  key > 0 and amount > 0 and recordedAt >= 0 and recordedAt < retiredAt and not(tracked(s, key)) and not(s.keys.includes(key))
pure def retain(s: RetiredAwards, key: int, amount: int, recordedAt: int): RetiredAwards =
  { ...s, keys: s.keys.append(key), awards: s.awards.put(key, { ...untracked, amount: amount, phase: retainedPhase, endedAfter: retainedPhase }) }
pure def canIncidentZero(s: RetiredAwards, key: int, b: ZeroBatch): bool = inPhase(s, key, Retained) and isIncidentBatch(b)
pure def incidentZero(s: RetiredAwards, key: int, b: ZeroBatch): RetiredAwards =
  { ...s, awards: s.awards.put(key, { ...award(s, key), phase: IncidentZeroed }) }
pure def canRecover(s: RetiredAwards, key: int): bool = inPhase(s, key, IncidentZeroed)
pure def recover(s: RetiredAwards, key: int): RetiredAwards =
  { ...s, awards: s.awards.put(key, { ...award(s, key), phase: Recovered }) }
pure def canLaterDecision(s: RetiredAwards, key: int): bool = tracked(s, key) and not(inPhase(s, key, Ended))
pure def laterDecision(s: RetiredAwards, key: int): RetiredAwards =
  { ...s, awards: s.awards.put(key, { ...award(s, key), phase: Ended, endedAfter: award(s, key).phase }) }
pure def alwaysRetainedPositive(s: RetiredAwards): bool = s.keys.every(k => k > 0 and tracked(s, k) and award(s, k).amount > 0)
pure def alwaysAdmittedWellFormed(s: RetiredAwards): bool = admittedUnique(s.evaluations)
pure def stepAdmittedPermanent(before: RetiredAwards, after: RetiredAwards): bool =
  before.evaluations.admitted.every(m => after.evaluations.admitted.includes(m))
pure def stepProtectionEndsForever(before: RetiredAwards, after: RetiredAwards): bool =
  before.keys.every(k => (award(before, k).phase == Ended implies award(after, k) == award(before, k)) and
    (award(before, k).phase == Recovered implies (award(after, k).phase == Recovered or award(after, k).phase == Ended)))
pure def stepAmountsRetained(before: RetiredAwards, after: RetiredAwards): bool =
  before.keys.every(k => after.keys.includes(k) and award(after, k).amount == award(before, k).amount)
pure def sometimesRecovered(s: RetiredAwards): bool = s.keys.some(k => award(s, k).phase == Recovered)
pure def sometimesExplicitDecisionEndsRecovery(s: RetiredAwards): bool = s.keys.some(k => award(s, k).phase == Ended and award(s, k).endedAfter == IncidentZeroed)
pure def sometimesUnrelatedDecisionNeverRecovers(s: RetiredAwards): bool = s.keys.some(k => award(s, k).phase == Ended and award(s, k).endedAfter == Retained)
pure def sometimesAdmitted(s: RetiredAwards): bool = s.evaluations.admitted.length() > 1
pure def lawOtherZeroIsNotTheIncident(b: ZeroBatch): bool =
  (b.digest != retirementZeroDigest or b.recordedAt != retirementZeroedAt or b.rule != retirementZeroRule) implies not(isIncidentBatch(b))
```

### Simulation samples include duplicates, unreviewed and early-review manifests

```quint
pure val manifestSample: Manifest = { id: 1, project: "p", actor: 1, actorKind: User, source: 10, kind: ReviewSource,
  workKey: 100, contentDigest: 0, pullRequest: 5, points: 2, occurredAt: 2432005, capturedAt: 0,
  reviewedAt: 2432006, reviewer: 9, decision: "review", reason: "useful" }
pure val mValues = Set(manifestSample,
  { ...manifestSample, id: 2, source: 11, workKey: 101 },
  { ...manifestSample, id: 3, source: 12, workKey: 102, pullRequest: 6 },
  { ...manifestSample, id: 4, source: 13, workKey: 103, kind: ExternalSource, contentDigest: 7, capturedAt: 2432005, pullRequest: 0 },
  { ...manifestSample, id: 5, source: 14, workKey: 104, reviewer: 0 },
  { ...manifestSample, id: 6, source: 15, workKey: 105, reviewedAt: 2432004 },
  { ...manifestSample, id: 7, source: 16, workKey: 106, points: 9 })
pure val keyValues = Set(1, 2)
pure val amountValues = Set(0, 30)
pure val recordedAtValues = Set(2432110, 2432118)
pure val bValues = Set({ recordedAt: retirementZeroedAt, digest: retirementZeroDigest, rule: retirementZeroRule, amount: 0 },
  { recordedAt: 2432125, digest: "other", rule: retirementZeroRule, amount: 0 })
```
