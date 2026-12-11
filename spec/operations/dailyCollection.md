# Daily contribution data collection

PRD section 9 (operator decision, 19 November 2026): published contribution
data refreshes itself once a day. The repository's default branch registers
`.github/workflows/daily-collection.yml` at 07:17 UTC and receives completed
release events. Both automated jobs check out the controller from `main`.
A manual dispatch uses its selected `main` revision. The controller reads
and dispatches trusted `main` runs of `.github/workflows/deploy.yml`. It
leaves the release workflow responsible for publication and its data. The
`start` command runs on the daily schedule, and `follow-up <run id>` runs
after each main release. Its dispatches set `skip_proofs` and
`skip_browser_tests`. The [release](./release.md) still checks everything
else, and a retained-data
release still refuses data older than the live site
([retained freshness](../points/retainedFreshness.md)). A collection runs
in its release workflow lane (`collect`, `collect-parallel`, or
`collect-<runner label>` for a named self-hosted runner, usually the
`SLOP_COLLECTOR_RUNNER` variable), and a collection in any of those lanes is
the same `collecting` fact here. Ticks stand for days and data generation
times are tick numbers; another release may publish newer data at any time.
GitHub retries, polling intervals and the dispatch App token are the shell's.
Operator decision, 4 December 2026: the daily data source is the
slop-data-runner pipeline on the slop-us-2 server, outside this repository,
which collects from `main`'s head every day from 06:00 UTC and publishes
through the operator data routes without a code release. The outside
scheduler no longer starts this workflow on time; GitHub's own late schedule
stays as a second daily refresh, and slop-oncall starts a collection here
when the site's data is over 30 hours old. Do not restore an on-time start:
two daily collections at once share one GitHub allowance and slow both.
Between daily ticks, `next` starts another collection once none runs
(below), because contributors saw Points stand still for days. It stays out
of the slop-data-runner's hours, 06:00 to 14:00 UTC, so it does not start a
second collection beside that one.

## Story: Keep published contribution data fresh without a person watching it

> As the operator, I want contribution data to refresh every day, and
> again once a refresh ends, a superseded collection to still reach
> the site and a failed one to resume or start again, without anyone
> watching the runs.

### A daily tick starts one fresh collection only when none runs

A collection runs while the monthly close on `main` has not completed, or a
trusted main release has not completed its "Prepare checked browser bundle"
job. `start` waits up to 30 minutes, polling every 2, for no collection to
run, then dispatches one fresh collection; otherwise it skips the day. A day
that dispatches starts a new resume chain. Every chain, whether a daily tick
or a fresh start after a failure (below) began it, is dispatched once and
resumed at most once, so the dispatches never exceed twice the number of days
and fresh starts together; the retained-data releases that publish a
superseded collection collect nothing and are counted by the next rule.

