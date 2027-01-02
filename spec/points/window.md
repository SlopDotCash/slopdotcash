# Rolling 35-day ledger

PRD section 7: the rolling ledger covers a complete 35-day window, publishes
exact bounds and record counts and deduplicates permanent GitHub IDs. Bots,
self-review, post-merge review and repeated low-value comments are excluded,
and Slopbot does not enter human rankings. A failed ingestion never publishes
an empty leaderboard. This machine follows `src/lib/leaderboard.ts`
(`SCORE_WINDOW_DAYS = 35`, window validation) and the legacy
`leaderboard_transport` and `ingestion_retry` models.

The GitHub read adapter supplies each event with its immutable ID, actor
kind, times and the census item it belongs to. The [census](./census.md)
supplies the source inventory: one refresh collects the issue and pull
request census of every repository, and publication needs every one of them
in phase `ReadyForPublication`, its terminal page read and its item count
equal to GitHub's `totalCount`, with no item in two of them; every recorded
event must belong to an item of that inventory. Passing the census state of the same refresh is
composition obligation C10. Accepted-work values come from [work units](./workUnits.md)
and the [Points journal](./journal.md).

## Story: Publish one complete window with exact counts

### A window spans exactly 35 days and never moves back

```quint
import census as C from "./census"
type WindowPhase = Building | Published | Failed
type ActorKind = Human | Bot | Slopbot
type EventKind = MergeEvent | ReviewEvent | CommentEvent | IssueEvent
type Outcome = Counted | ExcludedBot | ExcludedSelfReview | ExcludedPostMerge | ExcludedRepeat | OutsideWindow
type LedgerEvent = { id: int, source: int, kind: EventKind, actor: int, actorKind: ActorKind, prAuthor: int, at: int, mergedAt: int, repeatLowValue: bool }
type Recorded = { id: int, source: int, actor: int, outcome: Outcome }
type Window = { phase: WindowPhase, from: int, to: int, records: List[Recorded],
  publishedFrom: int, publishedTo: int, publishedCount: int, inventory: List[C::Item], censusTotal: int }
pure val windowDays = 35
pure val initial: Window = { phase: Published, from: 0, to: 35, records: List(), publishedFrom: 0, publishedTo: 35,
  publishedCount: 0, inventory: List(), censusTotal: -1 }
pure def canStart(w: Window, upper: int): bool = w.phase != Building and upper >= w.publishedTo and upper >= windowDays
pure def start(w: Window, upper: int): Window =
  { ...w, phase: Building, from: upper - windowDays, to: upper, records: List(), inventory: List(), censusTotal: -1 }
pure def alwaysExactWindow(w: Window): bool = w.to - w.from == windowDays and w.publishedTo - w.publishedFrom == windowDays
pure def alwaysBuildingAhead(w: Window): bool = w.phase == Building implies w.to >= w.publishedTo
```

### Each permanent ID is recorded once with the reason it counts or not

Every observed event is retained with its outcome. Only counted events reach
rankings; Slopbot and other bots never count.

```quint
pure def outcomeOf(w: Window, e: LedgerEvent): Outcome =
  if (e.at < w.from or e.at >= w.to) OutsideWindow
  else if (e.actorKind != Human) ExcludedBot
  else if (e.kind == ReviewEvent and e.actor == e.prAuthor) ExcludedSelfReview
  else if (e.kind == ReviewEvent and e.mergedAt > 0 and e.at >= e.mergedAt) ExcludedPostMerge
  else if (e.kind == CommentEvent and e.repeatLowValue) ExcludedRepeat
  else Counted
pure def inInventory(w: Window, source: int): bool = w.inventory.some(i => i.id == source)
pure def canObserve(w: Window, e: LedgerEvent): bool =
  w.phase == Building and e.id > 0 and e.actor > 0 and e.source > 0 and (w.censusTotal >= 0 implies inInventory(w, e.source))
pure def observe(w: Window, e: LedgerEvent): Window =
  if (w.records.some(r => r.id == e.id)) w
  else { ...w, records: w.records.append({ id: e.id, source: e.source, actor: e.actor, outcome: outcomeOf(w, e) }) }
pure def countedRecords(w: Window): int = w.records.select(r => r.outcome == Counted).length()
pure def alwaysIdsDistinct(w: Window): bool = w.records.every(r => r.id > 0 and w.records.select(o => o.id == r.id).length() == 1)
```

