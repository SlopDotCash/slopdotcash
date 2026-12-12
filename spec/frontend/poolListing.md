# Monthly listing and the home grid

PRD sections 5 and 7: a monthly pool is listed only in a month its vaults
fund (operator decision, 18 November 2026, restored 4 December 2026). Its
configured amount for this month must be positive and the month Funded by the
[pool funding](./projections.md) rule (`poolDisplay`); an owner's
honor-system promise is presentation only and never lists a project. A
funding read that cannot be used, loading, stale or failed, lists a pool on
its amount alone, so an outage of the read hides nothing. Sources at Slop
development `8660a6121`: `src/lib/pool-funding.ts:420–431`
(`listedThisMonth`), `src/lib/home-projects.ts` (`homeProjects`,
`homeProjectDescription`, `homeProjectOrder`), `src/App.tsx:807–866,960–1035`
(`CommunityProjects`, `HomePage`), `src/App.tsx:1269–1323`
(`ProjectInstallPanel`), `src/PublicPages.tsx:666–678` (`SponsorsPage`) and
`src/lib/intake-cap.mjs`; the retained development model is
`formal/models/ui/ui_project_listing.qnt`. These are display filters over the
registry's listing: the Featured and Community tiers
([listing](../backend/listing.md)) and every project state are unchanged, and
so are Points, collection, scoring and the monthly close. /sponsors and agent
discovery (`/.well-known/slop/projects.json`,
[publication](../contributor/publication.md)) list by `listedThisMonth`
whatever the project's status; Home also needs an active, placed project.
Each of them also leaves out a project paused at its intake cap or
out of rotation under the [backlog rule](../backend/backlogRule.md). Home's
Projects section opens on these funded projects and offers an "All projects"
view that adds the projects this listing leaves out for their funding alone,
each labelled unfunded with no prize amount (owner request, 6 December 2026);
/sponsors and agent discovery keep listing funded projects only.

## Story: List a monthly pool only in a month its vaults fund

> As a contributor, I want the lists to show only monthly pools whose money
> is in the vault this month, so that I do not pick a project that has
> nothing to pay.

### A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount

A monthly pool's amount is the registry's amount for the current UTC month,
its month override resolved (`pool.amount`). A monthly pool with no open
security program is listed on /sponsors, agent discovery and Home only when
that amount is positive and, while the funding read is current, the month is
Funded (`P::poolDisplay`, [projections](./projections.md)): the vaults' first
read of the 1st held the month, or its pledges lock it. A current read that
shows the month unfunded or withdrawn leaves the project out, whatever the
owner promised: an honor-system promise (`P::promiseWarning`) is never
funding. A zero amount leaves the project out whatever any vault holds. A
funding read that is loading, stale or failed cannot say whether the month is
funded, so the pool is listed on its positive amount alone (fail open). A
project with an open security program and a project with any other reward
kind stay listed whatever the read.