```quint
type DailyCollection = { tick: int, collecting: bool, collectedAt: int, live: int, peak: int, pendingPublish: bool,
  attempts: int, pendingResume: bool, resumedThisChain: bool, chainResumes: int, dispatches: int, published: int,
  pendingFresh: bool, failedToday: int, freshToday: int, freshStarts: int, nextStarts: int }
pure val initial: DailyCollection = { tick: 0, collecting: false, collectedAt: 0, live: 0, peak: 0, pendingPublish: false,
  attempts: 0, pendingResume: false, resumedThisChain: false, chainResumes: 0, dispatches: 0, published: 0,
  pendingFresh: false, failedToday: 0, freshToday: 0, freshStarts: 0, nextStarts: 0 }
pure val startQuietMinutes = 30
pure val startPollMinutes = 2
pure def canDailyTick(d: DailyCollection): bool = d.tick >= 0
pure def dailyTick(d: DailyCollection): DailyCollection =
  val day = { ...d, tick: d.tick + 1, pendingFresh: false, failedToday: 0, freshToday: 0 }
  if (d.collecting) day
  else { ...day, collecting: true, resumedThisChain: false, chainResumes: 0, dispatches: d.dispatches + 1 }
pure def canFinishPublished(d: DailyCollection): bool = d.collecting
pure def finishPublished(d: DailyCollection): DailyCollection =
  val live = newestServed(d.live, d.tick)
  { ...d, collecting: false, live: live, peak: live, published: d.published + 1 }
pure def alwaysDailyCollectionBounded(d: DailyCollection): bool =
  d.tick >= 0 and d.attempts >= 0 and d.attempts <= maxPublishAttempts and d.chainResumes >= 0 and d.chainResumes <= 1
    and d.chainResumes == (if (d.resumedThisChain) 1 else 0)
    and d.live == d.peak and d.live >= 0 and d.live <= d.tick and d.collectedAt >= 0 and d.collectedAt <= d.tick
    and (d.pendingPublish implies d.attempts < maxPublishAttempts)
    and (d.pendingResume implies not(d.resumedThisChain))
    and d.freshStarts >= 0 and d.freshStarts <= maxFreshStartsPerDay * d.tick
    and (d.tick > 0 implies d.freshStarts <= maxFreshStartsPerDay * (d.tick - 1) + d.freshToday)
    and d.dispatches >= 0 and d.dispatches <= 2 * (d.tick + d.nextStarts + d.freshStarts)
    and d.nextStarts >= 0
    and (d.tick == 0 implies d.dispatches == 0 and not(d.collecting) and not(d.pendingResume) and not(d.resumedThisChain)
      and not(d.pendingFresh) and d.freshStarts == 0 and d.nextStarts == 0)
    and (d.tick > 0 implies d.dispatches + (if (d.resumedThisChain) 0 else 1) <= 2 * (d.tick + d.nextStarts + d.freshStarts))
    and d.published >= 0
pure def sometimesTickSkippedWhileCollecting(d: DailyCollection): bool = d.collecting and d.tick == 2 and d.dispatches == 1
```

### The next collection starts after each main release or hourly tick that finds none running

A collection takes most of a day to reach the site, and GitHub drops most of
this repository's scheduled runs, so a daily start alone leaves the site a
day or more behind. `next` runs when a main release's follow-up has ended,
whatever it decided, and at 27 minutes past each hour as a backstop. It
shares the daily start's one-at-a-time lane. It reads once, without waiting:
whether a collection runs, whether another follow-up is still answering a
finished release, and how many collections failed on the current UTC day. It
dispatches one fresh collection, with the daily tick's inputs, only when
nothing runs, no follow-up is answering, at most two collections failed that
day and the time is outside 06:00 to 14:00 UTC. In those hours the
slop-data-runner collection may be running, which this workflow cannot see.
Each of these starts begins a new resume chain, so the dispatches never
exceed twice the days, next starts and fresh starts together. The workflow
runs `main`'s controller, so while `main` does not carry `next` it says so
and starts nothing.