### Publication needs a verified complete census; a failure keeps the previous window

Every source census of the refresh must be complete by its own rules and
cover the window's first day, no item may appear in two of them, and their
union must contain the source of every event already recorded. Without it the
window never publishes, even an empty one; an empty window publishes only
when a complete census proves the inventory empty.
In `strict` mode a census whose count changes while it is read is not
complete and the window keeps the previous publication. In `full` and
`delta` modes (operator decision, 12 December 2026) the census listed again
after the change is complete by the count of that listing, and the items it
held go on the dirty list, as the [source census](./census.md) describes.

```quint
pure def censusVerified(c: C::Census): bool =
  c.phase == C::ReadyForPublication and C::alwaysCompleteWhenReady(c) and C::alwaysItemsDistinct(c) and
  c.totalCount >= 0
pure def censusItems(censuses: List[C::Census]): List[C::Item] = censuses.foldl(List(), (acc, c) => acc.concat(c.items))
pure def censusesTotal(censuses: List[C::Census]): int = censuses.foldl(0, (acc, c) => acc + c.totalCount)
pure def canCompleteCensus(w: Window, censuses: List[C::Census]): bool =
  val items = censusItems(censuses)
  w.phase == Building and w.censusTotal < 0 and censuses.length() > 0 and
  censuses.every(c => censusVerified(c) and c.lowerDay <= w.from) and
  items.every(i => items.select(o => o.id == i.id).length() == 1) and
  w.records.every(r => items.some(i => i.id == r.source))
pure def completeCensus(w: Window, censuses: List[C::Census]): Window =
  { ...w, inventory: censusItems(censuses), censusTotal: censusesTotal(censuses) }
pure def canPublish(w: Window): bool = w.phase == Building and w.censusTotal >= 0 and w.records.every(r => inInventory(w, r.source))
pure def publish(w: Window): Window =
  { ...w, phase: Published, publishedFrom: w.from, publishedTo: w.to, publishedCount: countedRecords(w) }
pure def canFailRefresh(w: Window): bool = w.phase == Building
pure def failRefresh(w: Window): Window = { ...w, phase: Failed }
pure def alwaysPublishedCountExact(w: Window): bool = w.phase == Published implies
  (w.publishedFrom == w.from and w.publishedTo == w.to and w.publishedCount == countedRecords(w))
pure def stepFailureKeepsPublished(before: Window, after: Window): bool =
  after.phase != Published implies
    (after.publishedFrom == before.publishedFrom and after.publishedTo == before.publishedTo and after.publishedCount == before.publishedCount)
pure def stepWindowNeverRegresses(before: Window, after: Window): bool = after.publishedTo >= before.publishedTo
pure def alwaysRecordsInInventory(w: Window): bool = w.censusTotal >= 0 implies
  (w.records.every(r => inInventory(w, r.source)) and w.inventory.length() == w.censusTotal)
pure def alwaysBuildingCensusReset(w: Window): bool = w.censusTotal < 0 implies w.inventory.length() == 0
pure def lawBotsNeverCount(e: LedgerEvent): bool = e.actorKind != Human implies outcomeOf({ ...initial, from: 0, to: 100 }, e) != Counted
pure def lawSelfReviewNeverCounts(e: LedgerEvent): bool = (e.kind == ReviewEvent and e.actor == e.prAuthor) implies outcomeOf({ ...initial, from: 0, to: 100 }, e) != Counted
pure def sometimesPublishedWithExclusions(w: Window): bool =
  w.phase == Published and w.publishedCount > 0 and w.records.some(r => r.outcome != Counted)
pure def sometimesFailedKeepsPrior(w: Window): bool = w.phase == Failed and w.publishedTo > 35
pure def sometimesUnverifiedNeverPublishes(w: Window): bool = w.phase == Building and w.censusTotal < 0 and w.records.length() > 0
```

### A hosted feed outage is read again on the configured delays; any other failure stops at once

