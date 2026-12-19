# Read the first history pages ahead of the in-order reader

The operator decision of 21 November 2026 (main PRD section 9; development
7f71c6ce9, main `bcdaf1161`, development pull request 3222 `e34d7edad`): the
value collection may read the first history pages of its outcomes ahead of the
in-order reader, a bounded number at once and within a bounded window in front
of the loop, to save waiting. Source `scripts/value-ingestion.ts`
(`loadValueInputs`, `warmFirstHistoryPages`, `valueFeedConcurrency`),
`scripts/value-history-prefetch.test.ts` and development's own model
`formal/models/slopbot/value_history_warmup.qnt`.

One instance is one collection's read of the histories of its outcomes, in
the order the collection lists them, numbered from 1. The reading of one
outcome's history, its pages, boundaries and selection, is the
[value history selection](./valueHistory.md); this machine only says which
first pages may come from a read-ahead and that a read-ahead decides
nothing. The shell keys each warmed page by the outcome's position and the
exact arguments of its first read (repository, pull request number,
repository node ID), and the in-order reader takes an empty warmed page only
for its own first read with those arguments: the first joint page (from
sequence 0, no fixed boundary) and, after an empty joint history, the first
single page. A page that carries records is read again in the loop's turn so
records published or replaced during the loop are read live.

## Story: Save waiting on the first history pages without changing a decision

> As an operator collecting value, I want the first history page of each
> outcome read ahead a few at a time within a bounded window beside the loop,
> so a collection waits less without reading stale records far ahead, while
> every decision, hold and reported failure stays exactly what the reader
> that reads one page at a time would give.

### First history pages may be read ahead beside the loop within a bounded window and decide nothing

The concurrency is `SLOP_VALUE_FEED_CONCURRENCY`: one or two digits, from
1 to 16, 1 when unset (the release sets 6); any other value stops the
collection before it reads any history. With 1, or with no outcomes, nothing is read
ahead and read-ahead stays disabled once the run begins. Otherwise, after each outcome's repository is resolved once, in
order (one that cannot be resolved is left to the in-order reader, as is
every outcome of a repository that failed before), read-ahead runs beside
the loop, staying at most `2 * concurrency` outcomes in front of the loop's
current position and sharing the `concurrency` limit with the loop. Each read
takes an outcome strictly ahead of the loop within the window: its first joint
page and, when that joint history is empty (no records, no continuation, a
total of 0) and nothing has failed, its first single page. A read-ahead
that fails is dropped and ends the read-ahead: no further outcome is
started, the reads already running finish, and nothing is reported.