```quint
pure val outsideFromHour = 6
pure val outsideUntilHour = 14
pure def outsideCollecting(utcHour: int): bool = utcHour >= outsideFromHour and utcHour < outsideUntilHour
pure def nextStartAllowed(failedToday: int, utcHour: int): bool =
  failedToday >= 0 and failedToday <= maxFreshStartsPerDay and not(outsideCollecting(utcHour))
pure def canNextTick(d: DailyCollection, utcHour: int): bool = d.tick > 0 and utcHour >= 0 and utcHour < 24
pure def nextTick(d: DailyCollection, utcHour: int): DailyCollection =
  if (d.collecting or d.pendingPublish or d.pendingResume or d.pendingFresh or not(nextStartAllowed(d.failedToday, utcHour))) d
  else { ...d, collecting: true, resumedThisChain: false, chainResumes: 0, dispatches: d.dispatches + 1,
    nextStarts: d.nextStarts + 1 }
pure def stepNextStartOnlyWhenIdle(before: DailyCollection, after: DailyCollection): bool =
  after.nextStarts > before.nextStarts implies
    (not(before.collecting) and not(before.pendingPublish) and not(before.pendingResume) and not(before.pendingFresh)
      and before.failedToday >= 0 and before.failedToday <= maxFreshStartsPerDay)
pure def lawThirdFailureStopsNextStarts(failedToday: int, utcHour: int): bool =
  failedToday > maxFreshStartsPerDay implies not(nextStartAllowed(failedToday, utcHour))
pure def lawNoNextStartBesideTheOutsideCollection(failedToday: int, utcHour: int): bool =
  outsideCollecting(utcHour) implies not(nextStartAllowed(failedToday, utcHour))
pure def sometimesNextStartAfterPublish(d: DailyCollection): bool = d.nextStarts == 1 and d.collecting and d.published == 1
```

### A superseded collection is published by a retained-data release at most three times and never replaces newer data

A main release whose own fresh collection succeeded but which did not publish
it (main moved meanwhile, or a later job failed) is published by a
retained-data release that names it in `data_from_run` and sets `data_only`
and `skip_tests`: it publishes the collection's data as the live data
generation and imports its Points journal without deploying code
([collected data goes live without a code release](../points/retainedFreshness.md)).
A release published its data when its "Publish the release's data
generation" step succeeded or, for a data-only run, its "Publish collected data
without a code release" job succeeded with its "Publish the collected data
generation" step. A data-only run imports its journal before that step, so a
failed import leaves the data unpublished and is rerun once like any other
failed publishing run. Before each attempt
the controller stops when the live site already serves this collection or a
newer one: the live collection's window end, the newest coverage end in the
live Points journal (`/data/points.json`), is at least the time the
release's "Generate live contribution data" step started. A profiles-only
refresh republishes that journal unchanged, so it never counts as a newer
collection. A publishing
release that ends other than successful or cancelled, while nothing newer is
served, has its failed jobs rerun once. A publishing release superseded
again is dispatched again, at most three attempts in all; a failure that is
not a supersession ends the follow-up. The release's freshness check
publishes only data at least as new as what is live. A publishing release
that GitHub does not list yet is read again every fifteen seconds, at most
twenty times, before the follow-up fails.

```quint
pure val maxPublishAttempts = 3
pure val failedJobReruns = 1
pure def newestServed(live: int, data: int): int = if (data >= live) data else live
pure def canFinishSuperseded(d: DailyCollection): bool = d.collecting
pure def finishSuperseded(d: DailyCollection): DailyCollection =
  { ...d, collecting: false, collectedAt: d.tick, pendingPublish: true, attempts: 0 }
pure def canPublish(d: DailyCollection, superseded: bool): bool = d.pendingPublish and d.attempts < maxPublishAttempts
pure def publish(d: DailyCollection, superseded: bool): DailyCollection =
  val attempts = d.attempts + 1
  val live = newestServed(d.live, d.collectedAt)
  if (superseded) { ...d, attempts: attempts, pendingPublish: attempts < maxPublishAttempts }
  else { ...d, attempts: attempts, pendingPublish: false, live: live, peak: live, published: d.published + 1 }
pure def canOtherPublication(d: DailyCollection): bool = d.tick > 0
pure def otherPublication(d: DailyCollection): DailyCollection =
  val live = newestServed(d.live, d.tick)
  { ...d, live: live, peak: live }
pure def servedNewer(liveReadable: bool, liveAt: int, startedKnown: bool, collectStartedAt: int): bool =
  liveReadable and startedKnown and liveAt >= collectStartedAt
pure def stepLiveNeverOlder(before: DailyCollection, after: DailyCollection): bool = after.live >= before.live
pure def lawNewestServedNeverOlder(live: int, data: int): bool = newestServed(live, data) >= live and newestServed(live, data) >= data
pure def sometimesSupersededPublished(d: DailyCollection): bool =
  d.published > 0 and d.collectedAt > 0 and not(d.pendingPublish) and d.attempts == 1 and d.live == d.collectedAt
pure def sometimesPublishGaveUp(d: DailyCollection): bool = d.attempts == maxPublishAttempts and not(d.pendingPublish) and d.live == 0
pure def sometimesOlderNotReplaced(d: DailyCollection): bool =
  d.attempts == 1 and not(d.pendingPublish) and d.collectedAt > 0 and d.live > d.collectedAt
```