```quint
import projections as P from "./projections"
import views as V from "./views"
import money as M from "../settlement/money"
type ListingFacts = { securityOpen: bool, pool: P::PoolFacts }
pure def fundingUsable(pool: P::PoolFacts): bool = pool.read == P::PoolCurrent
pure def monthFunded(pool: P::PoolFacts): bool = not(fundingUsable(pool)) or P::poolDisplay(pool) == P::PoolFunded
pure def listedThisMonth(listing: ListingFacts): bool =
  not(listing.pool.monthlyPool) or listing.securityOpen
    or (M::positiveAmount(listing.pool.amount) and monthFunded(listing.pool))
pure def lawFundedPoolIsListed(listing: ListingFacts): bool =
  (listing.pool.monthlyPool and P::poolDisplay(listing.pool) == P::PoolFunded) implies listedThisMonth(listing)
pure def lawUnfundedCurrentReadLeaves(listing: ListingFacts): bool =
  (listing.pool.monthlyPool and not(listing.securityOpen) and fundingUsable(listing.pool)
    and P::poolDisplay(listing.pool) != P::PoolFunded) implies not(listedThisMonth(listing))
pure def lawPromiseNeverLists(promise: P::PromiseFacts): bool =
  (fundingUsable(promise.pool) and P::promiseWarning(promise) != P::NoPromise)
    implies not(listedThisMonth({ securityOpen: false, pool: promise.pool }))
pure def lawUnusableReadListsOnAmount(listing: ListingFacts): bool =
  not(fundingUsable(listing.pool)) implies (listedThisMonth(listing)
    iff (not(listing.pool.monthlyPool) or listing.securityOpen or M::positiveAmount(listing.pool.amount)))
pure def lawZeroAmountLeaves(listing: ListingFacts): bool =
  (listing.pool.monthlyPool and not(listing.securityOpen) and not(M::positiveAmount(listing.pool.amount)))
    implies not(listedThisMonth(listing))
pure def lawOpenSecurityProgramStaysListed(listing: ListingFacts): bool =
  listing.securityOpen implies listedThisMonth(listing)
pure def lawOtherRewardsStayListed(listing: ListingFacts): bool =
  not(listing.pool.monthlyPool) implies listedThisMonth(listing)
pure val listingValues = Set(
  { securityOpen: false, pool: P::fundedPool },
  { securityOpen: false, pool: { ...P::fundedPool, freeAtStart: List(15) } },
  { securityOpen: false, pool: { ...P::fundedPool, freeNow: List(15), withdrawnSince: true } },
  { securityOpen: true, pool: { ...P::fundedPool, freeAtStart: List(15) } },
  { securityOpen: false, pool: { ...P::fundedPool, amount: List(0) } },
  { securityOpen: true, pool: { ...P::fundedPool, amount: List(0) } },
  { securityOpen: false, pool: { ...P::fundedPool, read: P::PoolFailed, freeAtStart: List(15) } },
  { securityOpen: false, pool: { ...P::fundedPool, read: P::PoolStale, freeAtStart: List(15) } },
  { securityOpen: false, pool: { ...P::fundedPool, read: P::PoolLoading, amount: List(0) } },
  { securityOpen: false, pool: { ...P::fundedPool, pledgeSupport: true, pledged: List(10), freeNow: List(0), monthStartRead: false, freeAtStart: List(0) } },
  { securityOpen: false, pool: { ...P::fundedPool, monthlyPool: false, amount: List(0) } })
pure val promiseValues = P::promiseValues
```

### A project left out of the lists still opens by direct link and says why

