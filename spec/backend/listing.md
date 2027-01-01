# Project discovery placement

PRD sections 2, 7 and 9. Featured and Community projects share the one D1
registry. The listing tier is a field of each immutable revision of the
[project registry](./projects.md), set by an administrator's placement
revision and never by funding. This library states what the public registry
reads (`GET /api/v1/projects`, `GET /api/v1/projects/:id`, the skill
artifacts and `/.well-known/slop/projects.json`) may show for one project,
given its registry state, its [security state](../security/enforcement.md) and
the registry-wide [closure](./projectRegistry.md) of the project (the
restricted project, if any, that claims one of its repository ids or paths).
Pages never read chain or GitHub state per view; they serve the cached D1
snapshot whose cache key includes the enforcement generation, so a new
restriction replaces every cached list, skill and archive on the next request.

## Story: Find Featured and Community projects independently of funding

### A restricted project is closed on every public route and a paused one stays listed

`GET /api/v1/projects` lists every restricted project under `restrictions`,
and readers treat it as paused and retired; `GET /api/v1/projects/:id`
answers 410 for it. This covers a two-flag pause, which is a contributor-flags
quarantine without a registry revision, and a project closed by another
project's restriction on a shared repository id or path, which names that
source project for its appeal. A paused project that is not retired
and not restricted stays listed. A retired project (owner removal,
administrator delisting or the restriction's retired revision) disappears from
lists while its history still resolves.

```quint
import closureConsent as C from "./closureConsent"
import projects as P from "./projects"
import enforcement as E from "../security/enforcement"
import projectRegistry as R from "./projectRegistry"
type PublicRead = Listed | Gone | NotFound
pure def restricted(security: E::Enforcement, closure: R::Closure): bool =
  security.restriction != E::Clear or closure.project != security.projectId or closure.source != 0
pure def visible(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  P::listed(project) and not(restricted(security, closure))
pure def inTier(project: P::Project, security: E::Enforcement, closure: R::Closure, tier: P::Tier): bool =
  visible(project, security, closure) and project.tier == tier
pure def publicRead(project: P::Project, security: E::Enforcement, closure: R::Closure): PublicRead =
  if (project.revision == 0) NotFound else if (restricted(security, closure)) Gone
  else if (project.tier == P::Retired) NotFound else Listed
pure def lawRetiredHidden(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  project.tier == P::Retired implies (not(visible(project, security, closure)) and publicRead(project, security, closure) != Listed)
pure def lawRestrictedHidden(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  restricted(security, closure) implies not(visible(project, security, closure)) and publicRead(project, security, closure) != Listed
pure def lawFlagPauseHidden(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  security.restriction == E::FlagQuarantine implies not(visible(project, security, closure))
pure def lawSharedRestrictionHidden(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  closure.source != 0 implies publicRead(project, security, closure) != Listed
pure def lawPauseKeepsListing(project: P::Project, security: E::Enforcement, closure: R::Closure): bool =
  visible(project, security, closure) implies visible({ ...project, status: P::Paused }, security, closure)
```

### Funding never decides placement and placement never establishes funding

Ordinary and bounty projects follow the same predicates. Placement changes do
not change funding, rewards, clearance or recorded obligations. The tier and
these registry reads stay independent of funding. The home page lists every
open Featured and Community project in its tier regardless of funding (owner
decision, 17 November 2026, Slop development `47f9b35c1`). /sponsors applies
`listedThisMonth` of the [monthly listing](../frontend/poolListing.md), a
registry rule that reads no funding (Slop development `b1b08de50`,
`src/lib/pool-funding.ts`), and agent discovery applies the
[publication](../contributor/publication.md) rule, which imports it
(`backend/projects/skill-publication.ts`); both also leave out a project
paused at its [intake cap](./intakeCap.md) or out of rotation under the
[backlog rule](./backlogRule.md). Those rules are stated there and
not here; they apply on top of these predicates and never move a project
between tiers. An honor-system promise changes no listing. Whether a project
is on Slop at all does follow its money, and the
[next story](#story-show-only-projects-that-pay) states it.

A registry record still carries `reward.fundingState`,
`reward.committedMinor`, `reward.paymentMode`, `funding.mode` and
`funding.disclosure` from before project vaults. They do not say whether a
month is funded or whether payments are on. `GET /api/v1/projects/:id`
therefore answers a `fundingSource` beside the unchanged record: it names
those fields as legacy and gives the pool funding and vault reads to use
instead. `GET /api/v1/projects` keeps its three keys, because the collector
refuses any other (operator decision, 17 December 2026).

```quint
pure def lawFundingDoesNotChoosePlacement(project: P::Project, security: E::Enforcement, closure: R::Closure, tier: P::Tier): bool =
  inTier(project, security, closure, tier) == inTier({ ...project, funded: not(project.funded) }, security, closure, tier)
pure def lawHonorPromiseChangesNoListing(project: P::Project, security: E::Enforcement, closure: R::Closure, tier: P::Tier): bool =
  inTier(project, security, closure, tier) == inTier({ ...project, honorSystem: not(project.honorSystem) }, security, closure, tier) and
  publicRead(project, security, closure) == publicRead({ ...project, honorSystem: not(project.honorSystem) }, security, closure)
pure def lawPlacementLeavesFundingAndClearance(project: P::Project, by: int, tier: P::Tier): bool =
  P::canPlace(project, by, tier) implies
    (P::place(project, by, tier).funded == project.funded and P::place(project, by, tier).status == project.status and
     P::place(project, by, tier).repositories == project.repositories)
pure def lawReinstatementNeverRestoresFeatured(project: P::Project): bool =
  P::restorable(project) implies P::withCommunityRestored(true, project).tier == P::Community and
    P::withCommunityRestored(true, project).status == P::Paused
pure val listedProject: P::Project = { ...P::initial, revision: 1, creator: 1, steward: 1, branch: 1, license: P::license1,
  history: List({ number: 1, kind: P::Created, status: P::Paused, tier: P::Community, by: 1 }) }
pure val projectValues = Set(P::initial, listedProject, { ...listedProject, tier: P::Featured },
  { ...listedProject, tier: P::Retired, retirement: P::RestrictionRetired }, { ...listedProject, funded: true },
  { ...listedProject, honorSystem: true })
pure val securityValues = Set(E::initial, { ...E::initial, restriction: E::FlagQuarantine, epoch: 1 },
  { ...E::initial, restriction: E::ModeratorBan, epoch: 1 })
pure val closureValues = Set({ project: 1, source: 0 }, { project: 1, source: 2 }, { project: 1, source: 1 }, { project: 2, source: 0 })
pure val byValues = Set(1, 5)
pure val tierValues = Set(P::Community, P::Featured, P::Retired)
```

## Story: Show only projects that pay

> As a contributor or a coding agent, I want every project on Slop to hold
> money for this month's work, so that I never work on one that has none.

### A project is on Slop only while this month's pool is in its vault, its paid security program is open, or it has an outside prize

A registered project, neither retired nor restricted, is on Slop while
`listedThisMonth` of the [monthly listing](../frontend/poolListing.md) holds:
its vaults hold the current UTC month's pool in any asset, a stablecoin or any
token, or its paid security program is open, or its reward is an outside prize
(operator decision, 1 January 2027). There is no minimum and no judgement of a
token's value. A month counts from the moment its money is in, whatever the
vault held on the 1st, and no month lock is needed (`F::holdsThisMonth`, which
runs from the same hour). Money an earlier month is still due counts for that
month first, and a withdrawal that leaves the month short takes the project off.
A funding read that is loading, stale or failed removes nobody. The rule starts
on 12 January 2027 at 00:00 UTC, at least seven days after owners were told; before that every
registered project shows as it did. A project comes back by itself on the next
read that shows its month funded, and a new project starts off Slop until then.

```quint
import poolListing as L from "../frontend/poolListing"
import projections as F from "../frontend/projections"
import money as M from "../settlement/money"
pure val onSlopStartsAtHours = F::heldMonthStartsAtHours
pure def onSlopRuleRuns(now: int): bool = now >= onSlopStartsAtHours
pure def paysThisMonth(facts: L::ListingFacts): bool = L::listedThisMonth(facts) or F::holdsThisMonth(facts.pool)
pure def onSlop(facts: L::ListingFacts, now: int): bool = not(onSlopRuleRuns(now)) or paysThisMonth(facts)
pure def lawEveryoneIsOnSlopBeforeTheStart(facts: L::ListingFacts, now: int): bool =
  not(onSlopRuleRuns(now)) implies onSlop(facts, now)
pure def lawFundedInAnyAssetIsOnSlop(facts: L::ListingFacts, now: int): bool =
  (facts.pool.monthlyPool and F::poolDisplay(facts.pool) == F::PoolFunded) implies onSlop(facts, now)
pure def lawOpenProgramOrOutsidePrizeIsOnSlop(facts: L::ListingFacts, now: int): bool =
  (facts.securityOpen or not(facts.pool.monthlyPool)) implies onSlop(facts, now)
pure def lawUnusableReadRemovesNobody(facts: L::ListingFacts, now: int): bool =
  (not(L::fundingUsable(facts.pool)) and M::positiveAmount(facts.pool.amount)) implies onSlop(facts, now)
pure def lawUnfundedMonthIsOffSlop(facts: L::ListingFacts, now: int): bool =
  (onSlopRuleRuns(now) and facts.pool.monthlyPool and not(facts.securityOpen) and L::fundingUsable(facts.pool)
    and not(F::holdsThisMonth(facts.pool)) and F::poolDisplay(facts.pool) != F::PoolFunded) implies not(onSlop(facts, now))
pure def lawHeldMonthIsOnSlop(facts: L::ListingFacts, now: int): bool = F::holdsThisMonth(facts.pool) implies onSlop(facts, now)
pure def lawListedProjectIsOnSlop(facts: L::ListingFacts, now: int): bool = L::listedThisMonth(facts) implies onSlop(facts, now)
pure val factsValues = Set(
  { securityOpen: false, pool: F::fundedPool },
  { securityOpen: false, pool: F::heldPool },
  { securityOpen: false, pool: { ...F::heldPool, freeAll: List(15) } },
  { securityOpen: false, pool: { ...F::heldPool, freeAll: List(0), heldSinceStart: List(0) } },
  { securityOpen: false, pool: { ...F::fundedPool, freeAtStart: List(0), freeNow: List(0), freeAll: List(0) } },
  { securityOpen: false, pool: { ...F::fundedPool, freeAtStart: List(0), monthStartRead: false } },
  { securityOpen: false, pool: { ...F::fundedPool, freeAtStart: List(0), freeNow: List(0), freeAll: List(0), monthStartRead: false } },
  { securityOpen: true, pool: { ...F::fundedPool, freeAtStart: List(0), freeNow: List(0), freeAll: List(0) } },
  { securityOpen: false, pool: { ...F::fundedPool, read: F::PoolFailed, freeAtStart: List(0) } },
  { securityOpen: false, pool: { ...F::fundedPool, read: F::PoolFailed, amount: List(0) } },
  { securityOpen: false, pool: { ...F::fundedPool, monthlyPool: false, amount: List(0) } })
pure val nowValues = Set(0).union(Set(onSlopStartsAtHours - 1)).union(Set(onSlopStartsAtHours)).union(Set(onSlopStartsAtHours + 24))
```

### A project that is not on Slop is on no public list and its public reads answer not found

`GET /api/v1/projects` and `GET /api/v1/project-revisions` list only projects
on Slop, and `GET /api/v1/projects/:id`, its wanted items and its
[skill artifacts](../contributor/publication.md) answer not found for any
other. Once the rule runs, a list that leaves anyone out also says
`partial: true`, so a reader that needs every registered project can tell. A
restricted project keeps its entry under `restrictions` and its 410. A
revision's own [receipt](./revisionReceipts.md) still resolves by its number,
because installed skills and the admission scan check a digest against it.

A request that carries an operator key (`POINTS_PROTECTION_TOKEN` or
`OPERATOR_FEED_TOKEN`, as `Authorization: Bearer`) reads the same addresses in
full: every registered project, as before the rule, never cached. A deployment
that holds no operator key leaves nobody out, because nothing there could then
read the full list. Points
collection, releases and the payment keeper read it that way. Without a key,
or with a wrong one, they get the public answer and stop on `partial: true`,
so a missing key never drops a project from scoring or payment.

`GET /api/v1/project-records` lists what the site needs to show finished work
on a project that is not on Slop: its id, slug, name, repositories and the
reward terms of past months. It names no current or later amount, and the site
treats each entry as retired: history resolves and nothing lists it.

```quint
type Reader = PublicReader | OperatorReader
pure def ruleHours(operatorKeyHeld: bool, now: int): int = if (operatorKeyHeld) now else 0
pure def lawNobodyIsLeftOutWithoutAnOperatorKey(now: int): bool = not(onSlopRuleRuns(ruleHours(false, now))) and ruleHours(true, now) == now
pure def shownRead(read: PublicRead, here: bool, reader: Reader): PublicRead =
  if (reader == PublicReader and read == Listed and not(here)) NotFound else read
pure def inProjectList(read: PublicRead, here: bool, now: int, reader: Reader): bool =
  reader == OperatorReader or not(onSlopRuleRuns(now)) or (read == Listed and here)
pure def inProjectRecords(read: PublicRead, here: bool, now: int): bool = not(inProjectList(read, here, now, PublicReader))
pure def listIsPartial(leftOut: int): bool = leftOut > 0
pure def lawOperatorReadsEveryProject(read: PublicRead, here: bool, now: int): bool =
  inProjectList(read, here, now, OperatorReader) and shownRead(read, here, OperatorReader) == read
pure def lawOffSlopIsNotFound(read: PublicRead): bool = shownRead(read, false, PublicReader) != Listed
pure def lawRestrictedStaysGone(here: bool, reader: Reader): bool = shownRead(Gone, here, reader) == Gone
pure def lawListedOrRecordedNeverBoth(read: PublicRead, here: bool, now: int): bool =
  inProjectList(read, here, now, PublicReader) != inProjectRecords(read, here, now)
pure def lawListKeepsEveryoneBeforeTheStart(read: PublicRead, here: bool, now: int): bool =
  not(onSlopRuleRuns(now)) implies inProjectList(read, here, now, PublicReader)
pure val readValues = Set(Listed, Gone, NotFound)
pure val readerValues = Set(PublicReader, OperatorReader)
```

### The owner and a sponsor can still open a project that is not on Slop to fund it

`GET /api/v1/project-setup/:id/record` answers the full record to an account
that listed the project, its steward, an administrator, or anyone the manage
page's own live authority check admits, so an owner who has not installed
Slopbot yet still reaches the setup that asks for it.
`GET /api/v1/projects/:id/funding` answers anyone who holds the project's fund
link with what a deposit needs (name, this pool's amounts, asset and vault)
once the project has a vault; no list links to it, and it is never cached or
indexed. Both take the project's id or slug. A retired or restricted project
answers neither as fundable.

```quint
pure def fundingRecordServed(read: PublicRead, hasVault: bool): bool = read == Listed and hasVault
pure def lawClosedProjectTakesNoDeposit(read: PublicRead, hasVault: bool): bool =
  read != Listed implies not(fundingRecordServed(read, hasVault))
```

### The owner hears once before the rule starts and once for each month the project comes off Slop

From the release on, the owner of a project that would not be on Slop gets one
Inbox notice with the date and a link to the fund page. Once the rule runs, the
owner gets one for each UTC month in which the project comes off, and never a
second for the same month. It comes off when it was on: for its first such
notice because it was registered before the start, and in any month because its
vaults held last month's or this month's amount at some point since the month's
first read (`heldLately`). A project that only stays off hears nothing more, and
one that was never on Slop hears nothing. The notices use the `project_revision` kind and recipients of
the [backlog rule](./backlogRule.md), under the key prefix `on-slop:`, send no
new kind of email, and no key is sent twice. A funding read that cannot be
used sends nothing.

```quint
type OnSlopNotice = ComingOffNotice | CameOffNotice | NoOnSlopNotice
pure def onSlopNotice(facts: L::ListingFacts, now: int, wasOn: bool): OnSlopNotice =
  if (paysThisMonth(facts) or not(L::fundingUsable(facts.pool))) NoOnSlopNotice
  else if (not(onSlopRuleRuns(now))) ComingOffNotice
  else if (wasOn) CameOffNotice else NoOnSlopNotice
pure def onSlopNoticeKind(notice: OnSlopNotice): str =
  if (notice == ComingOffNotice) "preview" else if (notice == CameOffNotice) "off" else ""
pure def heldLately(pool: F::PoolFacts): bool =
  (M::positiveAmount(pool.amount) and M::compareAmounts(pool.heldSinceStart, pool.amount) >= 0)
    or (M::positiveAmount(pool.earlierAmount) and M::compareAmounts(pool.heldSinceStart, pool.earlierAmount) >= 0)
pure def wasOnSlop(pool: F::PoolFacts, registeredBefore: bool, offSent: bool): bool =
  (registeredBefore and not(offSent)) or heldLately(pool)
pure def noticeMark(kind: str, period: int): int = if (kind == "preview") 1 else if (kind == "off") period else 0
pure def noticeUnsent(kind: str, period: int, sentMarks: Set[int]): bool =
  noticeMark(kind, period) > 0 and not(sentMarks.contains(noticeMark(kind, period)))
pure def lawNoticeNeverForAProjectThatPays(facts: L::ListingFacts, now: int, wasOn: bool): bool =
  paysThisMonth(facts) implies onSlopNotice(facts, now, wasOn) == NoOnSlopNotice
pure def lawPreviewOnlyBeforeTheStart(facts: L::ListingFacts, now: int, wasOn: bool): bool =
  onSlopNotice(facts, now, wasOn) == ComingOffNotice implies not(onSlopRuleRuns(now))
pure def lawEachNoticeIsSentOnce(kind: str, period: int, sentMarks: Set[int]): bool =
  not(noticeUnsent(kind, period, sentMarks.union(Set(noticeMark(kind, period)))))
pure def lawAnotherMonthIsToldAgain(period: int): bool = noticeUnsent("off", period, Set(1).union(Set(period - 1)))
pure def lawAProjectThatOnlyStaysOffIsNotToldAgain(pool: F::PoolFacts, registeredBefore: bool): bool =
  not(heldLately(pool)) implies not(wasOnSlop(pool, registeredBefore, true))
pure val kindValues = Set("", "preview", "off")
pure val periodValues = Set(202701, 202702)
pure val sentMarksValues = Set(Set(), Set(1), Set(1, 202701))
pure val poolValues = factsValues.map(facts => facts.pool)
pure val registeredBeforeValues = Set(true, false)
```
