# Seasons: opted-in monthly pools and a season table

Issue #4056, under the plan of record #4040, starts seasons with their
smallest first version: each project that opts in keeps its own monthly
pool, paid exactly as [reward weights](./rewardWeights.md) and monthly
settlement already pay it, and a season table ranks the members of the
opted-in projects by accepted-work Points over the season's months. There is
no shared pool, no prize and no money of the season's own yet; the table is
display only and never changes a score, a monthly standing, a reward weight, a
share or a payment. The per-project cap split rule below defines how a future
shared pool splits across opted-in projects without any project exceeding its
configured share cap. Season 0's dates are an
open owner decision, so no season is defined until a reviewed change adds
one. Consent to license task records is not part of a season: paid trace
licensing ended on 30 November 2026 and nothing grants a licence again.

The opt-in is `project.slopbot.seasons` of the project manifest, a field of
every immutable revision of the [project registry](../backend/projects.md).
`slopbot` is a presentation field of the revision classifier, so the owner
sets or clears it, like the wanted issues setting, by an owner revision that
publishes at once against the expected revision on the project's settings
page; an administrator exception replaces the whole manifest and records
the setting as it stands. The new-project form does not offer it, so a new
project starts out of seasons. The backend validator accepts only a boolean
(`apps/backend/src/projects/owner/definition.ts`).

The seasons are the public file `apps/app/public/seasons.json`, served at
`/seasons.json` and changed only through reviewed pull requests, as the
[treasury pool registry](../settlement/treasuryPools.md) is. Each season
names its id, its theme, its first and last UTC month and, for each project
that takes part, the project id and the registry revision whose opt-in
admitted it. `pnpm cli season-table --season <id>` rebuilds the table from
that file, the public revision list (`/api/v1/project-revisions`) and the
receipt of each named or later revision recorded before the season ends
(`/api/v1/project-revisions/<id>/<revision>`, whose text must hash to the
digest both name), the public Points journal (`/data/points.json` and its
sixteen shards, each checked against the digest and count the index names,
read again once past caches when they disagree) and the published
leaderboard snapshot (`/data/leaderboard.json`)
(`apps/points/src/kernels/seasons.ts`,
`packages/cli/src/commands/seasonTable.ts`). It reads nothing private.

## Story: A project owner opts in to seasons

> As a project owner, I want my project to take part in a season only when I
> chose it, so that it never receives season traffic I did not ask for.

### A project takes part in seasons only when its saved setting is exactly yes

A missing setting and a saved `false` both mean no. The settings page shows
one checkbox, checked only by a saved `true`; checking it saves `true`, and
unchecking it removes the field. An untouched form keeps the saved meaning.

```quint
type SavedSeasons = SeasonsAbsent | SeasonsYes | SeasonsNo
pure def seasonsOptedIn(saved: SavedSeasons): bool = saved == SeasonsYes
pure def savedSeasons(checked: bool): SavedSeasons = if (checked) SeasonsYes else SeasonsAbsent
pure def lawMissingOptInIsNo(saved: SavedSeasons): bool = saved != SeasonsYes implies not(seasonsOptedIn(saved))
pure def lawUntouchedFormKeepsTheOptIn(saved: SavedSeasons): bool =
  seasonsOptedIn(savedSeasons(seasonsOptedIn(saved))) == seasonsOptedIn(saved)
pure def lawCheckingOptsIn(checked: bool): bool = seasonsOptedIn(savedSeasons(checked)) == checked
pure val savedValues = Set(SeasonsAbsent, SeasonsYes, SeasonsNo)
pure val checkedValues = Set(true, false)
```

## Story: Rank a season by accepted-work Points

> As a member, I want one table of the season's opted-in projects ranked by
> the accepted work I shipped there, so that the season rewards outcomes and
> anyone can reproduce it from the public record.

### A season is a span of whole UTC months with a theme and the projects that opted in

Months are written `YYYYMM`. A season has an id and a theme, its first month
is not after its last, and it names each project once, with a registry
revision of 1 or more. Season ids are unique in the file.