Each read of an authoritative Slopbot feed (bans, penalties) and of every
value or work-unit history page fails as an outage when the transport fails,
the 30-second request times out, the body cannot be read to its end, or the
answer is 408, 429 or 500 and above, or, for an authoritative feed, 404 (a
release without the route) (`ValueFeedUnavailableError`). Such a read is sent again after each delay of
`SLOP_VALUE_FEED_RETRY_DELAYS_MS` in turn (comma-separated non-negative safe
integer milliseconds, at most 10; unset or blank means one attempt; any other
list refuses the run with `SLOP_VALUE_FEED_RETRY_DELAYS_MS is invalid`),
logging `{"event":"value_feed_retry","attempt":<n>,"delayMs":<ms>}` before
each wait. A refused or invalid answer (any other status, a redirect,
malformed JSON or a failed identity check) is never sent again. After the
last delay the outage ends the refresh as before, and the previous window
stays published (`scripts/value-ingestion.ts`, `withFeedRetry`,
`feedRetryDelays`; operator decision, 19 November 2026; main ffd4fb846,
development 7f71c6ce9). The release collector sets
`2000,10000,30000,60000`. `feedAttempt` counts the attempts already made,
from 1.

```quint
pure val maxFeedDelays = 10
pure def feedDelaysValid(delays: List[int]): bool = delays.length() <= maxFeedDelays and delays.every(d => d >= 0)
pure def feedAttempts(delays: List[int]): int = delays.length() + 1
pure def feedRetried(outage: bool, feedAttempt: int, delays: List[int]): bool =
  outage and feedAttempt >= 1 and feedAttempt < feedAttempts(delays)
pure def feedDelayBefore(feedAttempt: int, delays: List[int]): int = delays.nthOr(feedAttempt - 1, 0)
pure def lawRefusedFeedAnswerNeverRetried(feedAttempt: int, delays: List[int]): bool = not(feedRetried(false, feedAttempt, delays))
pure def lawNoDelaysIsOneAttempt(outage: bool, feedAttempt: int): bool = not(feedRetried(outage, feedAttempt, List()))
pure def lawFeedRetriesBounded(outage: bool, feedAttempt: int, delays: List[int]): bool =
  feedRetried(outage, feedAttempt, delays) implies (feedAttempt <= delays.length() and delays.length() >= 1)
pure def lawEveryConfiguredDelayIsUsed(delays: List[int]): bool =
  (delays.length() >= 1 and delays.length() <= maxFeedDelays) implies
    (feedRetried(true, delays.length(), delays) and not(feedRetried(true, delays.length() + 1, delays)))
pure def lawInvalidDelaysRefused(delays: List[int]): bool =
  (delays.length() > maxFeedDelays or delays.some(d => d < 0)) implies not(feedDelaysValid(delays))
pure val delaysValues = Set(List(), List(2000, 10000, 30000, 60000), List(0), List(-1),
  List(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))
pure val feedAttemptValues = Set(0, 1, 4, 5, 11)
```

### A pull request that stops assembly is held for the run, up to a bound that still catches a systemic fault

Assembly turns a finished collection into the window's snapshot and checks
that snapshot exactly as publication does. When either refuses and the refusal
names one or more collected pull requests that were not already held, those
pull requests are held for this run and assembly runs again from the same
collection. A refusal names a pull request by its node ID, its URL, the node
ID of one of its reviews or comments, or the digest or work unit of a value
record that covers it, in any text field of the error or in a list beside it.
A held pull request is an attribution hold with the limitation
`assembly-refused`: its value decision is set aside, every joint value record
that names it and every pull request in that record is held with it, and none
of them earns Points this run. The next collection reads them afresh. One pass
names every refused item it can reach before it stops, so many bad records
cost a few reruns. Each hold is logged with the refusal's text, and the
finished assembly logs everything it held.

Assembly stops the run when a refusal names nothing it can hold, names only
items already held, or would bring the held total, joint members included,
past the limit: the larger of one hundred and two percent of the accepted pull
requests, and never more than half of them once there are forty. Operator
decision, 16 December 2026: the fixed limit of twenty had come within five of
ending a finished thirteen-hour collection; a bound that grows with the census
still stops a fault in the rules, the feeds or GitHub's answers, which refuses
far more than two in a hundred, and a snapshot that is mostly held is never
published. Operator decision, 4 December 2026: one malformed record had ended
three collections of four to five hours in one week (30 November, 3 and
4 December); holding the one pull request keeps everyone else's data current
while the cause is fixed.

