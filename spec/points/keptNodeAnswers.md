# Kept node answers

Operator decision, 30 November 2026: a collection on the runner that keeps a
folder (`vars.SLOP_COLLECTOR_HOME`) keeps each pull request's and issue's
detail answer, and the next collection reuses it instead of reading GitHub
again when GitHub and Slopbot's [event log](../slopbot/eventLog.md) both show
the item unchanged. Everything after the answer (the census, hydration,
evidence and scoring) runs as before, on answers that are either live or
shown unchanged, so the snapshot is the one a full read gives. The shell is
`apps/points/src/collect/merged/kept.vibe`, wired by `apps/slopbot/src/programs/collect.vibe`; the folder is named by
`SLOP_KEPT_NODES`. Only the pull request detail, merged review and issue
detail queries are kept; every census, availability and fence query is
always read live.

## Story: Read only the pull requests and issues that changed

> As the operator, I want a collection to read again only the pull requests
> and issues that changed since the last collection, so that a refresh takes
> minutes of GitHub reads instead of hours and still publishes exactly what a
> full read would.

### A kept answer is reused only when GitHub's updatedAt is unchanged, no logged event names its item since five minutes before it was read, the log covers that time, it is under six days old, its repository still has the name it was read under, and the event log was read to its end

Before a batch is sent, the collection asks GitHub for the current
`updatedAt` of the batch's nodes in one small query, and reads the event log
from its last position to the newest sequence. A kept answer is reused only
when all of these hold: its `updatedAt` equals GitHub's current one; no
logged event names the same repository and item number at or after five
minutes before the answer was read; the log's record starts no later than
five minutes before the answer was read (the collection keeps the events of
the last seven days in the folder, read on from its last sequence, and the
record starts at the first event it read from sequence 1); it was read less
than six days ago and
not in the future; the repository in its address is one the collection
collects under that name now (a renamed or transferred repository is read
again); and the event log was read to its end in this collection. Every other
node in the batch is read live, and its answer is kept.