```quint
type SeasonProject = { project: str, revision: int }
type Season = { id: str, theme: str, fromMonth: int, throughMonth: int, projects: List[SeasonProject] }
pure def wellFormedSeason(s: Season): bool =
  s.id != "" and s.theme != "" and s.fromMonth > 0 and s.fromMonth <= s.throughMonth and
  s.projects.every(p => p.project != "" and p.revision >= 1 and s.projects.select(q => q.project == p.project).length() == 1)
pure def wellFormedSeasons(seasons: List[Season]): bool =
  seasons.every(s => wellFormedSeason(s) and seasons.select(t => t.id == s.id).length() == 1)
pure def inSeason(s: Season, month: int): bool = month >= s.fromMonth and month <= s.throughMonth
pure val season0: Season = { id: "s0", theme: "t", fromMonth: 202701, throughMonth: 202703,
  projects: List({ project: "a", revision: 4 }, { project: "b", revision: 2 }) }
pure val sValues = Set(season0, { ...season0, fromMonth: 202704 }, { ...season0, theme: "" },
  { ...season0, projects: List({ project: "a", revision: 4 }, { project: "a", revision: 5 }) })
pure def lawSeasonsNamedOnce(s: Season): bool = not(wellFormedSeasons(List(s, s)))
pure def lawWellFormedSeasonHasItsMonths(s: Season): bool = wellFormedSeason(s) implies inSeason(s, s.fromMonth) and inSeason(s, s.throughMonth)
```

### A project counts in a season month only while its latest revision since the named one opts in

The season names the revision that admitted each project. A month of the
season counts the project only when the project's latest revision recorded
by the end of that month is the named revision or a later one, and opts in.
An owner who clears the opt-in removes the project from the month of that
revision onward, until a later revision opts in again; a month that ended
before the named revision was recorded does not count. A project the season
does not name contributes nothing.

```quint
type Admission = { project: str, revision: int, recordedMonth: int, optedIn: bool }
pure val noAdmission: Admission = { project: "", revision: 0, recordedMonth: 0, optedIn: false }
pure def latestBy(admissions: List[Admission], project: str, month: int): Admission =
  admissions.foldl(noAdmission, (best, a) => if (a.project == project and a.recordedMonth <= month and a.revision > best.revision) a else best)
pure def counted(s: Season, admissions: List[Admission], project: str, month: int): bool =
  val inForce = latestBy(admissions, project, month)
  inSeason(s, month) and inForce.optedIn and s.projects.some(p => p.project == project and inForce.revision >= p.revision)
pure val admissionsValues = Set(List(), List({ project: "a", revision: 4, recordedMonth: 202612, optedIn: true }),
  List({ project: "a", revision: 3, recordedMonth: 202612, optedIn: true }),
  List({ project: "a", revision: 4, recordedMonth: 202612, optedIn: false }),
  List({ project: "a", revision: 4, recordedMonth: 202612, optedIn: true }, { project: "a", revision: 5, recordedMonth: 202702, optedIn: false }),
  List({ project: "a", revision: 4, recordedMonth: 202702, optedIn: true }),
  List({ project: "c", revision: 1, recordedMonth: 202612, optedIn: true }))
pure val projectValues = Set("a", "b", "c")
pure val monthValues = Set(202612, 202701, 202702, 202703)
pure val revisionValues = Set(1, 2, 4)
pure def lawUnnamedProjectNeverCounts(s: Season, admissions: List[Admission], project: str, month: int): bool =
  not(s.projects.some(p => p.project == project)) implies not(counted(s, admissions, project, month))
pure def lawRevisionWithoutOptInNeverCounts(s: Season, project: str, revision: int, month: int): bool =
  not(counted(s, List({ project: project, revision: revision, recordedMonth: month, optedIn: false }), project, month))
pure def lawWithdrawalStopsTheMonth(s: Season, admissions: List[Admission], project: str, month: int): bool =
  val withdrawn = { project: project, revision: latestBy(admissions, project, month).revision + 1, recordedMonth: month, optedIn: false }
  not(counted(s, admissions.append(withdrawn), project, month))
pure def lawEarlierRevisionNeverAdmits(s: Season, project: str, revision: int, month: int): bool =
  s.projects.every(p => p.project != project or p.revision > revision) implies
    not(counted(s, List({ project: project, revision: revision, recordedMonth: month, optedIn: true }), project, month))
```

### A member's season Points are the counted accepted-work credit, less the recorded debits, of each counted project and month