A `full` or `delta` collection that cannot read one pull request's commit
attribution or value decision from otherwise working sources holds that pull
request in the same way, and the snapshot lists it like any other; a `strict`
collection stops. A pull request that keeps ordinary credit because its evidence is
too large and its originals are its own author's ([authorship](./authorship.md)) is
not held, but it counts toward the same limit. A failure of GitHub, the registry, a feed or the collection's
budget is never about one pull request and stops every mode. A held open pull
request earns nothing in any case: it is left out of this run's work queue,
opportunity hints and open counts, and in `full` and `delta` modes so is an
open issue a refusal names. In those modes an evaluated award whose GitHub source changed or
disappeared, or that a check refuses, is left out of the run and logged, and
an account that changed its login or picture while the collection read it is
shown everywhere with its newest identity; `strict` stops for all three. Operator
decision, 16 December 2026.

The snapshot lists only the 500 newest opportunity hints, and may be at most 256 MiB
before it is split into parts. Operator decision, 16 December 2026. Of each repository's
open pull requests it lists, and its open count covers, only the 5,000 most recently updated, so a flood of
open pull requests cannot stop publication. An open pull request earns nothing, every one
is still read, and an issue that one of the others closes still shows as claimed.
Operator decision, 2 January 2027.

Every refusal about one pull request or one joint value record names the pull
requests involved: a value or joint decision that does not match the collected
accepted outcome, a joint record whose index, members, units, human or review
sources, held binding or successor disagree, a joint unit that is not
value-assessed, a review decision that no longer matches its pull request's
head, a review on an open pull request that lost its submission time, a held
joint unit's source that the finished ledger credits beyond its independent
merge minimum or a human ratification, and every check of the finished
snapshot about one ledger event, coverage row, exclusion, attribution, outcome
or queue item. A held value-context pull request is left out of the joint
context. Refusals about the run itself stop it: the policy period, the window
bounds and generation time, the registry and reward policies, the penalty,
retained-review and trace qualification feeds, the totals and the census. A
penalty is never set aside, because leaving one out would add to a standing.

```quint
pure def largerOf(a: int, b: int): int = if (a > b) a else b
pure def assemblyHoldLimit(accepted: int): int =
  if (largerOf(100, accepted / 50) < largerOf(20, accepted / 2)) largerOf(100, accepted / 50) else largerOf(20, accepted / 2)
pure def assemblyRetried(named: int, heldCount: int, accepted: int): bool =
  named >= 1 and heldCount + named <= assemblyHoldLimit(accepted)
pure def lawUnnamedRefusalStopsTheRun(heldCount: int, accepted: int): bool = not(assemblyRetried(0, heldCount, accepted))
pure def lawAssemblyHoldsBounded(named: int, heldCount: int, accepted: int): bool =
  assemblyRetried(named, heldCount, accepted) implies heldCount + named <= assemblyHoldLimit(accepted)
pure def lawNamedRefusalIsHeld(named: int, heldCount: int, accepted: int): bool =
  (named >= 1 and heldCount + named <= assemblyHoldLimit(accepted)) implies assemblyRetried(named, heldCount, accepted)
pure def lawNeverMostlyHeld(named: int, heldCount: int, accepted: int): bool =
  (accepted >= 40 and assemblyRetried(named, heldCount, accepted)) implies 2 * (heldCount + named) <= accepted
pure val namedValues = Set(0, 1, 2, 20, 21, 100)
pure val heldCountValues = Set(0, 1, 19, 20, 99, 319)
pure val acceptedValues = Set(0, 30, 40, 250, 5000, 16000)
```

### The snapshot lists every pull request held at assembly with the month it counts in, and the import stores the list with its batch

