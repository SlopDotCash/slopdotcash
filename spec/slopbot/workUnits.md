# Slopbot work units and the joint assessment journal

PRD section 7 groups split or related pull requests into one work unit,
prevents duplicate credit across commits, stacked pull requests and
indirect merges, and keeps corrections append-only. Source is
`workers/slopbot/value-work-unit.ts` (`prepareWorkUnitEvidence`,
`validateWorkUnitPartition`), `workers/slopbot/verified-work-unit.ts`
(`completeClaimPartition`), `workers/slopbot/value-work-unit-journal.ts`
(`appendWorkUnitRecord`), `workers/slopbot/value-group-collection.ts` and
`migrations/0046_slopbot_work_unit_journal.sql` at the pinned development
revision. The retained `bot_joint_journal` and `bot_work_partition` models
cover the same constraints. `value-work-unit-consumption.ts`
(`consumeWorkUnitHistory`) checks the legacy predecessors on read.

This unit owns the write side of the joint journal: the claims of one
prepared group, their partition into outcomes, and each appended record
with its predecessors. The [value history](./valueHistory.md) reader
verifies the same constraints when it selects a current record. The
[value inference](./valueInference.md) unit supplies the retained result
and its publication fence. Identities stand for exact digests. The legacy
single-source journal is the per-source history of [value history](./valueHistory.md);
this unit keeps the part of it that bears on duplicate credit: which
single-source record is current for each source.

## Story: Prepare a group whose every claim is credited once

### A claim is one changed path in one commit and belongs to its first accepted carrier

Group collection follows current references and retained joint membership,
leaving out a referenced pull request that can never join (next rule).
An unfinished group stays pending and is never published in part. Collection
allows 32 distinct sources (`groupSourceLimit`). A 33rd joining source
keeps the group pending with the limitation `group-too-large`. This limit
does not cap scoring.

To bound the value Worker's memory use, a candidate other than the request's
own pull request with more than 100 commits normally keeps the group pending
without a full evidence read (operator decision, 2 December 2026). The
collector leaves out oversized carriers regardless of merge time (operator
decision, 6 December 2026). It also leaves out oversized unmerged candidates
unless a hint of indirect acceptance calls for an evidence read.

Each claim names a repository, commit and path. Every pull request that
carries the same claim shares it. The group lists its sources in acceptance order, and a
claim is credited to the earliest accepted source that carries it. A
later carrier that only repeats an accepted claim never earns an
independent award. A limitation in any source refuses publication of the
whole group. Split and stacked pull requests, that is any source whose
collected group has more than one source, indirectly accepted and
no-change-promoted pull requests, and any source already in a joint record,
take this joint route instead of the single-source one. The merge
reconstruction, patch replay and retained copies that establish indirect
acceptance and no-change promotion are verified shell evidence of the
merge verifier; this unit consumes only their result for each source.
When the registered integration branch can no longer be read under its
name (GitHub answers that it moved or is missing, as after a rename), that
source's indirect acceptance stays unresolved, a limitation, and the
collection goes on (operator decision, 30 November 2026). A pull request
opened after the push that put the work on the integration branch was not how
that work was accepted, so it has no indirect acceptance (operator decision,
15 December 2026).
A comment or review that names the commit is evidence from anyone, but only
one by an owner, member or collaborator of the repository, as GitHub states
the association when the comment is read, can leave the source incomplete:
when an answer that counts everyone's is incomplete, the answer that counts
only theirs stands. A named commit that shares no history with the branch is
not on it (operator decision, 21 December 2026).