```quint
type ReadAheadPhase = Unconfigured | Running | ReadFailed | AllRead
type ReadAhead = { phase: ReadAheadPhase, concurrency: int, outcomeCount: int, at: int, reading: Set[int],
  warmed: Set[int], empty: Set[int], dropped: Set[int], taken: Set[int], live: Set[int], failedAt: int, aheadOff: bool }
pure val maxConcurrency = 16
pure val initial: ReadAhead = { phase: Unconfigured, concurrency: 1, outcomeCount: 0, at: 0, reading: Set(),
  warmed: Set(), empty: Set(), dropped: Set(), taken: Set(), live: Set(), failedAt: 0, aheadOff: false }
pure def validConcurrency(concurrency: int): bool = concurrency >= 1 and concurrency <= maxConcurrency
pure def readsAhead(concurrency: int, outcomeCount: int): bool = concurrency > 1 and outcomeCount > 0
pure def readAheadWindow(concurrency: int): int = 2 * concurrency
pure def started(r: ReadAhead): Set[int] = r.reading.union(r.warmed).union(r.dropped)
pure def canBegin(r: ReadAhead, concurrency: int, outcomeCount: int): bool =
  r.phase == Unconfigured and validConcurrency(concurrency) and outcomeCount >= 0
pure def begin(r: ReadAhead, concurrency: int, outcomeCount: int): ReadAhead =
  { ...r, phase: Running, concurrency: concurrency, outcomeCount: outcomeCount,
    aheadOff: not(readsAhead(concurrency, outcomeCount)) }
pure def canStartRead(r: ReadAhead, position: int): bool =
  r.phase == Running and not(r.aheadOff) and r.dropped.size() == 0 and position > r.at and
    position <= r.outcomeCount and position <= r.at + readAheadWindow(r.concurrency) and
    not(started(r).contains(position)) and r.reading.size() < r.concurrency
pure def startRead(r: ReadAhead, position: int): ReadAhead =
  { ...r, reading: r.reading.union(Set(position)) }
pure def canFinishRead(r: ReadAhead, position: int, isEmpty: bool): bool =
  r.phase == Running and r.reading.contains(position)
pure def finishRead(r: ReadAhead, position: int, isEmpty: bool): ReadAhead =
  { ...r, reading: r.reading.exclude(Set(position)), warmed: r.warmed.union(Set(position)),
    empty: if (isEmpty) r.empty.union(Set(position)) else r.empty }
pure def canDropRead(r: ReadAhead, position: int): bool =
  r.phase == Running and r.reading.contains(position)
pure def dropRead(r: ReadAhead, position: int): ReadAhead =
  { ...r, reading: r.reading.exclude(Set(position)), dropped: r.dropped.union(Set(position)), aheadOff: true }
pure def alwaysConcurrencyInRange(r: ReadAhead): bool = validConcurrency(r.concurrency) and r.outcomeCount >= 0
pure def alwaysReadsWithinConcurrency(r: ReadAhead): bool = r.reading.size() <= r.concurrency
pure def alwaysReadsWithinWindow(r: ReadAhead): bool =
  r.reading.forall(p => p >= 1 and p <= r.outcomeCount and p <= r.at + readAheadWindow(r.concurrency))
pure def alwaysNoReadsWhenFinished(r: ReadAhead): bool = r.phase == AllRead implies r.reading.size() == 0
pure def alwaysSetsDisjoint(r: ReadAhead): bool =
  r.reading.intersect(r.warmed).size() == 0 and r.reading.intersect(r.dropped).size() == 0 and
    r.warmed.intersect(r.dropped).size() == 0 and r.empty.subseteq(r.warmed)
pure def alwaysNoReadAheadWithoutConcurrency(r: ReadAhead): bool =
  ((r.phase == Unconfigured or not(readsAhead(r.concurrency, r.outcomeCount))) implies
    (r.reading.size() == 0 and r.warmed.size() == 0 and r.empty.size() == 0 and r.dropped.size() == 0)) and
    ((r.phase != Unconfigured and not(readsAhead(r.concurrency, r.outcomeCount))) implies r.aheadOff)
pure def stepNoReadStartsAfterADrop(before: ReadAhead, via: str, after: ReadAhead): bool =
  via == "startRead" implies before.dropped.size() == 0
pure def lawInvalidConcurrencyReadsNothing(concurrency: int, outcomeCount: int): bool =
  not(validConcurrency(concurrency)) implies not(canBegin(initial, concurrency, outcomeCount))
pure def sometimesReadAheadFull(r: ReadAhead): bool = r.phase == Running and r.reading.size() == r.concurrency and r.concurrency > 1
pure def sometimesReadAheadDropped(r: ReadAhead): bool = r.phase == Running and r.dropped.size() > 0 and r.warmed.size() > 0
```

### The in-order reader takes each empty warmed page once and reads every other page itself

The in-order reader advances through the outcomes in order (starting at position
0 before a run begins, recording only outcomes from `1` to its current position
so every earlier outcome is decided before moving on, leaving `at` decided once
the current outcome finishes and `at - 1` while it is still undecided) and
decides them as
the reader without read-ahead does: for an outcome whose first pages were
warmed and empty it takes them, once; for any other outcome — one with records,
a dropped one, or one not read ahead — it waits for any in-flight read of that
outcome to finish and reads it live under the same concurrency limit, so no
outcome has an active read-ahead while already read live.
A failure is reported only by the in-order reader, for its own read of its
current outcome, so it is the first failure in outcome order, as without
read-ahead. A read-ahead records nothing, decides nothing and reports
nothing (one structured line counts the window, unresolved targets, pages
warmed and any first drop).