A snapshot whose assembly held pull requests lists each of them in
`assemblyHolds`: its pull request ID, its repository and the times it
counts: the time it merged or, for one closed without a merge, the time
it closed, and the submission time of each qualifying review, because a
review counts in the month it was submitted. Every pull request with
the limitation `assembly-refused` is listed, the joint members held
with a named one included; an open pull request has no such time and is
not listed. A snapshot with no held pull request carries no list. The
Points import stores the list with the batch it records
(`points_assembly_holds`, keyed by the batch digest, the pull request
and the time), and only when it records that batch, so a batch keeps
exactly the holds of the collection it came from. The closed-month
ledger reports the held pull requests of the newest batch whose
repository belongs to the project and whose time falls in the month.
Operator decision, 4 December 2026: a held pull request earns nothing in
the collection that held it, and a stored monthly proposal can never be
replaced, so the monthly proposal (spec/settlement/monthly.md) has to
know which months a held pull request belongs to and wait for them; a
hold outside the month never stops it.

Operator decision, 2 January 2027: the closed-month ledger does not report a
held pull request whose merge credit in that month still stands in the journal
with an amount above zero. A hold never withdraws recorded credit, so nobody
loses their share and there is nothing to wait for. It also does not report
slopdotcash#29227, a one-line merge by the operator, whose account is excluded
from that project's December 2026 pool, so its credit changes no share. Event
windows still wait for every hold.

```quint
pure def assemblyHoldInMonth(held: bool, occurredAt: int, monthFrom: int, monthUntil: int): bool =
  held and monthFrom <= occurredAt and occurredAt < monthUntil
pure def lawUnheldNeverReported(occurredAt: int, monthFrom: int, monthUntil: int): bool =
  not(assemblyHoldInMonth(false, occurredAt, monthFrom, monthUntil))
pure def lawHoldOutsideTheMonthNeverReported(occurredAt: int, monthFrom: int, monthUntil: int): bool =
  (occurredAt < monthFrom or occurredAt >= monthUntil) implies not(assemblyHoldInMonth(true, occurredAt, monthFrom, monthUntil))
pure def lawHoldInsideTheMonthReported(occurredAt: int, monthFrom: int, monthUntil: int): bool =
  (monthFrom <= occurredAt and occurredAt < monthUntil) implies assemblyHoldInMonth(true, occurredAt, monthFrom, monthUntil)
pure def assemblyHoldReported(inMonth: bool, creditStands: bool, released: bool): bool =
  inMonth and not(creditStands) and not(released)
pure def lawStandingCreditNeverWaits(inMonth: bool, released: bool): bool = not(assemblyHoldReported(inMonth, true, released))
pure def lawUncreditedHoldReported(inMonth: bool): bool = assemblyHoldReported(inMonth, false, false) == inMonth
pure val occurredAtValues = Set(1793491199, 1793491200, 1796083199, 1796083200)
pure val monthFromValues = Set(1793491200)
pure val monthUntilValues = Set(1796083200)
```

### The snapshot lists every item a full or delta collection left out, with each month it could count in

Operator decision, 20 December 2026: a `full` or `delta` collection goes on
when GitHub changes under it, so it can finish without an item it should have
read. The snapshot's `assemblyHolds` list names each of these beside the pull
requests held at assembly, and the import stores them the same way:

- a pull request merged or closed in the window, or a closed issue, that the
  run listed and then could not read whole;
- a search for merged or closed items that never gave one settled answer,
  named by its range;
- a merged pull request whose attribution source changed while it was read;
- an evaluated award assembly refused.

A left-out item could also have carried reviews from before it merged, so it is
listed at the last moment of every month the window touches between its opening
and its merge or close, and at the merge or close itself. When that time is
unknown, the window's end stands in for it. An open item, or one that only changed while its
complete record was read, is not listed. The next collection reads every one of
them again and drops those it could read, or that GitHub no longer has. A
`strict` collection stops instead of leaving anything out, so it lists none.

The next window may start after a held item, so a later collection no longer
reads it and its own list cannot name it. The import therefore copies from the
batch before it every held or left-out item whose listed times all fall before
the new window, for up to 62 days. A correction batch reads nothing from GitHub
and copies the whole list. Only a collection that reads an item, or the monthly
release rule, ends its wait.

```quint
pure def monthlyReadHeld(itemLeftOut: bool, searchUnsettled: bool): bool = itemLeftOut or searchUnsettled
pure def lawASettledReadHoldsNothing(itemLeftOut: bool, searchUnsettled: bool): bool =
  (not(itemLeftOut) and not(searchUnsettled)) implies not(monthlyReadHeld(itemLeftOut, searchUnsettled))
pure def lawAnythingLeftOutHolds(itemLeftOut: bool, searchUnsettled: bool): bool =
  (itemLeftOut or searchUnsettled) implies monthlyReadHeld(itemLeftOut, searchUnsettled)
```

