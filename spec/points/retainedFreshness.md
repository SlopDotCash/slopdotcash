# Retained production data freshness

An explicit manual production or staging release may retain its own
published snapshot instead of collecting (`use_published_data`, [release run](../operations/release.md),
"Normal releases need verified registry and GitHub collections for this
environment"). Development at df21e37b7 also refuses a retained snapshot
that is older than what production serves now, and lets such a run prepare
beside a live collection: `scripts/check-retained-release-data.ts`, the
`prepare` concurrency group and the "Refuse older retained production data"
step of `.github/workflows/deploy.yml`, and the retained-data note of
`formal/models/release/release_publication.qnt` (commits 781d3af0f and
2754336e8). Generation times are the `generatedAt` of the retained bundle's
leaderboard and profiles and of the ones `https://slop.cash` serves, each
parsed by the shell as an exact canonical UTC time in milliseconds; `valid`
is false for any time that is not one. At `67fd54fd4` the freshness check is
a step of the production `deploy` job only: a retained staging release from
`development` is not compared with what staging serves.

## Story: A retained release never moves production back to older data

### A retained snapshot is refused when its leaderboard or profiles were generated before production's current ones

Both times of both sides must be valid; an invalid time refuses. Equal times
pass. The check runs once the run holds the production lock and before its
first service write, so nothing is written for a refused snapshot; the
release step skips it only for a superseded run and for a run that rotates
the Robinhood or fee Solana RPC endpoint. That it runs inside the lock and
before the writes is a composition obligation of the release run.

```quint
import release as R from "../operations/release"
import rpcRotationRun as RR from "../operations/rpcRotationRun"
type GenerationTime = { valid: bool, millis: int }
type SnapshotTimes = { leaderboard: GenerationTime, profiles: GenerationTime }
pure def notOlder(kept: GenerationTime, served: GenerationTime): bool =
  kept.valid and served.valid and kept.millis >= served.millis
pure def retainedCurrent(retained: SnapshotTimes, published: SnapshotTimes): bool =
  notOlder(retained.leaderboard, published.leaderboard) and notOlder(retained.profiles, published.profiles)
pure def freshnessChecked(r: R::Release, mode: RR::RunMode): bool =
  r.environment == R::Production and r.dataKind == R::RetainedSnapshot and r.phase != R::Superseded and mode == RR::NormalRun
pure def lawOlderRetainedRefused(retained: SnapshotTimes, published: SnapshotTimes): bool =
  (retained.leaderboard.millis < published.leaderboard.millis or retained.profiles.millis < published.profiles.millis)
    implies not(retainedCurrent(retained, published))
pure def lawInvalidTimeRefused(retained: SnapshotTimes, published: SnapshotTimes): bool =
  not(retained.leaderboard.valid and retained.profiles.valid and published.leaderboard.valid and published.profiles.valid)
    implies not(retainedCurrent(retained, published))
pure def lawSameGenerationPasses(retained: SnapshotTimes): bool =
  (retained.leaderboard.valid and retained.profiles.valid) implies retainedCurrent(retained, retained)
pure val retainedValues = Set(
  { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } },
  { leaderboard: { valid: true, millis: 1 }, profiles: { valid: true, millis: 3 } },
  { leaderboard: { valid: false, millis: 2 }, profiles: { valid: true, millis: 2 } })
pure val publishedValues = Set(
  { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } },
  { leaderboard: { valid: true, millis: 1 }, profiles: { valid: false, millis: 1 } })
```

### A manual main release on retained data prepares in its own concurrency group

Preparation (the `prepare` job's concurrency group
`slop-quality-<pull request number or ref>-<lane>` in
`.github/workflows/deploy.yml`) is grouped per pull request, and per ref and
event elsewhere, and only a pull request cancels a running preparation. On
`main`, every run that is not a pull request shares one of three lanes: every
fresh collection, a push, a schedule or a manual dispatch, shares the
`collect` lane, because they spend one collector App allowance and a second
waits for the first (operator decision, 19 November 2026); a run with
`use_published_data` takes the `retained` lane, so it can prepare beside a
live collection; a run with `parallel_collection` (a manual input, false on
every other run) and without `use_published_data` takes the
`collect-parallel` lane and collects on a GitHub-hosted runner beside a
running collection (operator decision, 20 November 2026; main 18d909f0c,
development 7f71c6ce9). Only a fresh main collection outside a pull request,
without `use_published_data` or `parallel_collection`, runs on the
configured collector runner (`vars.SLOP_COLLECTOR_RUNNER`, main 31f766f7d);
every other preparation, and every one while the variable is unset (main PRD
section 9, 22 November 2026), runs on a GitHub-hosted runner
(`ubuntu-24.04`). A preparation on the collector runner has a 72,000-second
collection deadline (`SLOP_COLLECTION_DEADLINE_S`) and a 1,440-minute job
timeout; every other one 19,200 seconds and 360 minutes. A manual fresh main
collection may also name a self-hosted runner label in the
`collector_runner` input: that label then takes the preparation, whatever
`parallel_collection` or the variable say, in its own lane
`collect-<label>`, with the collector runner's 72,000-second deadline and
1,440-minute timeout (operator decision, 30 November 2026). The model below
covers the variable only; the input is the release workflow's
(`.github/workflows/deploy.yml`, the prepare job's `runs-on`). The
publication lock is unchanged.

```quint
type PrepLane = PullRequestLane | MainCollect | MainCollectParallel | MainRetained | RefEvent
pure def preparationLane(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool): PrepLane =
  if (eventKind == R::PullRequestRef) PullRequestLane
  else if (branch == "main") (if (usePublishedData) MainRetained else if (parallel) MainCollectParallel else MainCollect)
  else RefEvent
pure def collectorRunner(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool, configured: bool): bool =
  configured and eventKind != R::PullRequestRef and branch == "main" and not(usePublishedData) and not(parallel)
pure def cancelsRunningPreparation(eventKind: R::RefKind): bool = eventKind == R::PullRequestRef
pure def lawOnlyRetainedMainSeparates(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool): bool =
  preparationLane(eventKind, branch, usePublishedData, parallel) == MainRetained implies
    (branch == "main" and usePublishedData and not(cancelsRunningPreparation(eventKind)))
pure def lawFreshMainCollectionsShareOneLane(eventKind: R::RefKind): bool =
  eventKind != R::PullRequestRef implies
    preparationLane(eventKind, "main", false, false) == preparationLane(R::BranchPush, "main", false, false)
pure def lawRetainedNeverSharesFreshLane(eventKind: R::RefKind, otherKind: R::RefKind, parallel: bool, otherParallel: bool): bool =
  preparationLane(eventKind, "main", true, parallel) != preparationLane(otherKind, "main", false, otherParallel) or
    eventKind == R::PullRequestRef
pure def lawParallelLaneOnlyForParallelFreshMain(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool): bool =
  preparationLane(eventKind, branch, usePublishedData, parallel) == MainCollectParallel implies
    (branch == "main" and parallel and not(usePublishedData) and not(cancelsRunningPreparation(eventKind)))
pure def lawParallelOrRetainedNeverUsesCollectorRunner(eventKind: R::RefKind, branch: str, usePublishedData: bool,
  parallel: bool, configured: bool): bool =
  (usePublishedData or parallel or not(configured)) implies not(collectorRunner(eventKind, branch, usePublishedData, parallel, configured))
pure def lawCollectorRunnerOnlyInCollectLane(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool): bool =
  collectorRunner(eventKind, branch, usePublishedData, parallel, true) implies
    preparationLane(eventKind, branch, usePublishedData, parallel) == MainCollect
pure def lawOnlyPullRequestLaneCancels(eventKind: R::RefKind, branch: str, usePublishedData: bool, parallel: bool): bool =
  cancelsRunningPreparation(eventKind) iff preparationLane(eventKind, branch, usePublishedData, parallel) == PullRequestLane
pure val branchValues = Set("main", "development")
```

## Story: Collected data goes live without a code release

> As the operator, I want a successful collection's data to reach the site
> even when a code release fails, is superseded by a newer `main` or waits on
> a release gate, without the site ever going back to older data.

Operator decision, 29 November 2026, reversing the 25 October rule that data
moves only on a release. The site's data files (`/data/*`) live in a data
generation: one complete set of files stored in the production data bucket
under the generation's name, with a manifest that lists each file's path,
size and SHA-256 and the generation times of its leaderboard and profiles.
The live generation is the one the bucket's current pointer names. A release
still bakes its own data files into its Pages deployment; they are served at
the deployment's own address, and on the site's domain only where no live
generation answers the path. Staging has its own bucket and
no publisher, so staging always serves its release's files.

### The site serves each data file from the live generation, and otherwise from its own release

A read of `/data/<path>` answers the stored file of the live generation when
the pointer exists and the generation's manifest lists the path, with the
digest it was stored under. A leaderboard part (`/data/leaderboard/<sha256>.part`)
is named by its own digest, so once a generation is live a stored part is
answered by that digest even when a newer generation no longer lists it, and
a reader holding the previous part list finishes its read. A HEAD or an
unchanged (`If-None-Match`) read checks the stored size and digest without
reading the body. With no pointer, an unlisted path that is no stored part,
or a storage read that fails or returns other bytes, it answers the file of
the deployed release, as before this story. A read at a deployment's own
address (a `*.pages.dev` host) always answers the deployed release's file, so
each deployment serves exactly the bytes it was built with; only the site's
domain answers from the live generation. A failed publication never moves the
pointer, so the last good generation stays live.

```quint
type DataSource = FromGeneration | FromRelease
type Address = SiteDomain | DeploymentAddress
type LiveGeneration = { present: bool, paths: Set[str] }
type DataRead = { address: Address, path: str, storedPart: bool }
pure def dataSource(generation: LiveGeneration, read: DataRead, storedIntact: bool): DataSource =
  if (read.address == SiteDomain and generation.present and storedIntact and (generation.paths.contains(read.path) or read.storedPart))
    FromGeneration
  else FromRelease
pure def lawNoPointerServesRelease(generation: LiveGeneration, read: DataRead, storedIntact: bool): bool =
  not(generation.present) implies dataSource(generation, read, storedIntact) == FromRelease
pure def lawUnlistedPathServesRelease(generation: LiveGeneration, read: DataRead, storedIntact: bool): bool =
  (not(generation.paths.contains(read.path)) and not(read.storedPart)) implies dataSource(generation, read, storedIntact) == FromRelease
pure def lawDamagedFileServesRelease(generation: LiveGeneration, read: DataRead): bool = dataSource(generation, read, false) == FromRelease
pure def lawDeploymentAddressServesRelease(generation: LiveGeneration, read: DataRead, storedIntact: bool): bool =
  read.address == DeploymentAddress implies dataSource(generation, read, storedIntact) == FromRelease
pure def lawStoredPartServedByDigest(generation: LiveGeneration, read: DataRead): bool =
  (read.address == SiteDomain and generation.present and read.storedPart) implies dataSource(generation, read, true) == FromGeneration
```

### A generation goes live only from the operator key, complete, and not older than the live data

Only a request carrying the configured operator secret (`PUBLIC_DATA_TOKEN`,
at least 32 characters) may store a file, finish a generation or read the
live generation's manifest; without the secret configured or presented the
route answers 404, and a write never overwrites a stored file. Finishing reads back every file the manifest lists
and moves the pointer only when each one is stored with the listed size and
SHA-256 and the times the manifest declares for its leaderboard and profiles
(the publisher reads them from those two files) are each valid and at least
those of the current generation. With no current generation there is nothing
to compare here, and the publishing run's own refusal of data older than
what the site serves (the first rule of this file) is the guard. Equal times
pass, so publishing the data a release already serves is allowed. A
leaderboard or profiles time more than five minutes (300,000 milliseconds)
after the moment finishing is asked is refused, so no generation with a
future time can hold back every correct one after it. The pointer
is written only if it has not changed since it was read, so two publishers
cannot both move it.

```quint
type Submission = { authorized: bool, complete: bool, times: SnapshotTimes }
pure val futureSlackMs = 300000
pure def notFuture(times: SnapshotTimes, nowMs: int): bool =
  times.leaderboard.millis <= nowMs + futureSlackMs and times.profiles.millis <= nowMs + futureSlackMs
pure def goesLive(s: Submission, published: SnapshotTimes, nowMs: int): bool =
  s.authorized and s.complete and notFuture(s.times, nowMs) and retainedCurrent(s.times, published)
pure def lawUnauthorizedNeverLive(s: Submission, published: SnapshotTimes, nowMs: int): bool =
  not(s.authorized) implies not(goesLive(s, published, nowMs))
pure def lawIncompleteNeverLive(s: Submission, published: SnapshotTimes, nowMs: int): bool =
  not(s.complete) implies not(goesLive(s, published, nowMs))
pure def lawOlderNeverLive(s: Submission, published: SnapshotTimes, nowMs: int): bool =
  not(retainedCurrent(s.times, published)) implies not(goesLive(s, published, nowMs))
pure def lawFutureNeverLive(s: Submission, published: SnapshotTimes, nowMs: int): bool =
  (s.times.leaderboard.millis > nowMs + 300000 or s.times.profiles.millis > nowMs + 300000) implies not(goesLive(s, published, nowMs))
pure def lawSameDataGoesLive(times: SnapshotTimes, nowMs: int): bool =
  (times.leaderboard.valid and times.profiles.valid and notFuture(times, nowMs)) implies
    goesLive({ authorized: true, complete: true, times: times }, times, nowMs)
pure val sValues = Set(
  { authorized: true, complete: true, times: { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } } },
  { authorized: false, complete: true, times: { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } } },
  { authorized: true, complete: false, times: { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } } },
  { authorized: true, complete: true, times: { leaderboard: { valid: true, millis: 1 }, profiles: { valid: true, millis: 3 } } },
  { authorized: true, complete: true, times: { leaderboard: { valid: true, millis: 300003 }, profiles: { valid: true, millis: 2 } } })
pure val timesValues = Set(
  { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 2 } },
  { leaderboard: { valid: false, millis: 2 }, profiles: { valid: true, millis: 2 } },
  { leaderboard: { valid: true, millis: 2 }, profiles: { valid: true, millis: 300003 } })
pure val nowMsValues = Set(2, 3, 300000)
pure val generationValues = Set({ present: true, paths: Set("/data/profiles.json") }, { present: false, paths: Set() })
pure val readValues = Set(
  { address: SiteDomain, path: "/data/profiles.json", storedPart: false },
  { address: SiteDomain, path: "/data/record.json", storedPart: false },
  { address: SiteDomain, path: "/data/leaderboard/a.part", storedPart: true },
  { address: DeploymentAddress, path: "/data/profiles.json", storedPart: false })
```

### A retained data publisher commits only against the generation it checked

Before checking its retained Points against the live checkpoint, a publisher
without a journal import reads the authenticated live pointer tag. Finishing
this generation requires the same tag, including at the conditional write.
A competing data publication can move the pointer and cause the retained
publisher to refuse. Publishers that import their candidate journal follow
the existing freshness and conditional-write rules.

```quint
pure def dataPointerMatches(expectedTag: str, liveTag: str): bool =
  expectedTag == "" or expectedTag == liveTag
pure def lawPinnedGenerationRefusesMovement(expectedTag: str, liveTag: str): bool =
  (expectedTag != "" and expectedTag != liveTag) implies not(dataPointerMatches(expectedTag, liveTag))
```

### A data-only main run publishes a trusted collection's data without deploying code

Only a manual dispatch on `main` with `data_only`, `use_published_data` and
`data_from_run` is a data-only run, and a data-only run deploys no Worker or
Pages. It prepares the named trusted collection's data in the retained lane
exactly as a retained-data release does (the restored bundle's digest, the
profile census, the reward lifecycle and Points build with the
protected-months hold) and runs no code or browser checks. Its publishing
job refuses older data (the first rule of this file) and offers the bundle's
data directory as a generation, which goes live only as the rule above
allows, so newer live data is never replaced.

The rest of this rule is a composition obligation of the release workflow
(`.github/workflows/deploy.yml` and the Points `data publish` program), not
of this model: a data-only run does not compare its commit with the live
`main`; it imports the Points journal first and only then publishes its
generation, so the D1 checkpoint is never behind the served Points while a
release is being built (operator decision, 6 December 2026); every production release whose Pages deployment
is verified publishes its data directory as a generation right after that
verification, before its intake renewal, evidence capture and journal
import, so a release's own fresh data goes live by the same path;
publishing, in a release or a data-only run, ends only once the site's
domain serves every file of the live generation exactly and that generation
is not older than the run's data; and when the live generation is newer than
the run's data, the publisher logs it and publishes nothing, a release skips
its journal import, and it goes on.

```quint
pure def dataOnlyAllowed(eventKind: R::RefKind, branch: str, usePublishedData: bool, fromRun: bool): bool =
  eventKind == R::WorkflowDispatch and branch == "main" and usePublishedData and fromRun
pure def deploysCode(dataOnly: bool): bool = not(dataOnly)
pure def lawDataOnlyNeedsManualDispatch(eventKind: R::RefKind, branch: str, usePublishedData: bool, fromRun: bool): bool =
  eventKind != R::WorkflowDispatch implies not(dataOnlyAllowed(eventKind, branch, usePublishedData, fromRun))
pure def lawDataOnlyNeedsMain(eventKind: R::RefKind, branch: str, usePublishedData: bool, fromRun: bool): bool =
  branch != "main" implies not(dataOnlyAllowed(eventKind, branch, usePublishedData, fromRun))
pure def lawDataOnlyNeedsPublishedData(eventKind: R::RefKind, branch: str, usePublishedData: bool, fromRun: bool): bool =
  not(usePublishedData) implies not(dataOnlyAllowed(eventKind, branch, usePublishedData, fromRun))
pure def lawDataOnlyNeedsTrustedRun(eventKind: R::RefKind, branch: str, usePublishedData: bool, fromRun: bool): bool =
  not(fromRun) implies not(dataOnlyAllowed(eventKind, branch, usePublishedData, fromRun))
pure def lawDataOnlyDeploysNoCode(dataOnly: bool): bool = dataOnly implies not(deploysCode(dataOnly))
pure val fromRunValues = Set(true, false)
```

### A retained leaderboard is listed in the current registry's order, with repositories active since added empty

When the registry's collected repositories are the same ones in another
order, or include repositories that became active after the leaderboard was
collected, the publishing run lists the leaderboard's repositories in the
registry's order and adds each newly active one as a member with no work, as
long as it has a recorded GraphQL node ID. A leaderboard naming a repository
that is no longer collected is not adapted, and publication still refuses
it. When the leaderboard carried the collection's fresh digest, the adapted
file's digest replaces it, since the adaptation changes only the order and
the empty members.

```quint
pure def onlyTargets(deployed: List[str], targets: List[str]): bool = deployed.every(id => targets.some(t => t == id))
pure def adaptedRepositories(deployed: List[str], targets: List[str]): List[str] =
  if (onlyTargets(deployed, targets)) targets else deployed
pure def lawAdaptedListsEveryTarget(deployed: List[str], targets: List[str]): bool =
  onlyTargets(deployed, targets) implies adaptedRepositories(deployed, targets) == targets
pure def lawDroppedRepositoryKept(deployed: List[str], targets: List[str]): bool =
  not(onlyTargets(deployed, targets)) implies adaptedRepositories(deployed, targets) == deployed
pure val deployedValues = Set(List("a", "b"), List("b", "a"), List("a"), List("a", "c"))
pure val targetsValues = Set(List("a", "b"), List("b", "a", "d"))
```