Each bucket is one member, project and month. Its credit is the
accepted-work Points (merged work, trace doubling, resolved issues, material
tests, substantive reviews and evaluated contributions) the member's public
total counts, by the rules of the [Points journal](./journal.md): the
latest revision of each award, no review that the same member also holds a
positive evaluated award for, and one award for each group of project,
category, value month and canonical review or work unit, the highest. Its
request is the member's Slopbot penalties of that project and month as the
journal records them, already the debits applied against the month's
counted credit. The request debits at most the bucket's credit and never
another bucket, as in [penalties](./penalties.md), so a bucket that holds
only accepted work adds exactly what the member's public total gains from
it. Evidence, payout recognition and participation never count.

```quint
type Bucket = { member: str, project: str, month: int, credit: int, requested: int }
pure def appliedDebit(credit: int, requested: int): int =
  if (credit <= 0 or requested <= 0) 0 else if (requested < credit) requested else credit
pure def bucketPoints(b: Bucket): int = b.credit - appliedDebit(b.credit, b.requested)
pure def bucketCounts(s: Season, admissions: List[Admission], b: Bucket): bool =
  counted(s, admissions, b.project, b.month)
pure def seasonPoints(s: Season, admissions: List[Admission], buckets: List[Bucket], member: str): int =
  buckets.foldl(0, (total, b) => total + (if (b.member == member and bucketCounts(s, admissions, b)) bucketPoints(b) else 0))
pure val bucketSample: Bucket = { member: "m", project: "a", month: 202701, credit: 30, requested: 0 }
pure val bucketsValues = Set(List(), List(bucketSample), List(bucketSample, { ...bucketSample, requested: 50 }),
  List(bucketSample, { ...bucketSample, project: "c", credit: 90 }), List({ ...bucketSample, month: 202612 }))
pure val memberValues = Set("m", "n")
pure def lawDebitNeverExceedsCredit(b: Bucket): bool = b.credit >= 0 implies bucketPoints(b) >= 0
pure val bValues = Set(bucketSample, { ...bucketSample, requested: 10 }, { ...bucketSample, requested: 50 }, { ...bucketSample, credit: 0, requested: 10 })
pure def lawUncountedProjectAddsNothing(s: Season, admissions: List[Admission], buckets: List[Bucket], member: str, b: Bucket): bool =
  not(counted(s, admissions, b.project, b.month)) implies
    seasonPoints(s, admissions, buckets.append(b), member) == seasonPoints(s, admissions, buckets, member)
pure def lawMonthOutsideTheSeasonAddsNothing(s: Season, admissions: List[Admission], buckets: List[Bucket], member: str, b: Bucket): bool =
  not(inSeason(s, b.month)) implies
    seasonPoints(s, admissions, buckets.append(b), member) == seasonPoints(s, admissions, buckets, member)
```

### The season table ranks members by Points alone, and equal Points share a rank

