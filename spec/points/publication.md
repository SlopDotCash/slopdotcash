# Publish only an exact extension of the Points journal

PRD sections 2, 7 and 12 require public history to follow the append-only
journal. This model incorporates the `journal_publication` scenarios at
legacy main commit `8d14a9692b998ee3f4479725b6323125f11f11be`.

The [Points journal](./journal.md) supplies the authoritative records. The
publication service observes verified snapshots of that journal and has no
permission to write it. Each snapshot record binds its immutable identity and
a digest of its complete canonical bytes. Actual digest verification, object
publication and atomic compare-and-publish need storage conformance. A
candidate is staged only from a [source census](./census.md) that is ready
for publication while no [historical import](./historicalImport.md) holds
publication; both are observed from their machines at staging.

## Story: Keep published history stable when imports race or fail

### A publisher stages a candidate without changing what readers see

```quint
import census as C from "./census"
type PublishedRecord = { id: int, digest: str }
type PublicationPhase = Idle | Staged | Rejected | Interrupted | Published
type Publication = { phase: PublicationPhase, canonical: List[PublishedRecord], visible: List[PublishedRecord], staged: List[PublishedRecord],
  revision: int, preparedAt: int }
type PrefixCheck = { offset: int, exact: bool }
pure val firstRecord: PublishedRecord = { id: 1, digest: "first" }
pure val secondRecord: PublishedRecord = { id: 2, digest: "second" }
pure val thirdRecord: PublishedRecord = { id: 3, digest: "third" }
pure val absentRecord: PublishedRecord = { id: 0, digest: "" }
pure val initial: Publication = { phase: Idle, canonical: List(firstRecord), visible: List(firstRecord), staged: List(), revision: 1, preparedAt: 0 }
pure def canStage(p: Publication, censusPhase: C::CensusPhase, historicalHold: bool): bool =
  p.phase != Staged and censusPhase == C::ReadyForPublication and not(historicalHold)
pure def stage(p: Publication, candidate: List[PublishedRecord], censusPhase: C::CensusPhase, historicalHold: bool): Publication =
  { ...p, phase: Staged, staged: candidate, preparedAt: p.revision }
```

### An admissible candidate preserves every public record in exact order

A shorter, reordered, duplicate or changed public history is rejected. A
candidate must also be an exact prefix of the observed canonical journal.
The same already-published bytes are a valid no-op. A candidate that races an
intervening publication must prepare again against the current revision.

```quint
pure def exactPrefix(prefix: List[PublishedRecord], full: List[PublishedRecord]): bool =
  val checked = prefix.foldl({ offset: 0, exact: true }, (acc, row) =>
    { offset: acc.offset + 1, exact: acc.exact and row == full.nthOr(acc.offset, absentRecord) })
  prefix.length() <= full.length() and checked.exact
pure def uniqueRecords(records: List[PublishedRecord]): bool = records.every(record =>
  record.id > 0 and record.digest != "" and records.select(other => other.id == record.id).length() == 1)
pure def admissiblePublication(p: Publication, candidate: List[PublishedRecord]): bool =
  exactPrefix(p.visible, candidate) and exactPrefix(candidate, p.canonical) and uniqueRecords(candidate)
pure def canObserveCanonical(p: Publication, snapshot: List[PublishedRecord], verified: bool): bool =
  verified and exactPrefix(p.canonical, snapshot) and uniqueRecords(snapshot)
pure def observeCanonical(p: Publication, snapshot: List[PublishedRecord], verified: bool): Publication =
  { ...p, canonical: snapshot }
pure def canPublish(p: Publication): bool = p.phase == Staged and p.preparedAt == p.revision
  and admissiblePublication(p, p.staged)
pure def publish(p: Publication): Publication = { ...p, phase: Published, visible: p.staged, staged: List(),
  revision: if (p.visible == p.staged) p.revision else p.revision + 1, preparedAt: 0 }
pure def canPublishConcurrent(p: Publication, candidate: List[PublishedRecord]): bool = admissiblePublication(p, candidate)
  and candidate.length() > p.visible.length()
pure def publishConcurrent(p: Publication, candidate: List[PublishedRecord]): Publication =
  { ...p, visible: candidate, revision: p.revision + 1 }
```

### Refusal and interruption leave the public history untouched

```quint
pure def canReject(p: Publication): bool = p.phase == Staged and not(canPublish(p))
pure def reject(p: Publication): Publication = { ...p, phase: Rejected, staged: List(), preparedAt: 0 }
pure def canInterrupt(p: Publication): bool = p.phase == Staged
pure def interrupt(p: Publication): Publication = { ...p, phase: Interrupted, staged: List(), preparedAt: 0 }
pure def alwaysUniqueVisible(p: Publication): bool = uniqueRecords(p.visible)
pure def alwaysCanonicalVisible(p: Publication): bool = exactPrefix(p.visible, p.canonical)
pure def stepCanonicalObservationsOnly(before: Publication, via: str, after: Publication): bool =
  via != "observeCanonical" implies before.canonical == after.canonical
pure def stepExactHistory(before: Publication, after: Publication): bool = exactPrefix(before.visible, after.visible)
pure def stepOnlyPublicationChangesHistory(before: Publication, via: str, after: Publication): bool =
  (via != "publish" and via != "publishConcurrent") implies before.visible == after.visible
pure def sometimesExtended(p: Publication): bool = p.phase == Published and p.visible.length() > 1
pure def sometimesRejected(p: Publication): bool = p.phase == Rejected
pure def sometimesInterrupted(p: Publication): bool = p.phase == Interrupted
pure def sometimesStale(p: Publication): bool = p.phase == Staged and p.preparedAt < p.revision and not(canPublish(p))
```