### A failed collection with a checkpoint is resumed once, never a resume of a resume

A main release whose "Generate live contribution data" step failed is
resumed when it saved its unexpired `leaderboard-discussions-<attempt>`
checkpoint and was not itself a resume (its "Restore trusted production
discussion reads" job did not succeed). The controller waits up to five
hours, polling every five minutes, for no other collection to run, and then
dispatches a fresh release naming it in `discussion_resume_run`; after five
hours it gives up with a warning. A resume chain resumes at most once.

```quint
pure val resumeQuietMinutes = 300
pure val resumePollMinutes = 5
pure def canFinishFailed(d: DailyCollection, checkpoint: bool): bool = d.collecting
pure def finishFailed(d: DailyCollection, checkpoint: bool): DailyCollection =
  val resumes = checkpoint and not(d.resumedThisChain)
  val failed = d.failedToday + 1
  { ...d, collecting: false, pendingResume: resumes, failedToday: failed, pendingFresh: not(resumes) and freshStartAllowed(failed) }
pure def canResume(d: DailyCollection): bool = d.pendingResume and not(d.collecting)
pure def resume(d: DailyCollection): DailyCollection =
  { ...d, pendingResume: false, collecting: true, resumedThisChain: true, chainResumes: d.chainResumes + 1,
    dispatches: d.dispatches + 1 }
pure def sometimesResumedOnce(d: DailyCollection): bool = d.chainResumes == 1 and not(d.pendingResume) and not(d.collecting)
pure def sometimesNewChainResumes(d: DailyCollection): bool = d.chainResumes == 1 and d.dispatches == 4
```

### A failed collection that cannot be resumed starts afresh, at most twice a UTC day

Operator decision, 29 November 2026. A main release whose "Generate live
contribution data" step failed, and that is not resumed (it saved no
unexpired checkpoint, or it was itself a resume), is followed by one fresh
collection on the current `main`, with no resume input. Only a failure
counts: a cancelled collection is never started again. The controller counts
the failed collections of the UTC day this one's collection step finished,
this one included, however late its follow-up runs. A failed collection is a
trusted main release that set out to collect and whose "Prepare checked
browser bundle" job did not succeed, at whatever step, unless it was
cancelled; it counts on the day its collection step finished, or its job
when that step never ran. A release set out to collect when its collection
step ran or its "Restore the previous trusted collection memo" job was not
skipped. A fresh start is dispatched only while that count is at
most two, so at most two automatic fresh starts follow the failures of a UTC
day; the daily tick of the next day starts its own. A fresh
start begins a new chain, which may itself be resumed once. When another
collection runs or is queued at that moment, the follow-up dispatches nothing:
that collection has its own follow-up. A third failure in a day ends the day's
automatic starts with a warning; the next daily tick tries again. A pending fresh start
always answers a failure that has not yet started one, and a day's fresh
starts add at most two to all the fresh starts before it.