A member is listed when the season's Points are above zero. The rank is one
more than the number of listed members with more Points; the number of pull
requests, reviews or awards never enters it. Equal Points are ordered by
GitHub account id. The `/seasons` page shows the table without the owner
accounts and ranks the remaining members among themselves
([public rankings](../frontend/projections.md#a-public-ranking-leaves-out-the-owner-accounts-and-ranks-everyone-else-among-themselves));
the season's Points and its project shares are unchanged. When only owner
accounts are listed the page says that nobody is ranked, and only a table
with no listed member reads as no Points recorded.

```quint
pure def seasonRank(totals: List[int], points: int): int =
  1 + totals.foldl(0, (count, total) => count + (if (total > points) 1 else 0))
pure def listed(points: int): bool = points > 0
pure val totalsValues = Set(List(), List(30), List(90, 30, 30))
pure val leftValues = Set(10, 30, 90)
pure val rightValues = Set(10, 30, 90)
pure def lawEqualPointsShareARank(totals: List[int], left: int, right: int): bool =
  left == right implies seasonRank(totals, left) == seasonRank(totals, right)
pure def lawMorePointsNeverRankLower(totals: List[int], left: int, right: int): bool =
  left > right implies seasonRank(totals, left) <= seasonRank(totals, right)
```

## Story: Compare models and clients over a season

> As a member choosing an agent, I want the season's pull requests on the
> opted-in projects counted by the model and client their authors declared,
> so that I can see which ones ship accepted work there.

### The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients

The table reads the published leaderboard snapshot's pull-request outcomes,
the same data and rules as the [merge rate tables](../frontend/views.md):
each pull request of a project counted in its outcome month, or its opening
month while still open, counts in that month for every exact model and
every client its own author declared, with model identities folded as those
tables fold them. A row's decided sample, merge rate and sample minimum are
theirs, and a row below the minimum is not shown. A merged pull request
also brings the merged and trace-doubling Points the members' public totals
count for it to each of its rows. Rows are ranked by those Points alone, as
members are, and equal Points are ordered by decided pull requests and then
by name.

```quint
import views as V from "../frontend/views"
type PullState = PullOpen | PullMerged | PullClosed
type SeasonPull = { project: str, month: int, tools: List[str], state: PullState, points: int }
pure def toolPulls(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str): List[SeasonPull] =
  pulls.select(p => counted(s, admissions, p.project, p.month) and p.tools.includes(tool))
pure def toolTally(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str): V::PullOutcome =
  val mine = toolPulls(s, admissions, pulls, tool)
  { opened: mine.length(), merged: mine.select(p => p.state == PullMerged).length(), closed: mine.select(p => p.state == PullClosed).length() }
pure def toolPoints(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str): int =
  toolPulls(s, admissions, pulls, tool).foldl(0, (total, p) => total + (if (p.state == PullMerged) p.points else 0))
pure def toolShown(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str): bool =
  V::outcomeRowShown(toolTally(s, admissions, pulls, tool))
pure val pullSample: SeasonPull = { project: "a", month: 202701, tools: List("x"), state: PullMerged, points: 30 }
pure val pullsValues = Set(List(), List(pullSample, pullSample, pullSample, pullSample, pullSample),
  List(pullSample, { ...pullSample, state: PullClosed, points: 0 }, { ...pullSample, state: PullOpen, points: 0 }),
  List(pullSample, { ...pullSample, project: "c" }, { ...pullSample, month: 202612 }))
pure val toolValues = Set("x", "y")
pure val pValues = Set(pullSample, { ...pullSample, project: "c" }, { ...pullSample, state: PullClosed, points: 0 })
pure def lawTallyKeepsOpenedAboveDecided(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str): bool =
  val t = toolTally(s, admissions, pulls, tool)
  t.opened >= V::decidedPulls(t)
pure def lawUncountedPullAddsNothing(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str, p: SeasonPull): bool =
  not(counted(s, admissions, p.project, p.month)) implies
    (toolTally(s, admissions, pulls.append(p), tool) == toolTally(s, admissions, pulls, tool) and
     toolPoints(s, admissions, pulls.append(p), tool) == toolPoints(s, admissions, pulls, tool))
pure def lawUnmergedPullBringsNoPoints(s: Season, admissions: List[Admission], pulls: List[SeasonPull], tool: str, p: SeasonPull): bool =
  p.state != PullMerged implies toolPoints(s, admissions, pulls.append(p), tool) == toolPoints(s, admissions, pulls, tool)
```

### The model and client table says whether the snapshot covers the whole season

The leaderboard snapshot covers a rolling window of about 35 days, so the
table names that window and is complete only when the window starts no later
than the season's first instant and ends no earlier than the instant after
its last month; otherwise it is partial. A season longer than the window is
therefore partial from the live snapshot, and only an archived snapshot that
covers it (`--leaderboard <path>`) rebuilds its full table; the member table
needs no archive, because the journal keeps every revision. A snapshot
without pull-request outcomes leaves the table unavailable, never empty.

```quint
type Coverage = CoverageComplete | CoveragePartial | CoverageUnavailable
pure def outcomeCoverage(present: bool, seasonStart: int, seasonEnd: int, windowFrom: int, windowTo: int): Coverage =
  if (not(present)) CoverageUnavailable
  else if (windowFrom <= seasonStart and windowTo >= seasonEnd) CoverageComplete
  else CoveragePartial
pure val seasonStartValues = Set(100, 200)
pure val seasonEndValues = Set(300, 400)
pure val windowFromValues = Set(50, 150)
pure val windowToValues = Set(350, 450)
pure val presentValues = Set(true, false)
pure def lawMissingOutcomesAreUnavailable(seasonStart: int, seasonEnd: int, windowFrom: int, windowTo: int): bool =
  outcomeCoverage(false, seasonStart, seasonEnd, windowFrom, windowTo) == CoverageUnavailable
pure def lawLateWindowIsPartial(seasonStart: int, seasonEnd: int, windowFrom: int, windowTo: int): bool =
  windowFrom > seasonStart implies outcomeCoverage(true, seasonStart, seasonEnd, windowFrom, windowTo) == CoveragePartial
```

## Story: Split a shared season pool with a per-project cap

> As a season organizer, I want a shared season pool split across opted-in
> projects by their accepted-work Points without any project taking more than
> a set share, so that one large project never sweeps the whole pool.

### Each project's share is capped in basis points and excess redistributes to uncapped projects by Points

A cap is 1 to 10,000 basis points of the pool (`defaultSeasonCapBasisPoints` is
1,000, 10% of the pool being split). The per-project ceiling is the whole-unit
quotient `pool * capBps / 10000`. Each input project carries a unique positive
rank (`projectId` sorted in code-unit order) and nonnegative Points. Projects
with zero Points receive zero. Repeated passes clamp every remaining project
whose proportional share reaches the ceiling to that ceiling and carry the
leftover pool to the uncapped projects, up to one pass per project. Once no
uncapped project reaches the ceiling, the remaining pool splits among the
uncapped projects by largest remainder, breaking equal remainders toward the
lower project rank. When fewer positive-Points projects exist than can absorb
the pool under the cap, each receives the ceiling and the remainder stays
unallocated so no project ever exceeds its cap.

```quint
pure val defaultSeasonCapBasisPoints = 1000
type ProjectPoints = { project: int, points: int }
type ProjectShare = { project: int, share: int, capped: bool }
type CapState = { capped: List[int], remainingPool: int }

pure def validCapBasisPoints(capBps: int): bool = capBps >= 1 and capBps <= 10000

pure def validProjectPoints(entries: List[ProjectPoints]): bool =
  entries.every(e => e.project > 0 and e.points >= 0 and entries.select(other => other.project == e.project).length() == 1)

pure def projectCap(pool: int, capBps: int): int =
  if (pool <= 0 or capBps <= 0) 0
  else if (capBps >= 10000) pool
  else pool * capBps / 10000

pure def openEntries(entries: List[ProjectPoints], capped: List[int]): List[ProjectPoints] =
  entries.select(e => e.points > 0 and not(capped.includes(e.project)))

pure def sumProjectPoints(entries: List[ProjectPoints]): int =
  entries.foldl(0, (acc, e) => acc + e.points)

pure def capHits(pass: CapState, entries: List[ProjectPoints], cap: int): List[ProjectPoints] =
  val open = openEntries(entries, pass.capped)
  val openPoints = sumProjectPoints(open)
  if (cap <= 0 or openPoints <= 0 or pass.remainingPool <= 0) List()
  else open.select(e => e.points * pass.remainingPool >= cap * openPoints)

pure def capStep(pass: CapState, entries: List[ProjectPoints], cap: int): CapState =
  val hits = capHits(pass, entries, cap)
  if (hits.length() == 0) pass
  else {
    capped: pass.capped.concat(hits.listMap(e => e.project)),
    remainingPool: pass.remainingPool - hits.length() * cap
  }

pure def settleCaps(pool: int, cap: int, entries: List[ProjectPoints]): CapState =
  entries.foldl({ capped: List(), remainingPool: pool }, (pass, unused) => capStep(pass, entries, cap))

pure def openFloor(remainingPool: int, openPoints: int, entry: ProjectPoints): int =
  if (openPoints > 0 and remainingPool > 0) remainingPool * entry.points / openPoints else 0

pure def openRemainder(remainingPool: int, openPoints: int, entry: ProjectPoints): int =
  if (openPoints > 0 and remainingPool > 0) remainingPool * entry.points % openPoints else 0

pure def openFloorTotal(remainingPool: int, openPoints: int, open: List[ProjectPoints]): int =
  open.foldl(0, (acc, e) => acc + openFloor(remainingPool, openPoints, e))

pure def openRemainderRank(remainingPool: int, openPoints: int, entry: ProjectPoints, open: List[ProjectPoints]): int =
  open.select(other =>
    openRemainder(remainingPool, openPoints, other) > openRemainder(remainingPool, openPoints, entry) or
    (openRemainder(remainingPool, openPoints, other) == openRemainder(remainingPool, openPoints, entry) and other.project < entry.project)
  ).length()

pure def settledShareOf(entry: ProjectPoints, cap: int, capPass: CapState, open: List[ProjectPoints], openPoints: int, leftover: int): ProjectShare =
  if (entry.points <= 0) { project: entry.project, share: 0, capped: false }
  else if (capPass.capped.includes(entry.project)) { project: entry.project, share: cap, capped: true }
  else {
    project: entry.project,
    share: openFloor(capPass.remainingPool, openPoints, entry) +
      (if (openRemainderRank(capPass.remainingPool, openPoints, entry, open) < leftover) 1 else 0),
    capped: false
  }

pure def cappedSeasonSharesFromCap(pool: int, cap: int, entries: List[ProjectPoints]): List[ProjectShare] =
  val capPass = settleCaps(pool, cap, entries)
  val open = openEntries(entries, capPass.capped)
  val openPoints = sumProjectPoints(open)
  val leftover = capPass.remainingPool - openFloorTotal(capPass.remainingPool, openPoints, open)
  entries.listMap(e => settledShareOf(e, cap, capPass, open, openPoints, leftover))

pure def cappedSeasonShares(pool: int, capBps: int, entries: List[ProjectPoints]): List[ProjectShare] =
  val cap = projectCap(pool, capBps)
  if (pool <= 0 or not(validCapBasisPoints(capBps)) or not(validProjectPoints(entries)) or cap <= 0)
    entries.listMap(e => { project: e.project, share: 0, capped: false })
  else cappedSeasonSharesFromCap(pool, cap, entries)

pure def shareTotal(shares: List[ProjectShare]): int =
  shares.foldl(0, (acc, row) => acc + row.share)

pure def lawCapNeverExceedsPool(pool: int, capBps: int): bool =
  (pool >= 0 and validCapBasisPoints(capBps)) implies
    (projectCap(pool, capBps) >= 0 and projectCap(pool, capBps) <= pool)

pure def lawNoProjectExceedsCap(pool: int, capBps: int, entries: List[ProjectPoints]): bool =
  (pool >= 0 and validCapBasisPoints(capBps) and validProjectPoints(entries)) implies
    cappedSeasonShares(pool, capBps, entries).every(row => row.share >= 0 and row.share <= projectCap(pool, capBps))

pure def lawZeroPointsGetsZeroShare(pool: int, capBps: int, entries: List[ProjectPoints]): bool =
  (pool >= 0 and validCapBasisPoints(capBps) and validProjectPoints(entries)) implies
    cappedSeasonShares(pool, capBps, entries).every(row =>
      entries.some(e => e.project == row.project and (e.points == 0 implies row.share == 0)))

pure def lawCappedSharesNeverExceedPool(pool: int, capBps: int, entries: List[ProjectPoints]): bool =
  (pool >= 0 and validCapBasisPoints(capBps) and validProjectPoints(entries)) implies
    shareTotal(cappedSeasonShares(pool, capBps, entries)) <= pool

pure def lawCapRedistributesExcess(pool: int): bool =
  pool == 1000 implies
    cappedSeasonShares(pool, 4000, List({ project: 1, points: 70 }, { project: 2, points: 25 }, { project: 3, points: 5 })) ==
    List({ project: 1, share: 400, capped: true }, { project: 2, share: 400, capped: true }, { project: 3, share: 200, capped: false })

pure val poolValues = Set(0, 5, 100, 1000)
pure val capBpsValues = Set(1000, 4000, 10000)
pure val entriesValues = Set(
  List(),
  List({ project: 1, points: 100 }),
  List({ project: 1, points: 70 }, { project: 2, points: 25 }, { project: 3, points: 5 }),
  List({ project: 1, points: 90 }, { project: 2, points: 10 }, { project: 3, points: 0 }),
  List({ project: 1, points: 30 }, { project: 2, points: 30 }, { project: 3, points: 30 }, { project: 4, points: 30 })
)
```