An item whose record does not hold together on its first read (for example, a
review GitHub no longer has because its author's account was removed, which
leaves the pull request's `updatedAt` unchanged) is read again live, never from
a kept answer, and the live answer replaces the kept one.

If reference pagination for an open issue returns a changed total count, the
bounded open-issue retry reads the first pages live and keeps those answers.
Every returned issue still needs a complete reference list from one attempt.
A kept open-issue answer is reused only when every same-repository pull
request it references still has the state the answer records; otherwise the
issue is read live and its answer is kept.

```quint
pure val maxKeptAgeMs = 518400000
pure val eventSkewMs = 300000
type Kept = { readAt: int, updatedAt: str, repository: str, number: int }
type Logged = { repository: str, number: int, receivedAt: int }
type Current = { at: int, updatedAt: str, collected: List[str], logComplete: bool, logFrom: int }
pure def namedSince(kept: Kept, events: List[Logged]): bool =
  events.some(e => e.repository == kept.repository and e.number == kept.number and e.receivedAt >= kept.readAt - eventSkewMs)
pure def reusable(kept: Kept, now: Current, events: List[Logged]): bool =
  now.logComplete and kept.readAt - eventSkewMs >= now.logFrom and kept.updatedAt == now.updatedAt and kept.readAt <= now.at and
    now.at - kept.readAt < maxKeptAgeMs and now.collected.includes(kept.repository) and
    kept.number > 0 and not(namedSince(kept, events))
pure def lawChangedItemReadLive(kept: Kept, now: Current, events: List[Logged]): bool =
  kept.updatedAt != now.updatedAt implies not(reusable(kept, now, events))
pure def lawLoggedEventReadsLive(kept: Kept, now: Current, events: List[Logged]): bool =
  namedSince(kept, events) implies not(reusable(kept, now, events))
pure def lawIncompleteLogReadsLive(kept: Kept, now: Current, events: List[Logged]): bool =
  not(now.logComplete) implies not(reusable(kept, now, events))
pure def lawAnswerBeforeTheLogReadLive(kept: Kept, now: Current, events: List[Logged]): bool =
  kept.readAt - eventSkewMs < now.logFrom implies not(reusable(kept, now, events))
pure def lawOldAnswerReadLive(kept: Kept, now: Current, events: List[Logged]): bool =
  now.at - kept.readAt >= maxKeptAgeMs implies not(reusable(kept, now, events))
pure def lawRenamedRepositoryReadLive(kept: Kept, now: Current, events: List[Logged]): bool =
  not(now.collected.includes(kept.repository)) implies not(reusable(kept, now, events))
pure val keptValues = Set({ readAt: 1000000, updatedAt: "a", repository: "o/r", number: 1 },
  { readAt: 1000000, updatedAt: "b", repository: "o/r", number: 1 }, { readAt: 200000, updatedAt: "a", repository: "o/r", number: 1 },
  { readAt: 1000000, updatedAt: "a", repository: "x/y", number: 1 }, { readAt: 1000000, updatedAt: "a", repository: "o/r", number: 0 })
pure val nowValues = Set({ at: 1100000, updatedAt: "a", collected: List("o/r"), logComplete: true, logFrom: 0 },
  { at: 1100000, updatedAt: "a", collected: List("o/r"), logComplete: false, logFrom: 0 },
  { at: 1100000, updatedAt: "a", collected: List("o/r"), logComplete: true, logFrom: 900000 },
  { at: 600000000, updatedAt: "a", collected: List("o/r"), logComplete: true, logFrom: 0 },
  { at: 900000, updatedAt: "a", collected: List("o/r"), logComplete: true, logFrom: 0 })
pure val eventsValues = Set(List(), List({ repository: "o/r", number: 1, receivedAt: 999000 }),
  List({ repository: "o/r", number: 2, receivedAt: 999000 }), List({ repository: "o/r", number: 1, receivedAt: 600000 }))
```

### A verifying collection reads every node live, counts each reusable answer that differs from GitHub's, and uses only the live answer

A collection verifies when it was asked for a full collection
(`SLOP_COLLECTION_FULL`) or when the folder records no verification in the
last seven days. It reads every node live, compares each answer the rule
above would have reused with the live one, keeps the live answer and uses
only that, and prints `kept node answers: <n> reused, <m> read live, <c>
compared, <d> differed` with the first differing node ids. A verification
that compared at least one answer and found none different records its time
in the folder, so a difference keeps the next collection verifying.
The time is recorded whether or not the collection then finishes, since the
comparison is complete once the answers were read (operator decision, 15
December 2026: collections that failed hours later left every next one
verifying).

```quint
pure val verifyEveryMs = 604800000
type Folder = { lastVerifiedAt: int, hasVerified: bool }
pure def verifies(folder: Folder, at: int, forcedFull: bool): bool =
  forcedFull or not(folder.hasVerified) or at - folder.lastVerifiedAt >= verifyEveryMs or folder.lastVerifiedAt > at
pure def usesKept(reusableAnswer: bool, verifying: bool): bool = reusableAnswer and not(verifying)
pure def lawVerifyingNeverUsesKept(reusableAnswer: bool): bool = not(usesKept(reusableAnswer, true))
pure def lawFullCollectionVerifies(folder: Folder, at: int): bool = verifies(folder, at, true)
pure def lawWeeklyVerification(folder: Folder, at: int): bool =
  (folder.hasVerified and at - folder.lastVerifiedAt >= verifyEveryMs) implies verifies(folder, at, false)
pure val folderValues = Set({ lastVerifiedAt: 0, hasVerified: false }, { lastVerifiedAt: 1000, hasVerified: true },
  { lastVerifiedAt: 605000000, hasVerified: true }, { lastVerifiedAt: 0, hasVerified: true })
pure val atValues = Set(0, 1000, 604801000, 605000000)
```