```quint
pure val maxFreshStartsPerDay = 2
pure def freshStartAllowed(failedToday: int): bool = failedToday >= 1 and failedToday <= maxFreshStartsPerDay
pure def canFreshStart(d: DailyCollection): bool = d.pendingFresh and not(d.collecting)
pure def freshStart(d: DailyCollection): DailyCollection =
  { ...d, pendingFresh: false, collecting: true, resumedThisChain: false, chainResumes: 0, freshToday: d.freshToday + 1,
    freshStarts: d.freshStarts + 1, dispatches: d.dispatches + 1 }
pure def alwaysFreshStartsCapped(d: DailyCollection): bool =
  d.freshToday >= 0 and d.freshToday <= maxFreshStartsPerDay and d.freshToday <= d.failedToday
    and (d.pendingFresh implies not(d.pendingResume) and not(d.collecting) and freshStartAllowed(d.failedToday)
      and d.freshToday < d.failedToday)
pure def lawFreshStartNeverPastCap(failedToday: int): bool = freshStartAllowed(failedToday) implies failedToday <= maxFreshStartsPerDay
pure def sometimesFreshStartAfterEarlyFailure(d: DailyCollection): bool = d.freshToday == 1 and d.collecting and d.failedToday == 1
pure def sometimesFreshStartsStopAtCap(d: DailyCollection): bool =
  d.freshToday == maxFreshStartsPerDay and d.failedToday == 3 and not(d.pendingFresh) and not(d.collecting)
```

### A follow-up acts only on a completed trusted main release, and publishes before it resumes or starts afresh

A run is a trusted main release when its repository and head repository are
the workflow's own, its branch is `main`, its event a push or manual
dispatch and its path `.github/workflows/deploy.yml`. A follow-up on any
other run, or on one that has not completed, does nothing. Otherwise it reads
only the run's job and step results: exactly one "Prepare checked browser
bundle" job, whose single "Generate live contribution data" step decides
`collected` (job and step succeeded) and `collectionFailed` (the step failed,
or the collection was lost after it finished);
`published` is the success of the "Publish the release's data generation"
step of the "Deploy trusted production bundle" job or, for a data-only run,
of the "Publish collected data without a code release" job with its "Publish
the collected data generation" step. A failed
collection that is not resumed is started afresh; a collection that did not
fail is never started again by a follow-up.

```quint
type FollowedRun = { repository: str, headRepository: str, branch: str, event: str, path: str, completed: bool }
type ReleaseRead = { collected: bool, collectionFailed: bool, resumed: bool, published: bool, checkpointSaved: bool }
type FollowUp = PublishCollection | ResumeCollection | FreshCollection | NoFollowUp
pure def trustedMainRelease(followed: FollowedRun, repository: str): bool =
  followed.repository == repository and followed.headRepository == repository and followed.branch == "main"
    and (followed.event == "push" or followed.event == "workflow_dispatch") and followed.path == ".github/workflows/deploy.yml"
pure def followUpOf(followed: FollowedRun, repository: str, release: ReleaseRead): FollowUp =
  if (not(trustedMainRelease(followed, repository) and followed.completed)) NoFollowUp
  else if (release.collected and not(release.published)) PublishCollection
  else if (release.collectionFailed and not(release.resumed) and release.checkpointSaved) ResumeCollection
  else if (release.collectionFailed) FreshCollection
  else NoFollowUp
pure def lawFollowUpOnlyTrustedCompleted(followed: FollowedRun, repository: str, release: ReleaseRead): bool =
  followUpOf(followed, repository, release) != NoFollowUp implies (trustedMainRelease(followed, repository) and followed.completed)
pure def lawResumeNeverResumedAgain(followed: FollowedRun, repository: str, release: ReleaseRead): bool =
  (release.resumed or not(release.checkpointSaved)) implies followUpOf(followed, repository, release) != ResumeCollection
pure def lawFreshOnlyAfterFailure(followed: FollowedRun, repository: str, release: ReleaseRead): bool =
  followUpOf(followed, repository, release) == FreshCollection implies release.collectionFailed
pure def lawPublishedReleaseNotRepublished(followed: FollowedRun, repository: str, release: ReleaseRead): bool =
  release.published implies followUpOf(followed, repository, release) != PublishCollection
```