### Directed witnesses exercise the exact-prefix and publication race guards

```quint
pure val snapshotValues = Set(List(firstRecord), List(firstRecord, secondRecord), List(firstRecord, secondRecord, thirdRecord), List(secondRecord))
pure val candidateValues = Set(List(firstRecord), List(firstRecord, secondRecord),
  List(secondRecord, firstRecord), List(firstRecord, thirdRecord), List(firstRecord, firstRecord),
  List({ id: 1, digest: "changed" }, secondRecord))
pure def lawRejectReorder(recordId: int): bool = (recordId > 0 and recordId != firstRecord.id) implies
  not(admissiblePublication(initial, List({ id: recordId, digest: "other" }, firstRecord)))
pure def lawRejectDuplicate(digest: str): bool = not(admissiblePublication(initial,
  List(firstRecord, { id: firstRecord.id, digest: digest })))
pure def lawRejectChanged(digest: str): bool = digest != firstRecord.digest implies
  not(admissiblePublication(initial, List({ id: firstRecord.id, digest: digest }, secondRecord)))
pure def lawStalePrepared(recordId: int): bool = recordId == secondRecord.id implies
  not(canPublish(publishConcurrent(stage(observeCanonical(initial, List(firstRecord, secondRecord), true),
    List(firstRecord), C::ReadyForPublication, false), List(firstRecord, secondRecord))))
pure def lawRejectUncommitted(recordId: int): bool = recordId == secondRecord.id implies
  not(admissiblePublication(initial, List(firstRecord, secondRecord)))
pure val recordIdValues = Set(1, 2, 3)
pure val historicalHoldValues = Set(false, true)
pure val weight_stage = 4
```

## Story: See when the published Points last took in new work

> As a contributor, I want the standings to say how recent the work they
> count is, so that I can tell standings that stopped updating from work
> that earned nothing yet.

### The published Points name the newest instant their collected work reaches

`collectedThrough` is the newest coverage
end of the published journal: the cutoff of the newest collection whose
Points it holds, and no coverage means none. A journal's `generatedAt` is
the time it was built, which a republish of an older collection or a
profiles-only refresh moves forward; `collectedThrough` moves only when a
newer collection's coverage is published. The Points summary
(`/data/points-summary.json`) carries it as an exact canonical UTC time, or
`null` without coverage, and the frontend's read of the published journal
exposes it beside `generatedAt`. The contributor standings show it as
"Counts work through" that minute in UTC, and show nothing when there is
none.

```quint
pure def collectedThrough(coverageEnds: List[int]): int =
  coverageEnds.foldl(0, (newest, end) => if (end > newest) end else newest)
pure def lawNoEndIsAfterCollectedThrough(coverageEnds: List[int]): bool =
  coverageEnds.foldl(true, (before, end) => before and end <= collectedThrough(coverageEnds))
pure def lawRepublishKeepsCollectedThrough(coverageEnds: List[int]): bool =
  collectedThrough(coverageEnds.concat(coverageEnds)) == collectedThrough(coverageEnds)
pure def lawNewerCollectionMovesCollectedThrough(coverageEnds: List[int], end: int): bool =
  end > collectedThrough(coverageEnds) implies collectedThrough(coverageEnds.append(end)) == end
pure val coverageEndsValues = Set(List(), List(3, 1, 2), List(5))
pure val endValues = Set(1, 6)
```

### Points whose work ends more than 36 hours ago are stale

Collections run daily, and one reaches the site about twelve hours after the
instant its work ends, so in ordinary operation the Points on the site are at
most about 36 hours old. Points are stale when the instant their work ends is
unknown, is more than 36 hours ago, or is more than five minutes in the
future, which allows for clocks that differ. Home uses this limit for the
contributors it shows.

```quint
pure val pointsStaleMillis = 129600000
pure val pointsClockSkewMillis = 300000
pure def pointsStale(known: bool, ageMillis: int): bool =
  not(known) or ageMillis > pointsStaleMillis or ageMillis < -pointsClockSkewMillis
pure def lawUnknownPointsAreStale(ageMillis: int): bool = pointsStale(false, ageMillis)
pure def lawPointsStaleOnlyOutsideTheLimits(ageMillis: int): bool =
  pointsStale(true, ageMillis) == (ageMillis > pointsStaleMillis or ageMillis < -pointsClockSkewMillis)
pure def lawPointsFromTheFutureAreStale(ageMillis: int): bool =
  ageMillis < -pointsClockSkewMillis implies pointsStale(true, ageMillis)
pure val ageMillisValues = Set(-300001, -300000, 0, 129600000, 129600001)
```