### Simulation samples include duplicates and every exclusion

```quint
pure val base: LedgerEvent = { id: 1, source: 1, kind: ReviewEvent, actor: 1, actorKind: Human, prAuthor: 2, at: 40, mergedAt: 50, repeatLowValue: false }
pure val eValues = Set(base, { ...base, id: 2, actorKind: Slopbot }, { ...base, id: 3, actor: 2 },
  { ...base, id: 4, at: 55 }, { ...base, id: 5, kind: CommentEvent, repeatLowValue: true }, { ...base, id: 6, at: 10 },
  { ...base, id: 7, source: 9 })
pure val upperValues = Set(35, 70, 71)
pure val censusItem: C::Item = { ...C::human, id: 1 }
pure val readyCensus: C::Census = { ...C::initial, phase: C::ReadyForPublication, lowerDay: 0, cursorsSeen: List(0), expectedCursor: 0,
  totalCount: 1, terminalSeen: true, items: List(censusItem) }
pure val pullCensus: C::Census = { ...readyCensus, items: List({ ...censusItem, id: 9 }) }
pure val censusesValues = Set(List(readyCensus), List(readyCensus, pullCensus), List(readyCensus, readyCensus),
  List({ ...readyCensus, phase: C::Collecting }), List({ ...readyCensus, totalCount: 2 }),
  List({ ...readyCensus, items: List(), totalCount: 0 }))
```

## Story: Keep a prize event's standing after the ledger moves on

> As a contributor to an external prize, I want my Points at its deadline
> kept for good, so that the standing is still there when the rolling ledger
> no longer reaches the event.

### An external prize's event standing is stored once, after its deadline and on complete data, and never changes

The Points import, after it records a batch, looks at every registered
external prize that records its start, its deadline and its founder's pledge
([projects](../backend/projects.md)) and has no stored standing. It stores
one when the deadline has passed and the event's data is complete by the rule
a prize pot waits for ([prize pots](../settlement/prizePots.md)): the batch
was generated at or after the deadline, every repository's coverage reaches
from the event's start, or the date its work counts from, to the deadline,
and no pull request of the event is held at assembly. While a contributor of
the event is still at provisional credit it waits, at most seven days after
the deadline. The standing holds, for each account with Points, the window
weights of the project's repositories from the start up to, and not at or
after, the deadline: the permanent Points, not the 35-day snapshot, so an
event longer than the window is whole. The founder's own Points are kept in
it, and the pages give them no share. It is stored once per project
(`event_standings`); the table refuses every change and deletion, and later
Points, penalties and corrections never alter it. A failure is logged and
leaves the import recorded; the next import tries again.

`GET /api/v1/event-standings/:project` answers the stored standing: the
project, the event's start and deadline, when it was stored and each account
with its Points, most first; 404 `not_found` while there is none.

```quint
type StandingStep = EventRunning | StandingStored | StandingIncomplete | StandingProvisional | StoreStanding
pure val standingRatingWait = 604800
pure def standingStep(now: int, deadline: int, stored: bool, complete: bool, provisional: bool): StandingStep =
  if (stored) StandingStored
  else if (now < deadline) EventRunning
  else if (not(complete)) StandingIncomplete
  else if (provisional and now < deadline + standingRatingWait) StandingProvisional
  else StoreStanding
pure def lawAStoredStandingIsFinal(now: int, deadline: int, complete: bool, provisional: bool): bool =
  standingStep(now, deadline, true, complete, provisional) == StandingStored
pure def lawNoStandingBeforeItsDeadline(now: int, deadline: int, complete: bool, provisional: bool): bool =
  now < deadline implies standingStep(now, deadline, false, complete, provisional) == EventRunning
pure def lawNoStandingOnIncompleteData(now: int, deadline: int, stored: bool, provisional: bool): bool =
  standingStep(now, deadline, stored, false, provisional) != StoreStanding
pure def lawProvisionalCreditWaitsAtMostAWeek(now: int, deadline: int): bool =
  now >= deadline + standingRatingWait implies standingStep(now, deadline, false, true, true) == StoreStanding
```
