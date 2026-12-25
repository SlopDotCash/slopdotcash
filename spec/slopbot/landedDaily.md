# Size new merges after each collection

Operator decision, 23 December 2026: the [size of what a merge
landed](./landedSize.md) is worked out after each data collection, with nobody
involved. The collection writes a list of the merges it read. A separate
program reads that list and the local Git copies, sizes the merges that have no
size yet, and keeps the sizes in one file on the data server that the next
snapshot reads. It asks GitHub for nothing and publishes nothing.

## Story: Size new merges with nobody involved

> As the operator, I want every large new merge sized after the collection that
> read it, within a spending limit, so that nobody runs, watches or restarts
> anything and site data never waits for a size.

### Only a merge from January 2027 on, of 300 lines or more and without a size, asks for one

Time is the merge time in UTC. A merge that has its size, or that was given the
standard size for a stated reason, is final and is never asked again.

```quint
pure val sizingFromMs = 1798761600000
pure val listedLines = 300
pure def asksForSize(mergedAtMs: int, pullLines: int, final: bool): bool =
  not(final) and mergedAtMs >= sizingFromMs and pullLines >= listedLines
pure def lawNothingBeforeJanuary(mergedAtMs: int, pullLines: int): bool =
  mergedAtMs < sizingFromMs implies not(asksForSize(mergedAtMs, pullLines, false))
pure def lawFinalIsNeverAskedAgain(mergedAtMs: int, pullLines: int): bool = not(asksForSize(mergedAtMs, pullLines, true))
pure val mergedAtMsValues = Set(1798761599999, 1798761600000, 1801440000000)
pure val pullLinesValues = Set(0, 299, 300, 9000)
```

### The list is written while the collection runs, and a list that cannot be written never stops it

The collection writes the list once its listing and evidence are read, and
again when everything is read. Sizing can then run beside the rest of a long
read, so the last merges of a month can have a size before the read that closes
the month is scored. The list holds each merge commit, and the text and line
count of each merge of 300 lines or more. A merge GitHub gave no merge commit
for is left out until a later collection has one. A failure to write the list
is logged, and the collection goes on.

```quint
type ListWrite = ListWritten | ListNotWritten
pure def collectionGoesOn(write: ListWrite): bool = match write {
  | ListWritten => true
  | ListNotWritten => true
}
pure def lawListNeverStopsACollection(write: ListWrite): bool = collectionGoesOn(write)
pure val writeValues: Set[ListWrite] = Set(ListWritten, ListNotWritten)
```

### A spending limit stops new merges, for the day and for the month

Spending is what the model service reports for each call, kept by UTC day. An
answered merge whose cost the service did not report counts as 20 cents. When
the day or the month has reached its limit, no further merge is sent to a
model, and the rest wait for the next day or month. A merge already being read
is finished, so a limit can be passed by the few merges in progress. A merge
that needs no model still gets its standard size.

```quint
pure val unreportedMicroUsd = 200000
pure def chargedMicroUsd(answered: bool, reportedMicroUsd: int): int =
  if (answered and reportedMicroUsd == 0) unreportedMicroUsd else reportedMicroUsd
pure def maySpend(dayMicroUsd: int, dayLimit: int, monthMicroUsd: int, monthLimit: int): bool =
  dayMicroUsd < dayLimit and monthMicroUsd < monthLimit
pure def lawADayAtItsLimitSpendsNothing(dayLimit: int, monthMicroUsd: int, monthLimit: int): bool =
  not(maySpend(dayLimit, dayLimit, monthMicroUsd, monthLimit))
pure def lawAMonthAtItsLimitSpendsNothing(dayMicroUsd: int, dayLimit: int, monthLimit: int): bool =
  not(maySpend(dayMicroUsd, dayLimit, monthLimit, monthLimit))
pure def lawAnAnswerIsNeverFree(reportedMicroUsd: int): bool =
  reportedMicroUsd >= 0 implies chargedMicroUsd(true, reportedMicroUsd) > 0
pure val dayMicroUsdValues = Set(0, 4999999, 5000000)
pure val dayLimitValues = Set(0, 5000000)
pure val monthMicroUsdValues = Set(0, 59999999, 60000000)
pure val monthLimitValues = Set(0, 60000000)
pure val reportedMicroUsdValues = Set(0, 1, 20000)
```

### A merge that keeps failing on its own steps aside and is tried once a day

A merge without an answer waits and is asked again by the next run. A failure
is the merge's own when its change could not be read, when the model service
answered without a usable size, or when the same run sized another merge. After
six failures of its own a merge is tried once a day and no longer counts as
waiting, so one odd merge never raises an alarm about the rest. It still has
the standard size until it gets an answer.

```quint
pure val ownFailureLimit = 6
pure val dayMs = 86400000
pure def failureIsOwn(serviceFailed: bool, anotherWasSized: bool): bool = not(serviceFailed) or anotherWasSized
pure def lawAnOutageIsNobodysFailure(serviceFailed: bool): bool = serviceFailed implies not(failureIsOwn(serviceFailed, false))
pure def triedNow(ownFailures: int, sinceLastTryMs: int): bool = ownFailures < ownFailureLimit or sinceLastTryMs >= dayMs
pure def countsAsWaiting(ownFailures: int): bool = ownFailures < ownFailureLimit
pure def lawWaitingIsAlwaysTried(ownFailures: int, sinceLastTryMs: int): bool =
  countsAsWaiting(ownFailures) implies triedNow(ownFailures, sinceLastTryMs)
pure def lawNoMergeIsGivenUp(ownFailures: int): bool = triedNow(ownFailures, dayMs)
pure val ownFailuresValues = Set(0, 5, 6, 40)
pure val sinceLastTryMsValues = Set(0, 86399999, 86400000)
```

### Each run says whether sizing works, and why not in the service's own words

A run that ended any merge works. A run with no merge left waiting is idle. A
run that ended none while merges wait is blocked, and names the reason: the
limit reached, or the message the model service sent, with anything that looks
like a key taken out. The data server raises one alarm when no run has worked
or been idle for 24 hours, and one more when sizing works again.

```quint
type SizingRun = SizingWorks | SizingIdle | SizingBlocked
pure def runOf(ended: int, waiting: int): SizingRun =
  if (ended > 0) SizingWorks else if (waiting <= 0) SizingIdle else SizingBlocked
pure def lawBlockedOnlyWhileMergesWait(ended: int, waiting: int): bool = runOf(ended, waiting) == SizingBlocked implies waiting > 0
pure def lawProgressIsNeverBlocked(waiting: int): bool = runOf(1, waiting) == SizingWorks
pure val endedValues = Set(0, 1, 30)
pure val waitingValues = Set(0, 1, 400)
```