A project paused at its intake cap ([intake cap](../backend/intakeCap.md),
`paused`) or out of rotation under the [backlog rule](../backend/backlogRule.md)
(`backlogHeld`) is left out of Home and /sponsors as well, by conjunction with the
monthly listing: the browser holds a project only from a stored count it
read, so while its merge activity read is pending or failed it passes no
counts and nothing is held. The project page keeps opening by direct link and
its skills keep serving. While held, the page shows the intake cap's notice
(`IC::pausedNotice`, the merge activity line's own read) or the backlog
rule's notice (`BR::overLimitNotice`, `BR::dormantNotice`). When agent
discovery does not list the project, its install panel says why, first that
it has paused new contributors (`pausedInstallText`), else that it is not
listed this month (the status badge `notListedInstallText`), else its
clearance badges (development `src/App.tsx` `ProjectInstallPanel` at
`8660a6121`). The project page itself shows no not-listed notice.

```quint
import intakeCap as IC from "../backend/intakeCap"
import backlogRule as BR from "../backend/backlogRule"
type InstallNotice = PausedInstall | NotListedInstall | NoListingNotice
pure val pausedInstallText = "This project has paused new contributors. The prompt below picks only listed projects."
pure val notListedInstallText = "Not listed this month"
pure def intakeHeld(cap: int, active: bool, counts: List[IC::StoredCount], now: int): bool =
  IC::paused({ ...IC::initial, cap: cap, active: active, counts: counts, now: now })
pure def backlogHeld(active: bool, exempt: bool, catchingUp: bool, until: int, reads: List[BR::BacklogRead], now: int): bool =
  BR::outOfRotation({ ...BR::initial, active: active, exempt: exempt, reads: reads, now: now, catchingUp: catchingUp, catchUpUntil: until })
pure def installNotice(discoveryRefuses: bool, held: bool, listedNow: bool): InstallNotice =
  if (not(discoveryRefuses)) NoListingNotice else if (held) PausedInstall
  else if (not(listedNow)) NotListedInstall else NoListingNotice
pure def lawHeldNeedsACurrentCount(cap: int, active: bool, counts: List[IC::StoredCount], now: int): bool =
  intakeHeld(cap, active, counts, now) implies counts.some(c => c.read and now - c.observedAt <= IC::countMaxAgeHours)
pure def lawUnreadCountsHoldNothing(cap: int, active: bool, now: int): bool = not(intakeHeld(cap, active, List(), now))
pure def lawBacklogHeldNeedsACurrentRead(active: bool, exempt: bool, catchingUp: bool, until: int, reads: List[BR::BacklogRead], now: int): bool =
  backlogHeld(active, exempt, catchingUp, until, reads, now) implies BR::hasRecentRead(reads, now)
pure def lawBacklogHeldStartsInDecember(active: bool, exempt: bool, catchingUp: bool, until: int, reads: List[BR::BacklogRead], now: int): bool =
  backlogHeld(active, exempt, catchingUp, until, reads, now) implies now >= BR::startsAtHours
pure def lawPausedSentenceFirst(listedNow: bool): bool = installNotice(true, true, listedNow) == PausedInstall
pure def lawListedProjectNeedsNoNotice(held: bool, listedNow: bool): bool =
  installNotice(false, held, listedNow) == NoListingNotice
pure val countsValues = Set(List(), List(IC::unread), List({ read: true, count: 3, observedAt: 1 }),
  List(IC::unread, { read: true, count: 1, observedAt: 1 }))
pure val readsValues = Set(List(BR::unreadRead, BR::unreadRead),
  List({ read: true, waiting: 50, lastMergedAt: 498800, observedAt: 498911 }, BR::unreadRead),
  List({ read: true, waiting: 1, lastMergedAt: 0, observedAt: 498911 }, BR::unreadRead))
pure val nowValues = Set(2, 498912, 498913)
pure val untilValues = Set(0, 498913, 499248)
```

## Story: Pick a project from the Featured and Community sections

### Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page

In its Funded view, the one it opens on, Home lists a placed, open project
that is listed this month, whose card does not advertise a security bounty and that is not held at its intake cap or
out of rotation under the [backlog rule](../backend/backlogRule.md)
(development `src/App.tsx` `HomePage` and `src/lib/home-projects.ts`
`homeProjects` at `8660a6121`). While the pool funding read loads, the
section shows no project and no "No projects yet."; once the read settles,
the monthly listing decides: a current read leaves out a monthly pool its
vaults do not fund this month, and a stale or failed read lists it on its
amount (`listedThisMonth`). A project
whose card would advertise a security bounty (`V::cardNamesBounty`) is listed
in the Security bounties section instead. The page shows a Featured section
as a grid of cards, then a Community section as rows, ten to a page with
previous and next controls ([pagination](../ui/pagination.md)), each holding
the entries of its tier (`tier`) and hidden when it has none; with no entry
at all, once the read settled, it says "No funded projects this month." while
the All projects view below has an entry, and "No projects yet." otherwise
(`emptyProjectsText`). A description
longer than 500 characters shows its first 500 characters, counted by code
point, with trailing space trimmed and "..." after it. Whether the project
is active and whether its security program is open are read once, from its
card policy (`active`, and `bountyOpen`, development
`securityBounty?.status === "open"`); the entry adds its registry tier
([projects](../backend/projects.md), `Tier`; development `listingTier`),
which also says whether it is placed (a Retired project is not), and its
pool, whose `read` is the shared funding read.

```quint
import projects as BP from "../backend/projects"
type HomeEntry = { policy: V::CardPolicy, tier: BP::Tier, pool: P::PoolFacts }
pure val noProjectsText = "No projects yet."
pure val communityPageSize = 10
pure val homeDescriptionLimit = 500
pure def placed(entry: HomeEntry): bool = entry.tier != BP::Retired
pure def entryListing(entry: HomeEntry): ListingFacts = { securityOpen: entry.policy.bountyOpen, pool: entry.pool }
pure def homeCandidate(entry: HomeEntry, held: bool): bool = entry.pool.read != P::PoolLoading and not(held) and placed(entry)
  and V::listedForDiscovery(entry.policy) and not(V::cardNamesBounty(entry.policy))
pure def onHome(entry: HomeEntry, held: bool): bool = homeCandidate(entry, held) and listedThisMonth(entryListing(entry))
pure def inHomeSection(entry: HomeEntry, held: bool, tier: BP::Tier): bool = onHome(entry, held) and entry.tier == tier
pure def showsNoProjects(fundingRead: P::PoolRead, shownCount: int): bool = fundingRead != P::PoolLoading and shownCount == 0
pure def lawLoadingShowsNothing(entry: HomeEntry, held: bool, shownCount: int): bool =
  entry.pool.read == P::PoolLoading implies (not(onHome(entry, held)) and not(showsNoProjects(entry.pool.read, shownCount)))
pure def lawUnfundedPoolLeavesHome(entry: HomeEntry, held: bool): bool =
  (entry.pool.monthlyPool and not(entry.policy.bountyOpen) and entry.pool.read == P::PoolCurrent
    and P::poolDisplay(entry.pool) != P::PoolFunded) implies not(onHome(entry, held))
pure def lawEachCardIsInOneSection(entry: HomeEntry, held: bool): bool =
  onHome(entry, held) implies (inHomeSection(entry, held, BP::Featured) iff not(inHomeSection(entry, held, BP::Community)))
pure def lawBountyCardsLeaveTheGrid(entry: HomeEntry, held: bool): bool =
  V::cardNamesBounty(entry.policy) implies not(onHome(entry, held))
pure def lawUnplacedProjectsLeaveTheGrid(entry: HomeEntry, held: bool): bool = not(placed(entry)) implies not(onHome(entry, held))
pure def lawHeldProjectLeavesHome(entry: HomeEntry): bool = not(onHome(entry, true))
pure def lawUnlistedProjectLeavesHome(entry: HomeEntry, held: bool): bool =
  not(listedThisMonth(entryListing(entry))) implies not(onHome(entry, held))
pure val entryValues = Set(
  { policy: { reward: V::MonthlyPoolReward, monthlyCapPositive: true, bounty: V::NoBounty, bountyOpen: false, active: true },
    tier: BP::Featured, pool: P::fundedPool },
  { policy: { reward: V::MonthlyPoolReward, monthlyCapPositive: true, bounty: V::NoBounty, bountyOpen: false, active: true },
    tier: BP::Community, pool: { ...P::fundedPool, freeAtStart: List(15) } },
  { policy: { reward: V::MonthlyPoolReward, monthlyCapPositive: true, bounty: V::NoBounty, bountyOpen: false, active: true },
    tier: BP::Community, pool: { ...P::fundedPool, read: P::PoolLoading } },
  { policy: { reward: V::MonthlyPoolReward, monthlyCapPositive: false, bounty: V::NoBounty, bountyOpen: false, active: true },
    tier: BP::Featured, pool: { ...P::fundedPool, amount: List(0) } },
  { policy: { reward: V::MonthlyPoolReward, monthlyCapPositive: false, bounty: V::SeparateBounty, bountyOpen: true, active: true },
    tier: BP::Community, pool: P::fundedPool },
  { policy: { reward: V::ExternalPrizeShare, monthlyCapPositive: false, bounty: V::NoBounty, bountyOpen: false, active: true },
    tier: BP::Retired, pool: { ...P::fundedPool, monthlyPool: false } })
pure val fundingReadValues = Set(P::PoolLoading, P::PoolCurrent, P::PoolFailed)
pure val shownCountValues = Set(0, 1)
```

### Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount

Home's Projects section offers a segmented control labelled "Choose which
projects to list" with two views, "Funded" and "All projects", exactly one
of them chosen. It sits at the right edge of the Community heading row.
The enlarged heading and control share the same height. With no Community
rows the control stays available on its own (`projectsViewHeading`).
The `projects` query parameter alone sets the view. The value "all" selects
All projects. Any other value or no parameter selects Funded, the default.
Choosing a different view pushes one history
entry that sets `projects=all` or removes the parameter, keeping every other
query parameter and the fragment, so the view can be shared and back,
forward and reload restore it; choosing the view already shown does
nothing. The Funded view lists exactly the projects Home lists
(`onHome`). The All projects view also lists each project left out only
because the monthly listing leaves it out this month (`listedThisMonth`):
loading, a paused or retired project, a held one and a bounty card stay out
of both views. A project the monthly listing leaves out is unfunded
(`homeCardLabel`): its card and row show "No pool this month" with an
"Unfunded" tag in place of any monthly amount, tag, warning or maintainer
share, and keep the "+<committed> reviews" line of a committed review budget
([views](./views.md), `V::reviewBudgetShown`). A visitor can fund a project
only through its vault, in the funding section (`#funding`) of the project's
page, which shows nothing for a project with no vault. So an unfunded project
with a vault also says "Fund this project" and opens its page at that
section, and one with no vault yet says nothing more and opens its page
(`unfundedLines`, `unfundedTarget`). It sorts as points only,
after every pool with an amount (`shownAmount`). Each view keeps the
sections, the order, the loading state and the ten-row Community pages; a
change of view starts Community at its first page. With no entry in the
Funded view once the read settled, Home says "No funded projects this
month." while the All projects view has an entry, and "No projects yet."
otherwise.

```quint
type ProjectsView = FundedProjects | AllProjects
type HomeCardLabel = PoolCard | UnfundedCard
pure val allProjectsQuery = "all"
pure val unfundedAmountText = "No pool this month"
pure val unfundedTagText = "Unfunded"
pure val fundProjectText = "Fund this project"
pure val noFundedProjectsText = "No funded projects this month."
type UnfundedLine = ReviewBudgetLine | FundProjectLine
type UnfundedTarget = ProjectFundingSection | ProjectPage
pure def projectsViewHeading(communityCount: int): str = if (communityCount > 0) "Community" else ""
pure def projectsViewOf(projectsQuery: str): ProjectsView = if (projectsQuery == allProjectsQuery) AllProjects else FundedProjects
pure def projectsViewQuery(view: ProjectsView): str = if (view == AllProjects) allProjectsQuery else ""
pure def projectsViewChanges(shown: ProjectsView, chosen: ProjectsView): bool = shown != chosen
pure def inProjectsView(view: ProjectsView, entry: HomeEntry, held: bool): bool =
  homeCandidate(entry, held) and (view == AllProjects or listedThisMonth(entryListing(entry)))
pure def homeCardLabel(entry: HomeEntry): HomeCardLabel = if (listedThisMonth(entryListing(entry))) PoolCard else UnfundedCard
pure def shownAmount(label: HomeCardLabel, promise: P::PromiseFacts): M::Amount =
  if (label == PoolCard) P::listedAmount(promise) else M::zero
pure def emptyProjectsText(view: ProjectsView, allProjectsCount: int): str =
  if (view == FundedProjects and allProjectsCount > 0) noFundedProjectsText else noProjectsText
pure def unfundedLines(reviewCommitted: bool, hasVault: bool): List[UnfundedLine] =
  val review = if (V::reviewBudgetShown(reviewCommitted)) List(ReviewBudgetLine) else List()
  if (hasVault) review.append(FundProjectLine) else review
pure def unfundedTarget(hasVault: bool): UnfundedTarget = if (hasVault) ProjectFundingSection else ProjectPage
pure def lawFundedViewIsTheHomeListing(entry: HomeEntry, held: bool): bool =
  inProjectsView(FundedProjects, entry, held) iff onHome(entry, held)
pure def lawAllProjectsKeepsEveryFundedProject(entry: HomeEntry, held: bool): bool =
  onHome(entry, held) implies inProjectsView(AllProjects, entry, held)
pure def lawAllProjectsAddsOnlyUnfundedProjects(entry: HomeEntry, held: bool): bool =
  (inProjectsView(AllProjects, entry, held) and not(onHome(entry, held))) implies homeCardLabel(entry) == UnfundedCard
pure def lawEveryViewLeavesOutWhatHomeExcludesForMoreThanFunding(view: ProjectsView, entry: HomeEntry, held: bool): bool =
  not(homeCandidate(entry, held)) implies not(inProjectsView(view, entry, held))
pure def lawFundedCardsAreNeverLabelledUnfunded(entry: HomeEntry, held: bool): bool =
  inProjectsView(FundedProjects, entry, held) implies homeCardLabel(entry) == PoolCard
pure def lawUnfundedCardShowsNoAmount(promise: P::PromiseFacts): bool = shownAmount(UnfundedCard, promise) == M::zero
pure def lawUnfundedCardSortsAsPoints(promise: P::PromiseFacts, stablecoin: bool): bool =
  homeGroup(V::MonthlyPoolReward, shownAmount(UnfundedCard, promise), stablecoin) == PointsOnlyGroup
pure def lawUnknownProjectsQueryIsFunded(projectsQuery: str): bool =
  projectsQuery != allProjectsQuery implies projectsViewOf(projectsQuery) == FundedProjects
pure def lawProjectsViewRoundTrips(view: ProjectsView): bool = projectsViewOf(projectsViewQuery(view)) == view
pure def lawEmptyAllProjectsSaysNoProjects(allProjectsCount: int): bool =
  emptyProjectsText(AllProjects, allProjectsCount) == noProjectsText
pure def lawUnfundedCardKeepsACommittedReviewBudget(reviewCommitted: bool, hasVault: bool): bool =
  unfundedLines(reviewCommitted, hasVault).includes(ReviewBudgetLine) iff V::reviewBudgetShown(reviewCommitted)
pure def lawFundCallOnlyWhereAVaultTakesDeposits(reviewCommitted: bool, hasVault: bool): bool =
  unfundedLines(reviewCommitted, hasVault).includes(FundProjectLine) iff hasVault
pure def lawFundCallOpensTheFundingSection(reviewCommitted: bool, hasVault: bool): bool =
  unfundedLines(reviewCommitted, hasVault).includes(FundProjectLine) iff unfundedTarget(hasVault) == ProjectFundingSection
pure val projectsQueryValues = Set("", "all", "funded", "All")
pure val allProjectsCountValues = Set(0, 1, 3)
```

### Each home section orders stablecoin pools by shown monthly amount, then token pools, external prizes and points only, and breaks ties by Featured then registry order

Each section orders its projects by the amount the listing shows this month
([projections](./projections.md), `listedAmount`): a monthly pool's
configured amount, whatever its tag. An unfunded card in the All projects
view shows no amount (`shownAmount`), so it sorts as points only. A
stablecoin pool, or a pool with no recorded asset, sorts by its monthly
amount, largest first. Equal entries
keep Featured first, then registry order (`index`) (development
`src/lib/home-projects.ts` `homeProjectOrder` over `listingPoolReward` at
`8660a6121`).

```quint
type HomeGroup = StablecoinPool | TokenPool | ExternalPrizeGroup | PointsOnlyGroup
type HomeCard = { group: HomeGroup, amount: M::Amount, featured: bool, index: int }
pure def homeGroup(reward: V::RewardKind, shownAmount: M::Amount, stablecoin: bool): HomeGroup =
  if (reward == V::ExternalPrizeShare) ExternalPrizeGroup
  else if (not(M::positiveAmount(shownAmount))) PointsOnlyGroup
  else if (stablecoin) StablecoinPool else TokenPool
pure def groupRank(group: HomeGroup): int =
  if (group == StablecoinPool) 0 else if (group == TokenPool) 1 else if (group == ExternalPrizeGroup) 2 else 3
pure def homeBefore(left: HomeCard, right: HomeCard): bool =
  if (groupRank(left.group) != groupRank(right.group)) groupRank(left.group) < groupRank(right.group)
  else if (left.group == StablecoinPool and M::compareAmounts(left.amount, right.amount) != 0)
    M::compareAmounts(left.amount, right.amount) > 0
  else if (left.featured != right.featured) left.featured
  else left.index < right.index
pure def lawHomeOrderIsIrreflexive(left: HomeCard): bool = not(homeBefore(left, left))
pure def lawHomeOrderIsAsymmetric(left: HomeCard, right: HomeCard): bool =
  homeBefore(left, right) implies not(homeBefore(right, left))
pure def lawHomeOrderSeparatesEntries(left: HomeCard, right: HomeCard): bool =
  left.index != right.index implies (homeBefore(left, right) or homeBefore(right, left))
pure def lawUnfundedPoolSortsAsPoints(reward: V::RewardKind, stablecoin: bool): bool =
  reward == V::MonthlyPoolReward implies homeGroup(reward, M::zero, stablecoin) == PointsOnlyGroup
pure def lawListedPoolSortsByItsConfiguredAmount(promise: P::PromiseFacts, stablecoin: bool): bool =
  (promise.pool.monthlyPool and M::positiveAmount(promise.pool.amount))
    implies homeGroup(V::MonthlyPoolReward, P::listedAmount(promise), stablecoin) != PointsOnlyGroup
pure val leftValues = Set({ group: StablecoinPool, amount: List(5), featured: false, index: 0 },
  { group: StablecoinPool, amount: List(9), featured: false, index: 1 },
  { group: StablecoinPool, amount: List(5), featured: true, index: 2 },
  { group: TokenPool, amount: List(9), featured: true, index: 3 },
  { group: PointsOnlyGroup, amount: List(0), featured: false, index: 1 })
pure val rightValues = leftValues
pure val shownAmountValues = Set(List(0), List(5))
```