```quint
pure def decidedOutcomes(r: ReadAhead): Set[int] = r.taken.union(r.live).exclude(Set(r.failedAt))
pure def canAdvance(r: ReadAhead): bool =
  r.phase == Running and r.at < r.outcomeCount and decidedOutcomes(r).size() == r.at
pure def advance(r: ReadAhead): ReadAhead = { ...r, at: r.at + 1 }
pure def currentUndecided(r: ReadAhead): bool =
  r.phase == Running and r.at > 0 and not(decidedOutcomes(r).contains(r.at))
pure def canTakeWarmed(r: ReadAhead): bool = currentUndecided(r) and r.empty.contains(r.at)
pure def takeWarmed(r: ReadAhead): ReadAhead = { ...r, taken: r.taken.union(Set(r.at)) }
pure def canReadLive(r: ReadAhead): bool =
  currentUndecided(r) and not(r.empty.contains(r.at)) and not(r.reading.contains(r.at)) and r.reading.size() < r.concurrency
pure def readLive(r: ReadAhead): ReadAhead = { ...r, live: r.live.union(Set(r.at)) }
pure def canFailRead(r: ReadAhead): bool =
  currentUndecided(r) and not(r.empty.contains(r.at)) and not(r.reading.contains(r.at)) and r.reading.size() < r.concurrency
pure def failRead(r: ReadAhead): ReadAhead =
  { ...r, live: r.live.union(Set(r.at)), failedAt: r.at, phase: ReadFailed }
pure def canFinishAll(r: ReadAhead): bool =
  r.phase == Running and r.at == r.outcomeCount and decidedOutcomes(r).size() == r.outcomeCount and r.reading.size() == 0
pure def finishAll(r: ReadAhead): ReadAhead = { ...r, phase: AllRead }
pure def alwaysDecidedInOrder(r: ReadAhead): bool =
  r.at >= 0 and r.at <= r.outcomeCount and (r.phase == Unconfigured implies r.at == 0) and
    r.taken.forall(p => p >= 1 and p <= r.at) and r.live.forall(p => p >= 1 and p <= r.at) and
    decidedOutcomes(r).forall(p => p >= 1 and p <= r.at) and
    (r.at == 0 implies decidedOutcomes(r).size() == 0) and
    (r.at > 0 implies (if (decidedOutcomes(r).contains(r.at)) decidedOutcomes(r).size() == r.at else decidedOutcomes(r).size() == r.at - 1))
pure def alwaysEachPageReadOnce(r: ReadAhead): bool =
  r.taken.intersect(r.live).size() == 0 and r.taken.subseteq(r.empty) and r.live.intersect(r.empty).size() == 0 and
    r.reading.intersect(r.live).size() == 0
pure def alwaysOnlyTheLoopReportsAFailure(r: ReadAhead): bool =
  (r.failedAt != 0 iff r.phase == ReadFailed) and
    (r.failedAt != 0 implies (r.failedAt == r.at and r.live.contains(r.failedAt)))
pure def alwaysAllReadDecidesEvery(r: ReadAhead): bool =
  r.phase == AllRead implies decidedOutcomes(r).size() == r.outcomeCount
pure def stepReadAheadDecidesNothing(before: ReadAhead, via: str, after: ReadAhead): bool =
  (via == "startRead" or via == "finishRead" or via == "dropRead") implies
    (after.taken.subseteq(before.taken) and before.taken.subseteq(after.taken) and after.live.subseteq(before.live) and
      before.live.subseteq(after.live) and after.at == before.at and after.failedAt == before.failedAt)
pure def sometimesSequentialOnly(r: ReadAhead): bool = r.phase == AllRead and r.outcomeCount > 0 and r.warmed.size() == 0
pure def sometimesEveryPageTaken(r: ReadAhead): bool = r.phase == AllRead and r.outcomeCount > 0 and r.taken.size() == r.outcomeCount
pure def sometimesDroppedPageReadAgain(r: ReadAhead): bool =
  r.phase == AllRead and r.taken.size() > 0 and r.dropped.subseteq(r.live) and r.dropped.size() > 0
pure def sometimesNonEmptyReadAgain(r: ReadAhead): bool =
  r.phase == AllRead and r.warmed.exclude(r.empty).size() > 0 and r.warmed.exclude(r.empty).subseteq(r.live)
pure def sometimesFailureAfterWarmedPage(r: ReadAhead): bool = r.phase == ReadFailed and r.taken.size() > 0
```