```quint
type Claim = { id: int, carriers: Set[int], credit: int }
type Evidence = { project: int, accepted: List[int], claims: List[Claim], limitations: bool }
pure def sourcesOf(e: Evidence): Set[int] = e.accepted.foldl(Set(), (ids, s) => ids.union(Set(s)))
pure def claimIds(e: Evidence): Set[int] = e.claims.foldl(Set(), (ids, c) => ids.union(Set(c.id)))
pure def firstCarrier(e: Evidence, c: Claim): int = e.accepted.select(s => c.carriers.contains(s)).nthOr(0, 0)
pure def validClaim(e: Evidence, c: Claim): bool =
  c.id > 0 and c.carriers.size() > 0 and c.carriers.subseteq(sourcesOf(e)) and c.credit == firstCarrier(e, c)
    and e.claims.select(o => o.id == c.id).length() == 1
pure def validEvidence(e: Evidence): bool =
  e.project > 0 and e.accepted.length() > 0 and not(e.limitations)
    and e.accepted.every(s => s > 0 and e.accepted.select(o => o == s).length() == 1)
    and e.claims.every(c => validClaim(e, c))
pure def sameSet(a: Set[int], b: Set[int]): bool = a.subseteq(b) and b.subseteq(a)
pure def lawLaterCarrierEarnsNothing(e: Evidence, first: int, later: int): bool =
  (validEvidence(e) and 0 <= first and first < later and later < e.accepted.length())
    implies e.claims.every(c => not(c.carriers.contains(e.accepted.nthOr(first, 0))
      and c.carriers.contains(e.accepted.nthOr(later, 0))) or c.credit != e.accepted.nthOr(later, 0))
```

### A referenced pull request that can never join the group is left out instead of holding it