### A collection its own release lost after it finished counts as failed

Between 7 and 10 December 2026 three collections finished after six hours or
more and a later step of the same "Prepare checked browser bundle" job then
failed. The release kept nothing to publish, its follow-up found no failed
collection, and the live data stood still for two days. So a collection whose
"Generate live contribution data" step succeeded in a job that then failed
counts as a failed collection: its follow-up resumes it or starts afresh. A
cancelled job is not a failed one.

```quint
pure def collectionFailedBy(jobFailed: bool, stepSucceeded: bool, stepFailed: bool): bool =
  stepFailed or (jobFailed and stepSucceeded)
pure def lawLostCollectionIsCollectedAgain(followed: FollowedRun, repository: str, resumed: bool, checkpointSaved: bool): bool =
  (trustedMainRelease(followed, repository) and followed.completed) implies
    followUpOf(followed, repository, { collected: false, collectionFailed: collectionFailedBy(true, true, false),
      resumed: resumed, published: false, checkpointSaved: checkpointSaved }) != NoFollowUp
pure def countedFailure(setOutToCollect: bool, prepareSucceeded: bool, prepareCancelled: bool): bool =
  setOutToCollect and not(prepareSucceeded) and not(prepareCancelled)
pure def lawFailedCollectionIsCounted(jobFailed: bool, stepSucceeded: bool, stepFailed: bool): bool =
  (jobFailed and collectionFailedBy(jobFailed, stepSucceeded, stepFailed)) implies
    countedFailure(stepSucceeded or stepFailed, false, false)
pure def lawKeptCollectionDidNotFail(stepSucceeded: bool): bool = not(collectionFailedBy(false, stepSucceeded, false))
```

### A dispatched collection defers the retained-copy check only once the month's closing data is imported

Operator decision, 30 November 2026. Each collection the controller
dispatches (the daily one, a resume and a fresh start) sets
`defer_retained_attribution` only when the Points batch the monthly close
reads (`GET /api/v1/points/journal`, the newest `points_batches` row) covers
the start of the current UTC month in every repository of every active
project (`GET /api/v1/projects`) except one that counts only from a later
instant, more than two days
remain before the next UTC month starts, and it is not a Sunday (UTC).
Otherwise, and whenever that batch or the project list cannot be read within a minute, the collection checks
every retained copy. A held retained copy keeps its earlier Points and is
never saved for reuse, so the next collection that does not defer computes
it, and later deferred collections reuse that answer. The monthly close
takes a month's weights from the first batch whose coverage reaches the
month's end, so that batch always comes from a collection that deferred
nothing: deferral starts only after it is imported, and a collection
dispatched two or more days before a month ends starts its window before
that month's end even after waiting a whole release job for the collection
lane. The Sunday collection fills in each week's held copies.

```quint
pure val monthEndGuardMillis = 172800000
pure val catchUpWeekday = 0
pure def deferRetained(batchReadable: bool, batchCoversMonthStart: bool, millisToNextMonth: int, weekday: int): bool =
  batchReadable and batchCoversMonthStart and millisToNextMonth > monthEndGuardMillis and weekday != catchUpWeekday
pure def lawUnreadBatchNeverDefers(batchCoversMonthStart: bool, millisToNextMonth: int, weekday: int): bool =
  not(deferRetained(false, batchCoversMonthStart, millisToNextMonth, weekday))
pure def lawMonthCloseNeverDefers(batchReadable: bool, millisToNextMonth: int, weekday: int): bool =
  not(deferRetained(batchReadable, false, millisToNextMonth, weekday))
pure def lawMonthEndNeverDefers(batchReadable: bool, batchCoversMonthStart: bool, millisToNextMonth: int, weekday: int): bool =
  millisToNextMonth <= monthEndGuardMillis implies not(deferRetained(batchReadable, batchCoversMonthStart, millisToNextMonth, weekday))
pure def lawSundayNeverDefers(batchReadable: bool, batchCoversMonthStart: bool, millisToNextMonth: int): bool =
  not(deferRetained(batchReadable, batchCoversMonthStart, millisToNextMonth, catchUpWeekday))
pure def lawOrdinaryDayDefers(weekday: int): bool =
  weekday != catchUpWeekday implies deferRetained(true, true, monthEndGuardMillis + 1, weekday)
```