### A collection answers every history page from one copy of each repository's journals when the feed serves them

The operator decision of 1 December 2026: a collection asked the feed
about every outcome, two requests each, to read two journals of about 1,600
records. When the feed serves whole journals
([public feeds](./publicFeeds.md), "A whole-journal page serves one
registered repository's records up to a through bound"), the collection
reads, before its first outcome and once for each repository its outcomes
name, that repository's work-unit journal and then its value journal, and
the in-order reader takes every history page of those repositories from
that copy instead of the feed. A page from the copy is the page the feed
would answer at the copy's boundary: a single history is the repository's
value records with that pull request number, in sequence order; a joint
history is every copied record that names the pull request as a source
together with all of its predecessors, counted whole, under the copy's
through sequence. Every work-unit journal of one collection is read at the
through sequence of the first, and each value journal after its
repository's work-unit journal, so a joint record never names an earlier
value record the copy lacks. A journal is copied only whole: its rows rise
in sequence up to the boundary, every record's bytes match its digest,
their count is the promised total and every predecessor a record names is
in the copy. The copy is kept for the whole collection, and records
published after it are for the next collection. The delta's own check reads
the same copy the first pass read, at the same through sequence, and asks for
no journal again (operator decision, 19 December 2026). With the copy no
history page is read ahead.

The copy only saves requests, so it never fails a collection. The
collection decides once, before its first outcome, whether it uses the
copy. It does not when `SLOP_VALUE_JOURNAL_COPY` is `0` (unset means on;
the release does not set it), when an outcome's repository cannot be
resolved, or when any journal request or check fails: the feed does not
serve whole journals, an outage outlasts the feed's retries, a page fails
a check above, or a later repository is refused. It then drops whatever it
copied, prints one structured line `value_history_journal_not_used` with
the reason, and reads page by page with read-ahead as above, so a bad row
for a pull request outside the census costs nothing that reading page by
page would not. A repository met later that is not in the copy, such as a
joint member's repository with no outcome of its own, is read page by
page. With the copy, one structured line counts the repositories, requests
and records copied and the pages still read from the feed.

```quint
pure def copyComplete(rowCount: int, promised: int, lastSequence: int, copyThrough: int): bool =
  rowCount >= 0 and rowCount == promised and lastSequence <= copyThrough
pure def copyAnswers(throughAsked: bool, askedThrough: int, copyThrough: int): bool =
  not(throughAsked) or askedThrough == copyThrough
pure def copyReadsAhead(copied: bool, concurrency: int, outcomeCount: int): bool =
  not(copied) and readsAhead(concurrency, outcomeCount)
pure def lawShortCopyRefused(rowCount: int, promised: int, lastSequence: int, copyThrough: int): bool =
  (rowCount != promised or lastSequence > copyThrough) implies not(copyComplete(rowCount, promised, lastSequence, copyThrough))
pure def lawCopyKeepsOneBoundary(askedThrough: int, copyThrough: int): bool =
  askedThrough != copyThrough implies not(copyAnswers(true, askedThrough, copyThrough))
pure def lawCopyReadsNothingAhead(concurrency: int, outcomeCount: int): bool =
  not(copyReadsAhead(true, concurrency, outcomeCount))
```

### With the copy, pull request evidence is collected a few reads ahead of the in-order reader, which alone decides

The operator asked on 18 December 2026 for a collection to take one to two
hours. That day it decided about 4,400 recorded pull requests one at a time,
two seconds of GitHub reads each. With the copy the collection knows, before
it reaches an outcome, which evidence that outcome needs, because the copy
holds every history: the members of its current joint record, or the pull
request its own record names. It collects that evidence beside the loop, in
outcome order, with at most `evidenceReaders` collections and at most
`evidenceReaders` GitHub requests in flight for the whole stage, the loop's
own included, and at most `evidenceWindow` collections started that the loop
has not taken. Nothing is collected ahead for a saved decision that is
reused, for an outcome with no record, or, before the loop has confirmed
that every member is available, for a joint record with a member outside the
census. Without the copy, and for one outcome, nothing is collected ahead.

The in-order reader decides every outcome in its turn, from the same
evidence, with the same checks, and writes every decision, hold and
diagnostic itself. It takes each collection once. A collection that failed
is the failure of the outcome that takes it, so the first failure in outcome
order is the one reported, a transient GitHub failure has already had its
retries, and a collection nobody takes reports nothing. Two collections that
need the same pull request share one read of it; if that read fails, the
other makes its own. Whatever is still being collected when the loop ends or
fails is interrupted.

A stage reads each repository's identity once: every pull request of one
repository is checked against that answer.

```quint
pure val evidenceReaders = 4
pure val evidenceWindow = 8
pure def evidenceAhead(copied: bool, outcomeCount: int): bool = copied and outcomeCount > 1
pure def evidenceStarts(outstanding: int): bool = outstanding < evidenceWindow
pure def lawEvidenceNeedsTheCopy(outcomeCount: int): bool = not(evidenceAhead(false, outcomeCount))
pure def lawEvidenceStaysInWindow(outstanding: int): bool =
  evidenceStarts(outstanding) implies outstanding + 1 <= evidenceWindow
```

### Simulation samples cover no read-ahead, a bounded window, a non-empty page and a dropped one

These sets bound simulation only.

```quint
pure val concurrencyValues = Set(1, 2, 16, 0, 17)
pure val outcomeCountValues = Set(0, 3)
pure val positionValues = Set(1, 2, 3)
pure val isEmptyValues = Set(false, true)
pure val eval_witness_sometimesReadAheadFull = (("begin", 2, 3), ("startRead", 1), ("startRead", 2))
pure val eval_witness_sometimesReadAheadDropped = (("begin", 2, 3), ("startRead", 1), ("startRead", 2),
  ("finishRead", 1, true), ("dropRead", 2))
pure val eval_witness_sometimesDroppedPageReadAgain = (("begin", 2, 3), ("startRead", 1), ("startRead", 2),
  ("dropRead", 2), ("finishRead", 1, true), "advance", "takeWarmed", "advance", "readLive", "advance", "readLive", "finishAll")
pure val eval_witness_sometimesNonEmptyReadAgain = (("begin", 2, 3), ("startRead", 1), ("finishRead", 1, false),
  "advance", "readLive", "advance", "readLive", "advance", "readLive", "finishAll")
pure val eval_witness_sometimesFailureAfterWarmedPage = (("begin", 2, 3), ("startRead", 1), ("startRead", 2),
  ("dropRead", 2), ("finishRead", 1, true), "advance", "takeWarmed", "advance", "failRead")
pure val eval_witness_sometimesEveryPageTaken = (("begin", 2, 3), ("startRead", 1), ("startRead", 2),
  ("finishRead", 1, true), ("startRead", 3), ("finishRead", 3, true), ("finishRead", 2, true),
  "advance", "takeWarmed", "advance", "takeWarmed", "advance", "takeWarmed", "finishAll")
pure val eval_witness_sometimesSequentialOnly = (("begin", 1, 3), "advance", "readLive", "advance", "readLive", "advance", "readLive", "finishAll")
```