Source `collectValueGroup` in `value-group-collection.ts` (development
`f0aab5b03`, #3172; `value-referenced-group.test.ts`). Collection discovers
a candidate three ways: through a body, review or timeline reference only,
as a carrier of an accepted commit of the group, or as a retained member of
a current joint record. A candidate found only by reference is left out,
and its own references are not followed, when its repository is not
registered to the same project, or when its acceptance time (`merged_at`,
else the observed indirect acceptance, else `closed_at`) is before the value
consumer's configured start: such work belongs to another project or to the
[historical import](./historicalImport.md) and can never be valued here.
The same cases for a carrier or a retained member still keep the group
pending, since a shared accepted commit or a retained record ties it to the
group, except for the carrier the next rule leaves out. A candidate with no readable acceptance time, an unreadable or
private repository, or a refused read keeps the group pending however it
was found. A candidate that is left out is not a source of the group.

```quint
type Discovery = ByReference | ByCarrier | ByMembership
type GroupJoin = Joins | LeftOut | JoinPending
pure def joins(discovery: Discovery, sameProject: bool, acceptedAt: int, valueStart: int): GroupJoin =
  if (not(sameProject)) (if (discovery == ByReference) LeftOut else JoinPending)
  else if (acceptedAt <= 0) JoinPending
  else if (acceptedAt < valueStart) (if (discovery == ByReference) LeftOut else JoinPending)
  else Joins
pure def lawReferenceNeverHoldsTheGroup(discovery: Discovery, sameProject: bool, acceptedAt: int, valueStart: int): bool =
  (discovery == ByReference and acceptedAt > 0) implies joins(discovery, sameProject, acceptedAt, valueStart) != JoinPending
pure def lawTiedSourceNeverLeftOut(discovery: Discovery, sameProject: bool, acceptedAt: int, valueStart: int): bool =
  discovery != ByReference implies joins(discovery, sameProject, acceptedAt, valueStart) != LeftOut
pure def lawOnlyRegisteredCurrentWorkJoins(discovery: Discovery, sameProject: bool, acceptedAt: int, valueStart: int): bool =
  joins(discovery, sameProject, acceptedAt, valueStart) == Joins implies (sameProject and acceptedAt >= valueStart and acceptedAt > 0)
pure val acceptedAtValues = Set(0, 1793491100, 1793491300)
pure val valueStartValues = Set(1793491200)
```

### A mention joins two pull requests only from someone with standing

Anyone can mention a pull request, from a comment or from a pull request of
their own, at no cost. Were every mention to join, a stranger could hold
another contributor's merged work at the minimum: with an open pull request,
with links to more pull requests than a group holds, or with a copy made
afterwards. So a candidate found only by reference joins through a linked
mention, or as a possible original.

A mention is linked when the two pull requests have the same author, or when
the person who merged the pull request being read wrote the mention in its
body or discussion.

Any other mention joins only where copied work could be at stake: both pull
requests are in one repository, one was accepted and the other never was,
the one never accepted has the lower number, and one of its file edits
reappears in the accepted one. The group then waits for the merger's
acknowledgement as before, so copying another person's unmerged work still
earns nothing by itself. At most 32 candidates (`groupSourceLimit`) found by
such a mention are read for one group; further ones are left out.

A candidate that is open accepted nothing and is left out when found only by
reference, linked or not. Its own request groups it once it closes. Carriers
of an accepted commit and retained members are not affected, so a commit is
still credited once. A candidate that is left out is not a source of the
group (operator decision, 15 December 2026).

```quint
type Mention = { sameAuthor: bool, writtenByMerger: bool }
type Pairing = { sameRepository: bool, unacceptedIsEarlier: bool, oneAccepted: bool, editsReappear: bool }
pure def linkedMention(mention: Mention): bool = mention.sameAuthor or mention.writtenByMerger
pure def possibleOriginal(pairing: Pairing): bool =
  pairing.sameRepository and pairing.oneAccepted and pairing.unacceptedIsEarlier and pairing.editsReappear
pure def mentionLeftOut(discovery: Discovery, open: bool, mention: Mention, pairing: Pairing): bool =
  discovery == ByReference and (open or not(linkedMention(mention) or possibleOriginal(pairing)))
pure def lawStrangerMentionNeedsAnOriginal(open: bool, pairing: Pairing): bool =
  not(possibleOriginal(pairing)) implies
    mentionLeftOut(ByReference, open, { sameAuthor: false, writtenByMerger: false }, pairing)
pure def lawOpenMentionNeverJoins(mention: Mention, pairing: Pairing): bool = mentionLeftOut(ByReference, true, mention, pairing)
pure def lawTiedSourceIgnoresMentions(open: bool, mention: Mention, pairing: Pairing): bool =
  not(mentionLeftOut(ByCarrier, open, mention, pairing)) and not(mentionLeftOut(ByMembership, open, mention, pairing))
pure def lawLinkedClosedMentionIsKept(discovery: Discovery, mention: Mention, pairing: Pairing): bool =
  linkedMention(mention) implies not(mentionLeftOut(discovery, false, mention, pairing))
pure val mentionValues = Set({ sameAuthor: false, writtenByMerger: false },
  { sameAuthor: true, writtenByMerger: false },
  { sameAuthor: false, writtenByMerger: true })
pure val pairingValues = Set({ sameRepository: true, unacceptedIsEarlier: true, oneAccepted: true, editsReappear: true },
  { sameRepository: true, unacceptedIsEarlier: false, oneAccepted: true, editsReappear: true },
  { sameRepository: true, unacceptedIsEarlier: true, oneAccepted: false, editsReappear: true },
  { sameRepository: false, unacceptedIsEarlier: true, oneAccepted: true, editsReappear: true },
  { sameRepository: true, unacceptedIsEarlier: true, oneAccepted: true, editsReappear: false })
```

### A pull request found only by reference in another UTC month is left out

A candidate found only by reference (a body, review or timeline mention),
whose acceptance time falls in a different UTC month from the request's own
pull request, is left out of the group, and its own references are not
followed. A mention shares no accepted commit, so leaving it out loses no
credit: each pull request is valued in its own month. Without this rule a
link alone would form a group spanning two months, which the
[points](../points/workUnits.md) scoring values at the minimum, so an
ordinary follow-up, or a mention made to harm a rival, would cost both pull
requests their value. A carrier that shares an accepted commit, and a
retained member, still join across months (operator decision, 4 December
2026).

```quint
pure def referenceOtherMonth(discovery: Discovery, acceptedMonth: int, requestMonth: int): bool =
  discovery == ByReference and acceptedMonth != requestMonth
pure def lawSameMonthReferenceNotLeftOutForMonth(discovery: Discovery, requestMonth: int): bool =
  not(referenceOtherMonth(discovery, requestMonth, requestMonth))
pure def lawCarrierNeverLeftOutForMonth(acceptedMonth: int, requestMonth: int): bool =
  not(referenceOtherMonth(ByCarrier, acceptedMonth, requestMonth)) and not(referenceOtherMonth(ByMembership, acceptedMonth, requestMonth))
pure val acceptedMonthValues = Set(24322, 24323)
pure val requestMonthValues = Set(24322, 24323)
```

### A carrier merged later outside the integration branch is left out

A carrier found through an accepted commit of a source is left out of the
group when it was accepted after that source and merged into a branch other
than its repository's registered integration branch, such as a promotion of
the integration branch into a release branch. Every claim it shares with
that source is credited to that source or an earlier one, so it could earn
nothing for them, and its own commits would otherwise pull every pull
request it promoted into the group. It is decided from the pull request
alone, before its evidence is read. A carrier accepted no later than the
source, as a stacked pull request merged into its parent's branch is, or
merged into the integration branch, still joins, and a repository with no
registered integration branch leaves out no carrier (operator decision,
3 December 2026).

```quint
pure def promotedCarrier(discovery: Discovery, acceptedAt: int, foundAt: int, intoIntegration: bool): bool =
  discovery == ByCarrier and foundAt > 0 and acceptedAt > foundAt and not(intoIntegration)
pure def lawEarlierCarrierNeverLeftOut(discovery: Discovery, acceptedAt: int, foundAt: int, intoIntegration: bool): bool =
  acceptedAt <= foundAt implies not(promotedCarrier(discovery, acceptedAt, foundAt, intoIntegration))
pure def lawIntegrationCarrierNeverLeftOut(discovery: Discovery, acceptedAt: int, foundAt: int, intoIntegration: bool): bool =
  intoIntegration implies not(promotedCarrier(discovery, acceptedAt, foundAt, intoIntegration))
pure def lawOnlyCarriersLeftOutAsPromotions(discovery: Discovery, acceptedAt: int, foundAt: int, intoIntegration: bool): bool =
  discovery != ByCarrier implies not(promotedCarrier(discovery, acceptedAt, foundAt, intoIntegration))
pure val foundAtValues = Set(0, 1793491200, 1793491300)
```

### A carrier too large to read whole is left out

A carrier found through an accepted commit of a source is also left out of
the group, whatever branch it merged into and whenever it was accepted, when
it has more commits than a group reads whole, such as a release or wave pull
request that merges a batch of reviewed work into the integration branch. A
carrier accepted after that source could earn nothing for the claims they
share. A carrier accepted at the same moment or before it is the vehicle
that merged the batch: GitHub marks each pull request it carries as merged
seconds after it, and the work is the carried pull request's. Leaving it out
values the carried pull request on its own commits; if the carrier is ever
assessed as a request of its own, its group names every pull request it
carried and the joint record supersedes theirs, so no claim is credited
twice. Without this rule its size keeps every pull request it carried
pending for good. The rule never applies to the request's own pull request,
and a carrier small enough to read whole still joins (operator decision,
4 December 2026 for a later carrier; operator decision, 6 December 2026 for
any carrier: on 6 December about 2,370 pull requests waited behind carriers
of 781 and 1,133 commits that merged four seconds to ten minutes before the
pull requests they carried).

```quint
pure def largeCarrier(discovery: Discovery, readWhole: bool): bool =
  discovery == ByCarrier and not(readWhole)
pure def lawReadableCarrierNeverLeftOutForSize(discovery: Discovery): bool =
  not(largeCarrier(discovery, true))
pure def lawOnlyCarriersLeftOutForSize(discovery: Discovery, readWhole: bool): bool =
  discovery != ByCarrier implies not(largeCarrier(discovery, readWhole))
```

### An octopus merge that merged the head groups none of its parents

A merge commit with more than two parents that has the pull request's own head
as a parent is not a carrier for that pull request: neither the pull requests
GitHub lists for it nor the census's carriers of it join the group. Each of its
parents was accepted as written and is valued on its own, so the octopus would
otherwise pull every pull request it merged into one group. Its parents still
join through any commit they share, through references and through membership.
An octopus that does not have the head as a parent, and a merge with one or two
parents, still carries as before (operator decision, 3 December 2026).

```quint
pure def octopusCarries(parentCount: int, headIsParent: bool): bool =
  parentCount <= 2 or not(headIsParent)
pure def lawOrdinaryMergeStillCarries(parentCount: int, headIsParent: bool): bool =
  parentCount <= 2 implies octopusCarries(parentCount, headIsParent)
pure def lawOctopusWithoutHeadStillCarries(parentCount: int): bool =
  octopusCarries(parentCount, false)
pure def lawOctopusWithHeadNeverCarries(parentCount: int): bool =
  parentCount > 2 implies not(octopusCarries(parentCount, true))
pure val parentCountValues = Set(1, 2, 3, 1118)
```

### A candidate never merged that cannot be read whole is left out

A candidate other than the request's own pull request is left out of the
group, instead of keeping it pending, when it was never merged, carries no
observed indirect acceptance, and either has too many commits to read or
its own evidence is incomplete. A pull request closed without a merge
accepted none of the group's commits and is valued as not merged, so it
earns no credit for any claim it shares; such candidates are mostly stale
branches that carry thousands of already-merged commits. A merged candidate
that cannot be read whole and is not left out as a carrier, and
the request's own pull request, still keep the group pending. A candidate that is left out is not a source of the
group (operator decision, 3 December 2026).

```quint
pure def unreadUnmergedLeftOut(seed: bool, merged: bool, indirectlyAccepted: bool, readWhole: bool): bool =
  not(seed) and not(merged) and not(indirectlyAccepted) and not(readWhole)
pure def lawMergedCandidateNeverLeftOutUnread(seed: bool, indirectlyAccepted: bool, readWhole: bool): bool =
  not(unreadUnmergedLeftOut(seed, true, indirectlyAccepted, readWhole))
pure def lawSeedNeverLeftOutUnread(merged: bool, indirectlyAccepted: bool, readWhole: bool): bool =
  not(unreadUnmergedLeftOut(true, merged, indirectlyAccepted, readWhole))
pure def lawIndirectlyAcceptedNeverLeftOutUnread(seed: bool, merged: bool, readWhole: bool): bool =
  not(unreadUnmergedLeftOut(seed, merged, true, readWhole))
pure def lawReadableCandidateNeverLeftOutUnread(seed: bool, merged: bool, indirectlyAccepted: bool): bool =
  not(unreadUnmergedLeftOut(seed, merged, indirectlyAccepted, true))
```

### A complete partition assigns every claim to exactly one outcome

Several claims of one pull request may belong to different outcomes, and
several pull requests may share one outcome. Every outcome is nonempty
and names only claims of the group. A group with no claims has the empty
partition, which is complete (`completeClaimPartition(0, [])` in
`verified-work-unit.ts`); an empty outcome is still refused. A partial or
overlapping partition refuses publication. The record keeps the partition, and each outcome is
what the Points journal credits.

```quint
pure def completePartition(e: Evidence, units: List[Set[int]]): bool =
  units.every(u => u.size() > 0 and u.subseteq(claimIds(e)))
    and claimIds(e).forall(id => units.select(u => u.contains(id)).length() == 1)
pure def lawPartialPartitionRefused(e: Evidence, units: List[Set[int]]): bool =
  claimIds(e).exists(id => not(units.some(u => u.contains(id)))) implies not(completePartition(e, units))
pure def lawOverlappingPartitionRefused(e: Evidence, units: List[Set[int]]): bool =
  claimIds(e).exists(id => units.select(u => u.contains(id)).length() > 1) implies not(completePartition(e, units))
```

## Story: Append a joint record that consumes every affected predecessor

### One transaction checks predecessors, legacy records, sources, claims and the publication fence

A record appends once per assessment key, the digest of the source group,
rubric and producer revision. Its named joint predecessors must exist,
still be current and belong to the same project. It keeps every
predecessor source. Every current joint record that shares a source or
claim with it must be a named predecessor. Its legacy predecessors must be
exactly the current single-source records of its sources. A record with
any predecessor carries a revision reason, and a first record carries
none. The append retires every predecessor of both kinds in the same
transaction, so a current group can grow by merging but never split, and
no source is credited by a current single-source record and a current
joint record at once. The installation must be active and the fence that the
[value inference](./valueInference.md) captured before collection must
still be the current one; any registry, manifest or enforcement change
advances it. The journal sequence counter starts at zero and never becomes
negative, incrementing by one on each appended joint record. After a source
enters the joint journal, the single-source journal refuses any further
record for it.

```quint
import installation as I from "./installation"
type JointRecord = { digest: int, assessmentKey: int, project: int, sources: Set[int], claims: Set[int],
  units: List[Set[int]], parents: Set[int], legacyParents: Set[int], revisionReason: str, sequence: int }
type LegacyRecord = { digest: int, source: int }
type Journal = { records: List[JointRecord], retired: Set[int], legacy: List[LegacyRecord], legacyRetired: Set[int],
  lastSequence: int, fence: int, install: I::Installation }
pure val initial: Journal = { records: List(), retired: Set(), legacy: List(), legacyRetired: Set(), lastSequence: 0,
  fence: 1, install: I::initial }
pure val noRecord: JointRecord = { digest: 0, assessmentKey: 0, project: 0, sources: Set(), claims: Set(),
  units: List(), parents: Set(), legacyParents: Set(), revisionReason: "", sequence: 0 }
pure def recordOf(j: Journal, digest: int): JointRecord = j.records.select(r => r.digest == digest).nthOr(0, noRecord)
pure def liveRecords(j: Journal): List[JointRecord] = j.records.select(r => not(j.retired.contains(r.digest)))
pure def currentLegacy(j: Journal): List[LegacyRecord] = j.legacy.select(l => not(j.legacyRetired.contains(l.digest)))
pure def currentLegacyOf(j: Journal, sources: Set[int]): Set[int] =
  currentLegacy(j).foldl(Set(), (ds, l) => if (sources.contains(l.source)) ds.union(Set(l.digest)) else ds)
pure def jointSource(j: Journal, source: int): bool = j.records.some(r => r.sources.contains(source))
pure def predecessorOk(j: Journal, r: JointRecord, parent: int): bool =
  val p = recordOf(j, parent)
  p.digest > 0 and not(j.retired.contains(parent)) and p.project == r.project and p.sources.subseteq(r.sources)
pure def omitsNoCurrentOwner(j: Journal, r: JointRecord): bool =
  liveRecords(j).every(o => (o.sources.intersect(r.sources).size() == 0 and o.claims.intersect(r.claims).size() == 0)
    or r.parents.contains(o.digest))
pure def reasonMatches(r: JointRecord): bool =
  if (r.parents.size() + r.legacyParents.size() == 0) r.revisionReason == "" else r.revisionReason != ""
pure def observeRegistryChange(j: Journal): Journal = { ...j, fence: j.fence + 1 }
pure def canApplyInstallation(j: Journal, change: I::InstallEvent): bool = I::canDeliver(j.install, change)
pure def applyInstallation(j: Journal, change: I::InstallEvent): Journal = { ...j, install: I::deliver(j.install, change) }
pure def canAppendJoint(j: Journal, r: JointRecord, e: Evidence, captured: int): bool =
  I::active(j.install) and captured == j.fence and validEvidence(e) and completePartition(e, r.units)
    and r.digest > 0 and r.assessmentKey > 0 and recordOf(j, r.digest).digest == 0
    and not(j.records.some(o => o.assessmentKey == r.assessmentKey))
    and not(j.legacy.some(l => l.digest == r.digest))
    and r.project == e.project and sameSet(r.sources, sourcesOf(e)) and sameSet(r.claims, claimIds(e))
    and r.parents.forall(p => predecessorOk(j, r, p)) and omitsNoCurrentOwner(j, r)
    and sameSet(r.legacyParents, currentLegacyOf(j, r.sources)) and reasonMatches(r)
pure def appendJoint(j: Journal, r: JointRecord, e: Evidence, captured: int): Journal =
  { ...j, records: j.records.append({ ...r, sequence: j.lastSequence + 1 }), retired: j.retired.union(r.parents),
    legacyRetired: j.legacyRetired.union(r.legacyParents), lastSequence: j.lastSequence + 1 }
type SourceKind = { multiSource: bool, indirect: bool, noChangePromotion: bool }
pure def needsJointRoute(j: Journal, source: int, kind: SourceKind): bool =
  kind.multiSource or kind.indirect or kind.noChangePromotion or jointSource(j, source)
pure def canAppendLegacy(j: Journal, l: LegacyRecord, kind: SourceKind): bool =
  l.source > 0 and l.digest > 0 and not(needsJointRoute(j, l.source, kind))
    and not(j.legacy.some(o => o.digest == l.digest)) and recordOf(j, l.digest).digest == 0
pure def lawGroupedIndirectOrPromotedWorkNeverTakesTheSingleRoute(j: Journal, l: LegacyRecord, kind: SourceKind): bool =
  (kind.multiSource or kind.indirect or kind.noChangePromotion) implies not(canAppendLegacy(j, l, kind))
pure def appendLegacy(j: Journal, l: LegacyRecord, kind: SourceKind): Journal =
  { ...j, legacy: j.legacy.append(l),
    legacyRetired: j.legacyRetired.union(currentLegacyOf(j, Set(l.source))) }
pure def lawOmittedOwnerRefused(j: Journal, r: JointRecord, e: Evidence, captured: int): bool =
  not(omitsNoCurrentOwner(j, r)) implies not(canAppendJoint(j, r, e, captured))
pure def lawStaleFenceRefused(j: Journal, r: JointRecord, e: Evidence, captured: int): bool =
  (captured != j.fence or not(I::active(j.install))) implies not(canAppendJoint(j, r, e, captured))
pure def lawOmittedLegacyRefused(j: Journal, r: JointRecord, e: Evidence, captured: int): bool =
  not(currentLegacyOf(j, r.sources).subseteq(r.legacyParents)) implies not(canAppendJoint(j, r, e, captured))
pure def alwaysOneCurrentCreditPerSource(j: Journal): bool =
  currentLegacy(j).every(l => not(jointSource(j, l.source))
    and currentLegacy(j).select(o => o.source == l.source).length() == 1)
pure def alwaysCurrentRecordsAreDisjoint(j: Journal): bool =
  liveRecords(j).every(a => liveRecords(j).every(b => a.digest == b.digest
    or (a.sources.intersect(b.sources).size() == 0 and a.claims.intersect(b.claims).size() == 0)))
pure def alwaysRecordsAreUnique(j: Journal): bool =
  j.lastSequence >= 0 and j.records.every(r => r.digest > 0 and r.assessmentKey > 0 and r.sequence > 0 and r.sequence <= j.lastSequence
    and j.records.select(o => o.digest == r.digest).length() == 1
    and j.records.select(o => o.assessmentKey == r.assessmentKey).length() == 1 and reasonMatches(r)
    and (r.claims.size() > 0 implies r.units.length() > 0) and r.units.every(u => u.size() > 0 and u.subseteq(r.claims)))
pure def alwaysPredecessorsAreRetiredAndEarlier(j: Journal): bool =
  j.records.every(r => r.parents.forall(p => j.retired.contains(p) and recordOf(j, p).digest > 0
    and recordOf(j, p).sequence < r.sequence and recordOf(j, p).sources.subseteq(r.sources))
    and r.legacyParents.forall(d => j.legacyRetired.contains(d)
      and j.legacy.some(l => l.digest == d and r.sources.contains(l.source))))
pure def alwaysRetiredWereRecorded(j: Journal): bool =
  j.retired.forall(d => recordOf(j, d).digest > 0) and j.legacyRetired.forall(d => j.legacy.some(l => l.digest == d))
pure def sameRecord(a: JointRecord, b: JointRecord): bool =
  a.digest == b.digest and a.assessmentKey == b.assessmentKey and a.project == b.project and a.sequence == b.sequence
    and a.revisionReason == b.revisionReason and sameSet(a.sources, b.sources) and sameSet(a.claims, b.claims)
    and sameSet(a.parents, b.parents) and sameSet(a.legacyParents, b.legacyParents)
    and a.units.length() == b.units.length()
pure def stepJournalIsAppendOnly(before: Journal, after: Journal): bool =
  before.records.every(r => after.records.some(a => sameRecord(a, r)))
    and before.legacy.every(l => after.legacy.includes(l))
    and before.retired.subseteq(after.retired) and before.legacyRetired.subseteq(after.legacyRetired)
    and after.lastSequence >= before.lastSequence and after.fence >= before.fence
pure def stepGroupsOnlyMerge(before: Journal, after: Journal): bool =
  liveRecords(before).every(r => not(after.retired.contains(r.digest))
    or after.records.some(n => n.parents.contains(r.digest) and r.sources.subseteq(n.sources)))
pure def sometimesMerged(j: Journal): bool = j.records.some(r => r.parents.size() > 1)
pure def sometimesCorrected(j: Journal): bool =
  j.records.some(r => r.parents.size() == 1 and r.revisionReason != "" and not(j.retired.contains(r.digest)))
pure def sometimesSecondRoot(j: Journal): bool = liveRecords(j).length() > 1
pure def sometimesClaimlessGroupRecorded(j: Journal): bool = j.records.some(r => r.claims.size() == 0)
pure def sometimesLegacyConsumed(j: Journal): bool =
  j.records.some(r => r.legacyParents.size() > 0) and currentLegacy(j).length() == 0 and j.legacy.length() > 0
pure val claimOne: Claim = { id: 1, carriers: Set(1), credit: 1 }
pure val claimTwo: Claim = { id: 2, carriers: Set(1, 2), credit: 1 }
pure val claimThree: Claim = { id: 3, carriers: Set(2), credit: 2 }
pure val evidenceOne: Evidence = { project: 1, accepted: List(1), claims: List(claimOne), limitations: false }
pure val evidenceTwo: Evidence = { project: 1, accepted: List(2), claims: List(claimThree), limitations: false }
pure val evidenceJoint: Evidence = { project: 1, accepted: List(1, 2), claims: List(claimOne, claimTwo, claimThree), limitations: false }
pure val eValues = Set(evidenceOne, evidenceTwo, evidenceJoint, { ...evidenceJoint, limitations: true },
  { ...evidenceJoint, claims: List(claimOne, { ...claimTwo, credit: 2 }, claimThree) },
  { ...evidenceJoint, accepted: List(2, 1) }, { project: 1, accepted: List(3), claims: List(), limitations: false })
pure val recordOne: JointRecord = { digest: 1, assessmentKey: 1, project: 1, sources: Set(1), claims: Set(1),
  units: List(Set(1)), parents: Set(), legacyParents: Set(), revisionReason: "", sequence: 0 }
pure val rValues = Set(recordOne, { ...recordOne, legacyParents: Set(11), revisionReason: "legacy" },
  { ...recordOne, digest: 2, assessmentKey: 2, sources: Set(2), claims: Set(3), units: List(Set(3)) },
  { ...recordOne, digest: 3, assessmentKey: 3, sources: Set(1, 2), claims: Set(1, 2, 3), units: List(Set(1, 2), Set(3)),
    parents: Set(1, 2), revisionReason: "merge" },
  { ...recordOne, digest: 4, assessmentKey: 4, sources: Set(1, 2), claims: Set(1, 2, 3), units: List(Set(1, 2, 3)),
    parents: Set(1), revisionReason: "merge" },
  { ...recordOne, digest: 5, assessmentKey: 5, parents: Set(1), revisionReason: "correction" },
  { ...recordOne, digest: 6, assessmentKey: 6, sources: Set(1, 2), claims: Set(1, 2, 3), units: List(Set(1, 2), Set(2, 3)) },
  { ...recordOne, digest: 7, assessmentKey: 7, sources: Set(3), claims: Set(), units: List() })
pure val lValues = Set({ digest: 11, source: 1 }, { digest: 12, source: 2 }, { digest: 13, source: 1 })
pure val kindValues = Set({ multiSource: false, indirect: false, noChangePromotion: false },
  { multiSource: true, indirect: false, noChangePromotion: false }, { multiSource: false, indirect: true, noChangePromotion: false },
  { multiSource: false, indirect: false, noChangePromotion: true })
pure val changeValues = Set({ delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true },
  { delivery: 2, kind: I::Suspend, sourceTime: 2, hasAccount: true, validTime: true })
pure val capturedValues = Set(1, 2)
pure val firstValues = Set(0, 1)
pure val laterValues = Set(1, 2)
pure val jValues = Set(initial)
pure val weight_appendJoint = 8
pure val weight_appendLegacy = 3
```