### Live data older than 48 hours fails the daily run

After dispatching or skipping, `start` reads the live collection's window
end (the newest coverage end in `/data/points.json`, which a profiles-only
refresh leaves unchanged) and fails the run when it is unreadable or more than
48 hours old, so a freeze is visible.

```quint
pure val staleLiveMillis = 172800000
pure def liveDataStale(liveReadable: bool, liveAgeMillis: int): bool = not(liveReadable) or liveAgeMillis > staleLiveMillis
pure def lawUnreadableLiveDataFails(liveAgeMillis: int): bool = liveDataStale(false, liveAgeMillis)
pure def lawFreshLiveDataPasses(liveAgeMillis: int): bool =
  (liveAgeMillis >= 0 and liveAgeMillis <= staleLiveMillis) implies not(liveDataStale(true, liveAgeMillis))
```

### Points that are stale fail a next run

After dispatching or skipping, `next` reads the same window end and fails
the run when it is unreadable or [stale](../points/publication.md#points-whose-work-ends-more-than-36-hours-ago-are-stale),
so Points that stop updating show as a failed run.

```quint
import publication as P from "../points/publication"
pure def nextDataStale(liveReadable: bool, liveAgeMillis: int): bool = P::pointsStale(liveReadable, liveAgeMillis)
pure def lawUnreadableLiveDataFailsNext(liveAgeMillis: int): bool = nextDataStale(false, liveAgeMillis)
```

### Simulation samples cover trusted and untrusted runs and the stale boundary

These sets bound simulation only.

```quint
pure val trustedRun: FollowedRun = { repository: "SlopDotCash/slopdotcash", headRepository: "SlopDotCash/slopdotcash",
  branch: "main", event: "workflow_dispatch", path: ".github/workflows/deploy.yml", completed: true }
pure val followedValues = Set(trustedRun, { ...trustedRun, event: "push" }, { ...trustedRun, completed: false },
  { ...trustedRun, headRepository: "fork/slopdotcash" }, { ...trustedRun, branch: "development" },
  { ...trustedRun, event: "pull_request" }, { ...trustedRun, path: ".github/workflows/scheduled.yml" })
pure val repositoryValues = Set("SlopDotCash/slopdotcash")
pure val releaseValues = Set(
  { collected: true, collectionFailed: false, resumed: false, published: false, checkpointSaved: false },
  { collected: true, collectionFailed: false, resumed: false, published: true, checkpointSaved: false },
  { collected: false, collectionFailed: true, resumed: false, published: false, checkpointSaved: true },
  { collected: false, collectionFailed: true, resumed: true, published: false, checkpointSaved: true },
  { collected: false, collectionFailed: true, resumed: false, published: false, checkpointSaved: false },
  { collected: false, collectionFailed: false, resumed: false, published: false, checkpointSaved: false })
pure val liveAgeMillisValues = Set(-1, 0, 129600000, 129600001, 172800000, 172800001)
pure val millisToNextMonthValues = Set(1, 172800000, 172800001, 2678400000)
pure val weekdayValues = Set(0, 1, 6)
pure val utcHourValues = Set(0, 5, 6, 13, 14, 23)
pure val failedTodayValues = Set(0, 1, 2, 3)
pure val liveValues = Set(0, 1, 2)
pure val dataValues = Set(0, 1, 3)
pure val liveAtValues = Set(1, 2)
pure val collectStartedAtValues = Set(1, 2)
```
