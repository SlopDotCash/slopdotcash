# Public and private projections

PRD sections 2, 3, 6, 7, 8 and 9. Public pages derive from the registry and
validated journals. They retain source-count integrity and explicit freshness.
These pure projections form contracts for eventual view components. Loading,
empty, stale, invalid and error states stay distinct. A stale or loading read
never shows a vault-backed pool amount or a zero, and a stale list keeps its
retained rows beside the stale notice.

## Story: Show only the records a viewer may read

### Project visibility, collection and installation have separate predicates

Paused, flagged and quarantined projects remain listed but leave collection.
Retired and legacy projects resolve history but leave discovery and collection. Installation additionally requires skill fields
and security clearance.

```quint
type ProjectView = { registered: bool, retired: bool, legacy: bool, paused: bool, flagged: bool, quarantined: bool, cleared: bool, skillFields: bool }
pure def listed(p: ProjectView): bool = p.registered and not(p.retired) and not(p.legacy)
pure def collected(p: ProjectView): bool = listed(p) and not(p.paused) and not(p.flagged) and not(p.quarantined)
pure def installable(p: ProjectView): bool = collected(p) and p.cleared and p.skillFields
pure def lawPausedRemainsListed(p: ProjectView): bool =
  p.registered and p.paused and not(p.retired) and not(p.legacy) implies listed(p) and not(collected(p))
pure def lawInstallationRequiresClearance(p: ProjectView): bool = installable(p) implies p.cleared and p.skillFields
pure val pValues = Set(
  { registered: true, retired: false, legacy: false, paused: false, flagged: false, quarantined: false, cleared: true, skillFields: true },
  { registered: true, retired: false, legacy: false, paused: true, flagged: false, quarantined: false, cleared: true, skillFields: true },
  { registered: true, retired: true, legacy: false, paused: true, flagged: false, quarantined: false, cleared: true, skillFields: true }
)
```

### Ordinary public payment rows require finalized evidence and a public account

Private-case amounts, counts and revealing totals never enter ordinary pages.
Missing contribution month stays unavailable rather than using indexing time.
Net amounts preserve the exact full-width asset base units from settlement;
public rendering must never coerce them to a JavaScript number.

```quint
import money as M from "../settlement/money"
type PaymentView = { privateCase: bool, closedAccount: bool, finalized: bool, exact: bool, contributionMonth: int, net: M::Amount }
pure def publicPayment(payment: PaymentView): bool = not(payment.privateCase) and not(payment.closedAccount) and payment.finalized and payment.exact and M::validAmount(payment.net)
pure def knownContributionMonth(payment: PaymentView): bool = payment.contributionMonth > 0
pure def lawPrivatePaymentNeverPublic(payment: PaymentView): bool = payment.privateCase implies not(publicPayment(payment))
pure def lawPublicPaymentHasFinality(payment: PaymentView): bool = publicPayment(payment) implies payment.finalized and payment.exact and not(payment.closedAccount)
pure val paymentValues = Set(
  { privateCase: true, closedAccount: false, finalized: true, exact: true, contributionMonth: 202611, net: List(98) },
  { privateCase: false, closedAccount: false, finalized: true, exact: true, contributionMonth: 0, net: List(98) },
  { privateCase: false, closedAccount: true, finalized: false, exact: false, contributionMonth: 0, net: List(0) }
)
```

### Removed public evidence pages and downloads stay unavailable

The boundary maps these routes to HTTP 404. Ordinary APIs, active public record
pages (`/record` and `/receipts`, owned by [public record pages](./recordPages.md))
and retained records keep their separate contracts. Private trace bodies have no
readable route ([the trace server](../contributor/traceServer.md) owns that
contract).

```quint
pure def removedRoute(path: str): bool = Set("/models", "/data/cycles/eliza/2026-09/proposal.json", "/downloads/contribute-to-eliza.skill").contains(path)
```

### Interface capability requirements survive responsive and accessibility modes

The shell must preserve visible consent, amounts, restrictions and evidence,
field-linked errors, announcements and recovery actions at mobile widths and
200% zoom. Keyboard and screen-reader access, WCAG AA, stable headings and
reduced-motion behavior require real browser acceptance, which also checks
that links resolve and that console and first-party network behavior stays
free of errors. A formal predicate
records those obligations without claiming a rendered page meets them; the
browser tests are the evidence.

```quint
type InterfaceEvidence = { keyboard: bool, screenReader: bool, mobile: bool, zoom200: bool, contrastAA: bool, reducedMotion: bool,
  stableHeadings: bool, visibleConsent: bool, exactAmounts: bool, restrictions: bool, visibleEvidence: bool, fieldLinkedErrors: bool,
  announcements: bool, recovery: bool, links: bool, console: bool, network: bool }
pure def acceptedInterface(e: InterfaceEvidence): bool = e.keyboard and e.screenReader and e.mobile and e.zoom200 and
  e.contrastAA and e.reducedMotion and e.stableHeadings and e.visibleConsent and e.exactAmounts and e.restrictions and
  e.visibleEvidence and e.fieldLinkedErrors and e.announcements and e.recovery and e.links and e.console and e.network
```

### An exemption is never displayed as a passed scan

The repository's admission basis comes from
[enforcement](../security/enforcement.md) (`basis`): a clean verified scan,
the frozen migration-0075 existing-project exemption, an owner-approved
exemption, or not cleared. Each has its own label; an exemption keeps its
label whatever the repository's later content, and a repository that is not
cleared says so.

```quint
import enforcement as E from "../security/enforcement"
pure def lawExemptionNeverShownAsPassedScan(b: E::Basis): bool =
  (b == E::FrozenExemption or b == E::OwnerApprovedExemption) implies E::basisLabel(b) != E::basisLabel(E::Scanned)
pure def lawUnclearedNeverShownAsCleared(b: E::Basis): bool = b == E::NotCleared implies E::basisLabel(b) == "Not cleared"
```

## Story: Distinguish an award decision from its funding and payment

### Award, funding and settlement status are independent facts

The account and case services supply these facts from their owning records.
Only an approved award shows a payment state: a projected, under-review or
excluded award shows its decision, whatever the funding or wallet. An
approved award can remain underfunded or await a wallet. A scheduled or
submitted payment keeps its financial obligation until exact finality is
reconciled. A missing funding observation remains unavailable. A submitted
or finalized payment beside an award that is not approved contradicts the
award journal and is shown as invalid, never as paid. The separate
contributor token allocation owns its Unclaimed state.

```quint
type AwardDecision = Projected | UnderReview | ApprovedAward | ExcludedAward
type FundingObservation = FundingUnavailable | Underfunded | Funded
type PaymentDisplay = PaymentUnavailable | PaymentUnderfunded | AwaitingWallet | ReadyToPay | ScheduledPayment | HeldPayment | SubmittedPayment | PaidPayment
type AwardDisplay = DecisionState({ decision: AwardDecision }) | PaymentState({ payment: PaymentDisplay }) | InvalidAward
type AwardFacts = { decision: AwardDecision, funding: FundingObservation, wallet: bool,
  scheduled: bool, held: bool, submitted: bool, exactFinality: bool }
pure def paymentDisplay(facts: AwardFacts): AwardDisplay =
  if (facts.decision != ApprovedAward)
    (if (facts.exactFinality or facts.submitted) InvalidAward else DecisionState({ decision: facts.decision }))
  else PaymentState({ payment: settlementDisplay(facts) })
pure def showsPayment(display: AwardDisplay): bool = match display { | PaymentState(p) => true | _ => false }
pure def showsPaymentState(display: AwardDisplay, shown: PaymentDisplay): bool =
  match display { | PaymentState(p) => p.payment == shown | _ => false }
pure def invalidAward(display: AwardDisplay): bool = match display { | InvalidAward => true | _ => false }
pure def settlementDisplay(facts: AwardFacts): PaymentDisplay =
  if (facts.exactFinality) PaidPayment
  else if (facts.submitted) SubmittedPayment
  else if (facts.held) HeldPayment
  else if (facts.funding == FundingUnavailable) PaymentUnavailable
  else if (facts.funding == Underfunded) PaymentUnderfunded
  else if (not(facts.wallet)) AwaitingWallet
  else if (facts.scheduled) ScheduledPayment
  else ReadyToPay
pure def lawPaidNeedsFinality(facts: AwardFacts): bool =
  showsPaymentState(paymentDisplay(facts), PaidPayment) implies facts.exactFinality and facts.decision == ApprovedAward
pure def lawOnlyApprovedAwardsShowPaymentStates(facts: AwardFacts): bool =
  showsPayment(paymentDisplay(facts)) iff facts.decision == ApprovedAward
pure def lawUnapprovedMoneyIsInvalid(facts: AwardFacts): bool =
  (facts.decision != ApprovedAward and facts.exactFinality) implies invalidAward(paymentDisplay(facts))
pure def lawApprovalIsNotPayment(facts: AwardFacts): bool =
  facts.decision == ApprovedAward and not(facts.exactFinality) implies not(showsPaymentState(paymentDisplay(facts), PaidPayment))
pure def lawMissingFundingIsUnavailable(facts: AwardFacts): bool =
  facts.decision == ApprovedAward and facts.funding == FundingUnavailable and not(facts.exactFinality) and not(facts.submitted)
    and not(facts.held) implies showsPaymentState(paymentDisplay(facts), PaymentUnavailable)
pure val factsValues = Set(
  { decision: Projected, funding: Funded, wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false },
  { decision: ExcludedAward, funding: Funded, wallet: true, scheduled: false, held: false, submitted: true, exactFinality: true },
  { decision: ApprovedAward, funding: FundingUnavailable, wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false },
  { decision: ApprovedAward, funding: Underfunded, wallet: false, scheduled: false, held: false, submitted: false, exactFinality: false },
  { decision: ApprovedAward, funding: Funded, wallet: false, scheduled: false, held: false, submitted: false, exactFinality: false },
  { decision: ApprovedAward, funding: Funded, wallet: true, scheduled: true, held: false, submitted: false, exactFinality: false },
  { decision: ApprovedAward, funding: Funded, wallet: true, scheduled: false, held: false, submitted: true, exactFinality: true },
  { decision: UnderReview, funding: FundingUnavailable, wallet: false, scheduled: false, held: false, submitted: false, exactFinality: false }
)
```

### Payment states keep award, funding and settlement apart

Only finalized exact settlement is shown as paid. Held, submitted and
scheduled payments keep their obligation and say so. Each state is a
[status presentation](../ui/status.md): a tone, an icon and a word.
An ordinary automatic vault can reserve an award before its delivery row
exists. When delivery still says it needs a wallet but this account has
already confirmed one on the award's chain, show “Wallet authorized”
once if the member has allowed public reuse of that signature. Otherwise
show “Consent needed” and offer the network choice in Automatic payouts.
Omit the link to add a wallet. These statuses imply nothing about whether
the payment is queued, submitted or complete.
PRD section 6 names these states; development shows them through
`PAYMENT_STATUS` and `AWARD_STATUS` in `src/PayoutRows.tsx` (commit 7acb6d13c).

```quint
import designSystem as D from "../designSystem"
import status as U from "../ui/status"
pure def paymentPresentation(settlement: PaymentDisplay): U::Presentation =
  if (settlement == PaymentUnavailable) U::shown(D::Neutral, U::Slash, "Unavailable")
  else if (settlement == PaymentUnderfunded) U::shown(D::Caution, U::Wallet, "Underfunded")
  else if (settlement == AwaitingWallet) U::shown(D::Notice, U::Wallet, "Needs wallet")
  else if (settlement == ReadyToPay) U::shown(D::Neutral, U::Clock, "Queued")
  else if (settlement == ScheduledPayment) U::shown(D::Notice, U::Clock, "Scheduled")
  else if (settlement == HeldPayment) U::shown(D::Caution, U::Pause, "Held")
  else if (settlement == SubmittedPayment) U::shown(D::Notice, U::Send, "Submitted")
  else U::shown(D::Positive, U::Check, "Paid")
pure def automaticWalletPresentation(publicReuse: bool): U::Presentation =
  if (publicReuse) U::shown(D::Neutral, U::Clock, "Wallet authorized")
  else U::shown(D::Caution, U::Wallet, "Consent needed")
pure def lawWalletStatusRequiresPublicReuse(publicReuse: bool): bool =
  (automaticWalletPresentation(publicReuse).label == "Wallet authorized") iff publicReuse
pure def awardPresentation(decision: AwardDecision): U::Presentation =
  if (decision == Projected) U::shown(D::Neutral, U::Dot, "Projected")
  else if (decision == UnderReview) U::shown(D::Notice, U::Eye, "Under review")
  else if (decision == ApprovedAward) U::shown(D::Positive, U::Check, "Approved")
  else U::shown(D::Neutral, U::Ban, "Excluded")
pure def fundingPresentation(funding: FundingObservation): U::Presentation =
  if (funding == FundingUnavailable) U::shown(D::Neutral, U::Slash, "Unavailable")
  else if (funding == Underfunded) U::shown(D::Caution, U::Wallet, "Underfunded")
  else U::shown(D::Positive, U::Check, "Funded")
pure def lawOnlyPaidLooksSettled(settlement: PaymentDisplay): bool =
  paymentPresentation(settlement).tone == D::Positive iff settlement == PaidPayment
pure def lawPaymentStatesAreDistinguishable(a: PaymentDisplay, b: PaymentDisplay): bool =
  a != b implies U::distinguishable(paymentPresentation(a), paymentPresentation(b))
pure def lawAwardStatesAreDistinguishable(a: AwardDecision, b: AwardDecision): bool =
  a != b implies U::distinguishable(awardPresentation(a), awardPresentation(b))
pure def lawFundingStatesAreDistinguishable(a: FundingObservation, b: FundingObservation): bool =
  a != b implies U::distinguishable(fundingPresentation(a), fundingPresentation(b))
```

### A contributor's projected amount leaves out the month's published maintainer share

A published [maintainer share](../settlement/maintainerShare.md) leaves the
monthly amount before the Points split, so the funding-backed projection,
the cap simulation and their cents views each allocate the amount less the
month's share: the amount times its basis points, divided by 10,000 and
rounded down (development `src/lib/project-view.ts:736–760` at
`8660a6121`). The month's share is its history entry, else the setting
([registry](../backend/projects.md), `monthShareOf`). A month in which nobody decides an
outside pull request pays no share, so the projection is then lower than the
proposal, never higher.

```quint
import maintainerShare as MS from "../settlement/maintainerShare"
pure def contributorPool(amount: M::Amount, basisPoints: int): M::Amount =
  if (basisPoints <= 0) amount
  else M::subtractAmounts(amount,
    M::divideAmounts(M::multiplyAmounts(amount, M::smallAmount(basisPoints)), M::smallAmount(MS::basisPointsDivisor)).quotient)
pure def lawProjectionNeverAboveTheAmount(amount: M::Amount, basisPoints: int): bool =
  (M::validAmount(amount) and basisPoints <= MS::maxShareBasisPoints)
    implies M::compareAmounts(contributorPool(amount, basisPoints), amount) <= 0
pure def lawNoShareKeepsTheAmount(amount: M::Amount): bool = contributorPool(amount, 0) == amount
pure val basisPointsValues = Set(0, 2000, 3000)
```

## Story: Read Points standings with equal ranks for equal totals

### Monthly and lifetime standings sum the same accepted-work history

The journal supplies already validated public accepted-work rows. Participation,
private-case money, token use and Slopbot activity are excluded before this
projection. A zero period selects lifetime history. A positive period selects
that exact UTC contribution period, without changing its occurrence date.

```quint
type StandingEntry = { actor: int, period: int, points: int }
pure def lifetimePoints(entries: List[StandingEntry], actor: int): int =
  entries.foldl(0, (total, entry) => total +
    (if (entry.actor == actor) entry.points else 0))
pure def pointsFor(entries: List[StandingEntry], actor: int, period: int): int =
  if (period == 0) lifetimePoints(entries, actor)
  else entries.foldl(0, (total, entry) => total +
    (if (entry.actor == actor and entry.period == period) entry.points else 0))
pure def higherCount(totals: List[int], points: int): int =
  totals.foldl(0, (count, total) => count + (if (total > points) 1 else 0))
pure def rankAt(totals: List[int], points: int): int = 1 + higherCount(totals, points)
pure def lawEqualPointsHaveEqualRank(totals: List[int], left: int, right: int): bool =
  left == right implies rankAt(totals, left) == rankAt(totals, right)
pure val totalsValues = Set(List(), List(10, 30, 30))
pure val leftValues = Set(10, 30)
pure val rightValues = Set(10, 30)
```

### An external prize's standing freezes at its deadline and gives its founder nothing

An external prize that records its deadline and its founder's pledge
([registry](../backend/projects.md)) has one standing for its event, not one
per month: its contributors are ranked on the accepted work (merged, or for
an issue closed) from the event start up to, and not at or after, the
deadline, whatever UTC months the event spans. Work in a repository added
during the event counts from its published eligibility date. The snapshot must
cover each repository eligible during the portion of the event it shows. The
cycle page of every month the event overlaps, and the project's current view, show that same standing
and its one pool, so the pool is shared once; a month outside the event has
no prize standing. Work accepted at or after the deadline, and a penalty
recorded then, change nobody's prize standing. The journal still records
their Points as for any project, and they count against the contributor's
monthly caps, so the caps and the Points an opportunity could still earn are
those of the whole month.

From the deadline on, the cycle pages of the event show its stored standing
([rolling ledger](../points/window.md)), labelled "Final standing", once
Slop has one: its contributors' Points and their parts of the pledged pool,
which no later collection changes. A read of it that fails shows as failed
and never as another standing. Until it is stored, and during the event, the
standing is shown only while the collected snapshot holds the event from its
start; without either, the event shows as not collected, never as a partial
standing.

The founder named by the pledge keeps the Points of their own work and earns
no share of the pool from it: their standing weight is zero and they are
shown as excluded as the project's owner. The contributor pool is the
pledged share of the prize: the pledge's basis points of the million parts
of the prize, from which Slop's fee is deducted as from any contributor
award, and the rest split by weight. A prize without a recorded deadline or
pledge keeps its earlier standing, the whole prize less the fee, per month.
Nothing here pays or funds the outside prize: the share stays provisional,
"External prize · not paid by Slop". A funded contributor pool of the event
([prize pots](../settlement/prizePots.md)) is paid by Slop, and the project
and cycle pages show it apart from that share.

```quint
type PrizeStandingShown = CollectedStanding | StoredStanding | StandingUnread | NotCollected
pure def prizeStandingShown(now: int, deadline: int, read: bool, stored: bool, collected: bool): PrizeStandingShown =
  if (now >= deadline and not(read)) StandingUnread
  else if (now >= deadline and stored) StoredStanding
  else if (collected) CollectedStanding
  else NotCollected
pure def lawAStoredStandingOutlivesTheCollection(now: int, deadline: int, collected: bool): bool =
  now >= deadline implies prizeStandingShown(now, deadline, true, true, collected) == StoredStanding
pure def lawNoStoredStandingIsShownDuringTheEvent(now: int, deadline: int, stored: bool, collected: bool): bool =
  now < deadline implies prizeStandingShown(now, deadline, true, stored, collected) != StoredStanding
type PrizeEntry = { contributor: str, acceptedAt: int, repositoryCountsFrom: int, points: int }
type PrizeLimits = { startsAt: int, deadline: int, founder: str }
pure val prizeParts = 1000000
pure def countsForPrize(limits: PrizeLimits, acceptedAt: int, repositoryCountsFrom: int): bool =
  limits.startsAt <= acceptedAt and repositoryCountsFrom <= acceptedAt and acceptedAt < limits.deadline
pure def earnsFromPrize(limits: PrizeLimits, contributor: str): bool = contributor != limits.founder
pure def prizeShownIn(limits: PrizeLimits, monthFrom: int, monthTo: int): bool = monthFrom < limits.deadline and limits.startsAt < monthTo
pure def prizePoints(prizeEntries: List[PrizeEntry], limits: PrizeLimits, contributor: str): int =
  if (earnsFromPrize(limits, contributor))
    prizeEntries.foldl(0, (total, e) => total + (if (e.contributor == contributor and countsForPrize(limits, e.acceptedAt, e.repositoryCountsFrom)) e.points else 0))
  else 0
pure def prizePointsShownIn(prizeEntries: List[PrizeEntry], limits: PrizeLimits, contributor: str, monthFrom: int, monthTo: int): int =
  if (prizeShownIn(limits, monthFrom, monthTo)) prizePoints(prizeEntries, limits, contributor) else 0
pure def pledgedPoolParts(pledge: int): int = pledge * prizeParts / 10000
pure def lawLateWorkLeavesThePrizeStanding(prizeEntries: List[PrizeEntry], limits: PrizeLimits, contributor: str, late: PrizeEntry): bool =
  late.acceptedAt >= limits.deadline implies prizePoints(prizeEntries.append(late), limits, contributor) == prizePoints(prizeEntries, limits, contributor)
pure def lawWorkDoesNotCountBeforeItsRepository(prizeEntries: List[PrizeEntry], limits: PrizeLimits, contributor: str, early: PrizeEntry): bool =
  early.acceptedAt < early.repositoryCountsFrom implies prizePoints(prizeEntries.append(early), limits, contributor) == prizePoints(prizeEntries, limits, contributor)
pure def lawFounderHasNoPrizeStanding(prizeEntries: List[PrizeEntry], limits: PrizeLimits): bool =
  prizePoints(prizeEntries, limits, limits.founder) == 0
pure def lawEveryMonthOfAnEventShowsOneStanding(prizeEntries: List[PrizeEntry], limits: PrizeLimits, contributor: str, monthFrom: int, monthTo: int, otherFrom: int, otherTo: int): bool =
  (prizeShownIn(limits, monthFrom, monthTo) and prizeShownIn(limits, otherFrom, otherTo)) implies
    prizePointsShownIn(prizeEntries, limits, contributor, monthFrom, monthTo) == prizePointsShownIn(prizeEntries, limits, contributor, otherFrom, otherTo)
pure def lawPledgedPoolNeverExceedsThePrize(pledge: int): bool =
  (pledge >= 0 and pledge <= 10000) implies (pledgedPoolParts(pledge) >= 0 and pledgedPoolParts(pledge) <= prizeParts)
pure val limitsValues = Set({ startsAt: 2, deadline: 10, founder: "founder" }, { startsAt: 0, deadline: 1, founder: "ada" })
pure val contributorValues = Set("ada", "founder")
pure val lateValues = Set({ contributor: "ada", acceptedAt: 10, repositoryCountsFrom: 3, points: 3 }, { contributor: "founder", acceptedAt: 12, repositoryCountsFrom: 0, points: 5 })
pure val earlyValues = Set({ contributor: "ada", acceptedAt: 4, repositoryCountsFrom: 6, points: 5 }, { contributor: "founder", acceptedAt: 0, repositoryCountsFrom: 1, points: 2 })
pure val prizeEntriesValues = Set(List(), List({ contributor: "ada", acceptedAt: 9, repositoryCountsFrom: 9, points: 2 }, { contributor: "founder", acceptedAt: 5, repositoryCountsFrom: 0, points: 4 }),
  List({ contributor: "ada", acceptedAt: 1, repositoryCountsFrom: 0, points: 7 }, { contributor: "ada", acceptedAt: 11, repositoryCountsFrom: 3, points: 7 }))
pure val monthFromValues = Set(0, 6, 12)
pure val monthToValues = Set(6, 12, 18)
pure val otherFromValues = Set(0, 6, 12)
pure val otherToValues = Set(6, 12, 18)
pure val pledgeValues = Set(0, 1, 5000, 10000)
```

## Story: Read public standings without the owners' own accounts

> As a visitor, I want the public rankings to leave out the accounts of
> Slop's owners, so a ranking never reads as the owners scoring their own
> program. Owner decision, 6 December 2026: the owners' high totals read as
> a conflict of interest, so they are not shown in any public ranking.

### A public ranking leaves out the owner accounts and ranks everyone else among themselves

The owner accounts are the GitHub logins `shawmakesmagic` and `lalalune`, and
GitHub account 18633264, which is `lalalune`. A public ranking leaves out
every standing whose actor has that account ID, or whose actor the read names
by one of those logins. The account ID never changes, so renaming `lalalune`
does not bring it back. GitHub has no account named `shawmakesmagic` on
11 December 2026, so only its login is known. Standings group by GitHub actor
ID, so every commit identity or wallet that [authorship](../points/authorship.md)
and wallet claims resolve to an owner leaves with it; a wallet is never ranked
on its own. GitHub logins are ASCII and case-insensitive, so the shell folds
each login to lower case when it makes a `LoginKey` and compares only keys;
Quint has no case operations, so that fold is the shell's boundary and a
journey test covers mixed-case logins. The remaining contributors keep their
Points and are ranked among themselves, with equal totals at equal ranks, so
an owner never moves anyone's rank. Where only owners have Points, a season
table or a project's month page says "No ranked contributors", never that no
work or Points were recorded. The public rankings are a project's monthly contributor standings
(`packages/frontend/src/screens/points/standings.ts` `standingRows`), the
[project leaderboard of a month with no archived record](#a-month-with-no-archived-record-ranks-everyone-but-the-owner-accounts-and-says-when-a-share-is-not-listed)
and each [season table](../points/seasons.md) on `/seasons`. The contributor
directory at `/points` lists people alphabetically with no rank or Points, so
it is no ranking and keeps everyone.

This is a display decision only. Points accrual, the journal, allocation,
monthly shares, payouts, frozen months, a cycle's payout record, the profile
census and a person's own profile are unchanged and still count and show
the owners' Points. A [prize pot](../settlement/prizePots.md)'s standings and
proposed split divide money by that pot's own exclusions, so they are
unchanged too. No [public Slopbot feed](../slopbot/publicFeeds.md) ranks
contributors, so none changes.

```quint
type LoginKey = str
type PublicCandidate = { actor: int, logins: List[LoginKey], points: int }
pure val ownerLogins: Set[LoginKey] = Set("lalalune", "shawmakesmagic")
pure val ownerAccountIds = Set(18633264)
pure val noRankedContributorsText = "No ranked contributors"
pure def ownerAccount(actor: int, logins: List[LoginKey]): bool =
  ownerAccountIds.contains(actor) or logins.foldl(false, (found, login) => found or ownerLogins.contains(login))
pure def publiclyRanked(candidates: List[PublicCandidate]): List[PublicCandidate] =
  candidates.select(c => not(ownerAccount(c.actor, c.logins)))
pure def publicTotals(candidates: List[PublicCandidate]): List[int] =
  publiclyRanked(candidates).foldl(List(), (totals, c) => totals.append(c.points))
pure def publicRankAt(candidates: List[PublicCandidate], points: int): int = rankAt(publicTotals(candidates), points)
pure def lawNoOwnerIsPubliclyRanked(candidates: List[PublicCandidate]): bool =
  publiclyRanked(candidates).foldl(true, (clear, c) => clear and not(ownerAccount(c.actor, c.logins)))
pure def lawAnOwnerNeverMovesAPublicRank(candidates: List[PublicCandidate], owner: PublicCandidate, points: int): bool =
  ownerAccount(owner.actor, owner.logins) implies publicRankAt(candidates.append(owner), points) == publicRankAt(candidates, points)
pure def lawEveryOtherContributorKeepsTheirPoints(candidates: List[PublicCandidate], other: PublicCandidate): bool =
  not(ownerAccount(other.actor, other.logins)) implies publiclyRanked(candidates.append(other)) == publiclyRanked(candidates).append(other)
pure def lawRenamingAnOwnerDoesNotListIt(candidates: List[PublicCandidate], renamed: LoginKey, points: int): bool =
  publiclyRanked(candidates.append({ actor: 18633264, logins: List(renamed), points: points })) == publiclyRanked(candidates)
pure val candidatesValues = Set(List(),
  List({ actor: 0, logins: List("lalalune"), points: 90 }, { actor: 1, logins: List("ada"), points: 30 }),
  List({ actor: 2, logins: List("grace", "shawmakesmagic"), points: 50 }, { actor: 1, logins: List("ada"), points: 50 }, { actor: 3, logins: List("lin"), points: 20 }))
pure val ownerValues = Set({ actor: 0, logins: List("lalalune"), points: 500 }, { actor: 4, logins: List("old-name", "shawmakesmagic"), points: 0 },
  { actor: 18633264, logins: List("renamed"), points: 90 })
pure val otherValues = Set({ actor: 5, logins: List("ada"), points: 40 }, { actor: 6, logins: List(), points: 0 })
pure val renamedValues: Set[LoginKey] = Set("renamed", "ada")
pure val pointsValues = Set(0, 20, 30, 50)
```

### A month with no archived record ranks everyone but the owner accounts, and says when a share is not listed

Until a month's record is archived, its `/cycles/<project>/<month>` page shows
the project's leaderboard: each contributor's rank, Points and projected share
or amount. It is a public ranking, so it leaves the owner accounts out and
ranks the rest among themselves. Each listed share or amount is still worked
out over everyone, the owners included, so none changes. When an owner left
out holds a share, the page says that the shares listed do not add up. An
owner the project excludes from payout holds none. When only owners have
accepted work, the page says that nobody is ranked. An archived month's record
still names everyone it pays. A [prize pot](../settlement/prizePots.md)'s month
page lists its standings and proposed split as they are, owners included, with
no note.

```quint
pure val unlistedShareText = "Some accounts with a share are not listed, so the shares shown do not add up to the whole."
pure def unlistedShareNote(unlistedShares: int): str = if (unlistedShares > 0) unlistedShareText else ""
pure def emptyLeaderboardText(contributors: int): str = if (contributors > 0) noRankedContributorsText else "No accepted work"
pure def lawEveryShareListedNeedsNoNote(unlistedShares: int): bool = unlistedShares <= 0 implies unlistedShareNote(unlistedShares) == ""
pure def lawAnUnlistedShareIsSaid(unlistedShares: int): bool = unlistedShares > 0 implies unlistedShareNote(unlistedShares) == unlistedShareText
pure val unlistedSharesValues = Set(0, 1, 2)
```

## Story: Show a monthly amount only while the vault holds it

### Pool funding is Funded, Withdrawn or points only

From 12 January 2027 at 00:00 UTC (`heldMonthStartsAtHours`) a month is Funded
as soon as the vaults hold it (operator decision, 1 January 2027, replacing the
15 November 2026 rule that a month is promised only from the first read of the
1st). A current read of a positive amount is Funded when the free funds of the
project's paying vaults, with or without month locks, cover this month's
amount, last month's until its cutoff when a paying vault was there before this
month, and the funds locked for any other month (`holdsThisMonth`), or when the
month's own pledges reach its amount. It does not matter when the money came in,
and no lock is needed. A withdrawal that leaves less takes the month off again:
it is Withdrawn when the 1st had held it, otherwise points only. Reads that are
loading, stale or failed show no amount, as before. Everything below describes
the months until then.

The operator decision of 15 November 2026 (PRD section 6) shows a monthly
pool's vault-backed amount on cards, lists, project and funding pages only when the
project's recorded vaults on paying networks hold it, from cached finalized
counters (`src/lib/pool-funding.ts:156–217`, `GET /api/v1/pool-funding`).
Owed now is this month's amount plus last month's until last month's cutoff
72 hours into this month. From December 2026 a month is promised only if it
was funded on the 1st: the vaults' first finalized read of the month, within
an hour of 00:00 UTC, held this month's amount plus last month's. A vault
with no month start before this month was not there on the 1st, so once its
first read of the month exists it counts by what it holds now plus what was
withdrawn from it since that read (never less than that read held; the
reads keep no peak balance, so money withdrawn and deposited again counts each
time, and such a vault can show Withdrawn instead of points only, both of which
leave the pool unlisted), and last
month's amount is owed only when some counted vault has a month start before
this month (operator decisions, 2 December 2026: a pool whose vault is
created mid-month is promised once it is funded; 11 December 2026: a deposit
made after the vault's first read counts, since that read can come before the
deposit). It then
stays Funded while the current free balance covers what is owed, and becomes
Withdrawn when a withdrawal during the month left it short. Everything else,
and any read that is loading, stale or failed, shows no vault-backed amount
and never zero: points only, as the next rule says. The month-start read itself is retained once by the
[vault snapshots](../settlement/vaultSnapshots.md).

A vault whose contract supports month pledges (its cached read carries
`openPledgedGross`) is judged by its pledges instead (operator decision,
15 November 2026, PRD section 6; development `src/lib/pool-funding.ts:182–235`
and `formal/models/ui/ui_pool_funding.qnt` at `df21e37b7`): the month is
Funded, and locked ([month locks](./vaultLocks.md)), when the pledges for
this month, summed over the project's paying vaults with pledge support
(`pledged`), reach this month's amount. Free funds of such a vault and its
first read of the 1st never count: `freeNow`, `freeAtStart` and
`withdrawnSince` sum only the paying vaults without pledge support, which
keep the rules above. A locked month is never shown as withdrawn.

```quint
type PoolRead = PoolLoading | PoolCurrent | PoolStale | PoolFailed
type PoolDisplay = PoolFunded | PoolWithdrawn | PointsOnly
type PoolFacts = { read: PoolRead, monthlyPool: bool, period: int, amount: M::Amount, priorAmount: M::Amount,
  priorPending: bool, freeNow: M::Amount, monthStartRead: bool, freeAtStart: M::Amount, withdrawnSince: bool,
  pledgeSupport: bool, pledged: M::Amount, hour: int, freeAll: M::Amount, earlierAmount: M::Amount,
  lockedElsewhere: M::Amount, heldSinceStart: M::Amount }
pure val fundedOnFirstFrom = 202612
pure val heldMonthStartsAtHours = 499920
pure def heldRuleRuns(pool: PoolFacts): bool = pool.hour >= heldMonthStartsAtHours
pure def heldOwed(pool: PoolFacts): M::Amount =
  if (pool.priorPending) M::addAmounts(pool.amount, pool.earlierAmount) else pool.amount
pure def owedNow(pool: PoolFacts): M::Amount =
  if (heldRuleRuns(pool)) heldOwed(pool)
  else if (pool.priorPending) M::addAmounts(pool.amount, pool.priorAmount) else pool.amount
pure def shownPool(pool: PoolFacts): bool = pool.read == PoolCurrent and pool.monthlyPool and M::positiveAmount(pool.amount)
pure def holdsThisMonth(pool: PoolFacts): bool = shownPool(pool)
  and ((pool.pledgeSupport and M::compareAmounts(pool.pledged, pool.amount) >= 0)
    or M::compareAmounts(pool.freeAll, M::addAmounts(heldOwed(pool), pool.lockedElsewhere)) >= 0)
pure def promisedAtStart(pool: PoolFacts): bool = pool.monthStartRead
  and M::compareAmounts(pool.freeAtStart, M::addAmounts(pool.amount, pool.priorAmount)) >= 0
pure def poolDisplay(pool: PoolFacts): PoolDisplay =
  val coversNow = M::compareAmounts(pool.freeNow, owedNow(pool)) >= 0
  if (pool.read != PoolCurrent or not(pool.monthlyPool) or not(M::positiveAmount(pool.amount))) PointsOnly
  else if (pool.pledgeSupport and M::compareAmounts(pool.pledged, pool.amount) >= 0) PoolFunded
  else if (heldRuleRuns(pool))
    (if (holdsThisMonth(pool)) PoolFunded else if (pool.withdrawnSince and promisedAtStart(pool)) PoolWithdrawn else PointsOnly)
  else if (pool.period < fundedOnFirstFrom) (if (coversNow) PoolFunded else PointsOnly)
  else if (not(promisedAtStart(pool))) PointsOnly
  else if (coversNow) PoolFunded
  else if (pool.withdrawnSince) PoolWithdrawn else PointsOnly
pure def lawOnlyCurrentReadsShowMoney(pool: PoolFacts): bool =
  pool.read != PoolCurrent implies poolDisplay(pool) == PointsOnly
pure def lockedByPledges(pool: PoolFacts): bool = pool.read == PoolCurrent and pool.monthlyPool
  and M::positiveAmount(pool.amount) and pool.pledgeSupport and M::compareAmounts(pool.pledged, pool.amount) >= 0
pure def lawFundedIsCovered(pool: PoolFacts): bool =
  (poolDisplay(pool) == PoolFunded and not(lockedByPledges(pool)))
    implies (if (heldRuleRuns(pool)) holdsThisMonth(pool) else M::compareAmounts(pool.freeNow, owedNow(pool)) >= 0)
pure def lawAHeldMonthIsFunded(pool: PoolFacts): bool =
  (heldRuleRuns(pool) and shownPool(pool)) implies (poolDisplay(pool) == PoolFunded) == holdsThisMonth(pool)
pure def lawTheFirstReadDecidesNothingOnceHeldCounts(pool: PoolFacts): bool =
  (heldRuleRuns(pool) and poolDisplay(pool) == PoolFunded)
    implies poolDisplay({ ...pool, monthStartRead: false, freeAtStart: M::zero }) == PoolFunded
pure def lawAnEarlierMonthStillOwedCountsFirst(pool: PoolFacts): bool =
  (heldRuleRuns(pool) and pool.priorPending and not(lockedByPledges(pool)) and poolDisplay(pool) == PoolFunded)
    implies M::compareAmounts(pool.freeAll, M::addAmounts(pool.amount, pool.earlierAmount)) >= 0
pure def lawPromiseNeedsTheFirst(pool: PoolFacts): bool =
  (not(heldRuleRuns(pool)) and pool.period >= fundedOnFirstFrom and poolDisplay(pool) != PointsOnly and not(lockedByPledges(pool))) implies promisedAtStart(pool)
pure def lawWithdrawnNeedsWithdrawal(pool: PoolFacts): bool =
  poolDisplay(pool) == PoolWithdrawn implies pool.withdrawnSince and promisedAtStart(pool)
pure def lawPledgedMonthIsLockedFunded(pool: PoolFacts): bool =
  lockedByPledges(pool) implies poolDisplay(pool) == PoolFunded
pure def lawLockedMonthNeedsItsPledges(pool: PoolFacts): bool =
  lockedByPledges(pool) implies pool.pledgeSupport and M::compareAmounts(pool.pledged, pool.amount) >= 0
pure def lawShortPledgeKeepsTheFreeFundsRule(pool: PoolFacts): bool =
  (pool.pledgeSupport and M::compareAmounts(pool.pledged, pool.amount) < 0)
    implies poolDisplay(pool) == poolDisplay({ ...pool, pledgeSupport: false, pledged: M::zero })
```

### A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so

Operator decisions, 15 November 2026, restored 20 December 2026 (PRD section
6): every public page shows a monthly pool's amount only while the month is
Funded (`poolDisplay`), beside the tag "Vaulted" where the page carries tags
(`displayedAmount`, `fundingTag`). Any other month shows no amount, whatever
the owner configured or promised: [Home](./poolListing.md) leaves the project
out, and its page says the month is unfunded until the project is [not on
Slop](../backend/listing.md#story-show-only-projects-that-pay), when it has no
public page. This replaces the honor-system promise and the
"Configured" label of 17 November 2026. A project published with
`reward.honorSystem` keeps the field in its revisions
([projects](../backend/projects.md)); no page reads it and no form offers it.

Home and /sponsors keep listing a pool on its amount when the funding read is
stale or failed. Such a pool shows "Vault funding unverified" in place of the
amount (`fundingUnverified`). `listedAmount`, the amount for this month, only
orders the listing and is never printed for a month that is not Funded. The
owner's own setup and settings pages still show the amount the owner entered.

```quint
type FundingTag = NoTag | Vaulted
pure val fundingUnverifiedText = "Vault funding unverified"
pure def listedAmount(pool: PoolFacts): M::Amount = if (pool.monthlyPool) pool.amount else M::zero
pure def fundingTag(pool: PoolFacts): FundingTag = if (poolDisplay(pool) == PoolFunded) Vaulted else NoTag
pure def displayedAmount(pool: PoolFacts): M::Amount = if (fundingTag(pool) == Vaulted) pool.amount else M::zero
pure def fundingUnverified(pool: PoolFacts): bool =
  pool.monthlyPool and M::positiveAmount(pool.amount) and pool.read != PoolCurrent
pure def lawVaultedOnlyWhenFunded(pool: PoolFacts): bool =
  (fundingTag(pool) == Vaulted) iff (poolDisplay(pool) == PoolFunded)
pure def lawUnfundedMonthShowsNoAmount(pool: PoolFacts): bool =
  poolDisplay(pool) != PoolFunded implies displayedAmount(pool) == M::zero
pure def lawUnverifiedFundingShowsNoAmount(pool: PoolFacts): bool =
  fundingUnverified(pool) implies displayedAmount(pool) == M::zero
```

### A project's month shows shares while funded and merged pull requests otherwise

Operator decision, 21 December 2026: a project page never prints a raw Points
total in its monthly standings. Points decide one thing, each person's part of
a funded month's pool, so the page shows that part and nothing that reads as
a balance. While the month is Funded (`poolDisplay`), each row shows the
person's share of the month's accepted work so far, in tenths of a percent:
their Points for the month over the month's Points of everyone on the project
(`shareBasisPoints`). The owner accounts are still
[left out of the rows](#a-public-ranking-leaves-out-the-owner-accounts-and-ranks-everyone-else-among-themselves),
and their Points stay in the total, because the pool is split among every
scored account; the shown shares can therefore add up to less than the whole.
The section says the shares are of the work so far, that a funded month's
pool is split by them when the month closes, and that they change as work is
merged and sized and the final split can differ. It names no amount of money
for any person. A share under a tenth of a percent shows as "<0.1%".

While the month is not Funded (points only or withdrawn, or the funding read
is not current), the section shows no Points and no share: it lists the
people with a pull request merged that month, ranked by how many, with equal
counts at equal ranks. A person whose only work that month is review is not
listed there. A merged pull request counts once for its author, and a joint
work unit counts once. Cycle pages, a person's own profile, the journal and
every allocation are unchanged.

```quint
type MonthMeasure = ShareOfWork | MergedPullRequests
pure def monthMeasure(shownPool: PoolDisplay): MonthMeasure =
  if (shownPool == PoolFunded) ShareOfWork else MergedPullRequests
pure def shareBasisPoints(earned: int, monthTotal: int): int =
  if (earned <= 0 or monthTotal <= 0) 0
  else if (earned >= monthTotal) 10000
  else earned * 10000 / monthTotal
pure def lawOnlyAFundedMonthShowsShares(shownPool: PoolDisplay): bool =
  (monthMeasure(shownPool) == ShareOfWork) iff (shownPool == PoolFunded)
pure def lawAShareStaysWithinTheWhole(earned: int, monthTotal: int): bool =
  shareBasisPoints(earned, monthTotal) >= 0 and shareBasisPoints(earned, monthTotal) <= 10000
pure def lawNoWorkHasNoShare(earned: int, monthTotal: int): bool =
  earned <= 0 implies shareBasisPoints(earned, monthTotal) == 0
pure val shownPoolValues = Set(PoolFunded, PoolWithdrawn, PointsOnly)
pure val earnedValues = Set(-10, 0, 1, 30, 70, 100)
pure val monthTotalValues = Set(0, 30, 100, 100000)
```

### A month that is not Funded says it is unfunded, and an owner's own text adds no amount

Operator decision, 20 December 2026: while a monthly pool's month is not
Funded, its project page says so above its reward line (`fundingNotice`).
Operator decision, 1 January 2027: the notice says the work is not paid
unless the owner funds it, and no public page or form offers "Points only" as
a reward, because contributors read it as something of value. A month with no
reward to show has the notice alone. The project page also leaves out the
[maintainer share](./views.md) line unless the month is Funded or its funding
read is stale or failed (`shareLineShown`): a percentage of an amount nobody
put in reads as money. A
positive month whose funding read is stale or failed says "Vault funding
unverified" instead, and a read that is still loading says nothing yet. A
project that is only a security program, or whose reward is an external
prize, has no pool to call unfunded and carries no notice. While the month is
not Funded, Home and the project page also leave out every sentence of the
owner's description that states an amount in a currency or in the project's
reward asset, so the text cannot advertise what the vault does not hold.

A security program whose award is only pledged reads "Pledged, not funded"
beside its amount wherever the amount shows, on Home's cards too
(`bountyFundingText`).

```quint
pure val unfundedNoticeText = "Unfunded: this project has no funded pool this month. Work here is not paid unless the owner funds it."
pure val pledgedBountyText = "Pledged, not funded"
pure def fundingNotice(pool: PoolFacts, bountyOnly: bool): str =
  if (not(pool.monthlyPool) or bountyOnly or pool.read == PoolLoading or poolDisplay(pool) == PoolFunded) ""
  else if (fundingUnverified(pool)) fundingUnverifiedText else unfundedNoticeText
pure def bountyFundingText(pledged: bool): str = if (pledged) pledgedBountyText else "Funded"
pure def lawUnfundedMonthIsSaid(pool: PoolFacts): bool =
  (pool.monthlyPool and pool.read == PoolCurrent and poolDisplay(pool) != PoolFunded)
    implies fundingNotice(pool, false) == unfundedNoticeText
pure def shareLineShown(pool: PoolFacts): bool =
  poolDisplay(pool) == PoolFunded or (fundingUnverified(pool) and pool.read != PoolLoading)
pure def lawUnfundedMonthHidesTheShare(pool: PoolFacts, bountyOnly: bool): bool =
  fundingNotice(pool, bountyOnly) == unfundedNoticeText implies not(shareLineShown(pool))
pure def lawFundedMonthKeepsTheShare(pool: PoolFacts): bool =
  poolDisplay(pool) == PoolFunded implies shareLineShown(pool)
pure def lawFundedMonthNeedsNoNotice(pool: PoolFacts, bountyOnly: bool): bool =
  poolDisplay(pool) == PoolFunded implies fundingNotice(pool, bountyOnly) == ""
```

### A pool says what it pays in and nothing about its value

Operator decision, 1 January 2027: Home's cards, /sponsors and the project page
name the asset a monthly pool pays in beside it, "Paid in USDC" for a
stablecoin or the network's native coin and "Paid in FLYAI, a project token" for
any other asset (`paidInPrefix`, the symbol, `paidInSuffix`). The symbol carries no dollar sign, and no page
states what a token is worth. A pool with no recorded asset pays in USDC. The
line shows while the month is Funded, or while its amount is positive and its
funding read is stale or failed (`paidInShown`); a security award and an
external prize carry none.

```quint
pure def paidInShown(pool: PoolFacts): bool = shareLineShown(pool)
pure val paidInPrefix = "Paid in "
pure def paidInSuffix(projectToken: bool): str = if (projectToken) ", a project token" else ""
pure def lawPaidInNeedsAPool(pool: PoolFacts): bool =
  paidInShown(pool) implies pool.monthlyPool and M::positiveAmount(pool.amount)
pure def lawOnlyATokenIsNamedAsOne(projectToken: bool): bool = (paidInSuffix(projectToken) != "") iff projectToken
```

### Slop's pages refuse a withdrawal below the promised amount

While the month is Funded, the owner withdrawal form on Slop's pages refuses
an amount that would leave the withdrawing vault's free balance, as the
withdrawal review just read it (`vaultFree`), below what is owed now and, from
12 January 2027, the funds locked for other months (`keptNow`)
(development `src/VaultActions.tsx:268–289` at `67fd54fd4`). A vault without month locks does
not enforce this; for it the refusal is a promise of Slop's pages only. A
month Funded by its pledges (`lockedByPledges`), and until 12 January 2027 a
vault with month locks, is guarded by the contract's locks instead
([month locks](./vaultLocks.md), `withdrawalAllowed`): both lie outside
`withdrawalAllowedOnSlopPages`, which still refuses in every Funded month,
so a review calls it only through `withdrawalAllowed`.

```quint
pure def keptNow(pool: PoolFacts): M::Amount =
  if (heldRuleRuns(pool)) M::addAmounts(owedNow(pool), pool.lockedElsewhere) else owedNow(pool)
pure def withdrawalAllowedOnSlopPages(pool: PoolFacts, vaultFree: M::Amount, withdrawal: M::Amount): bool =
  poolDisplay(pool) != PoolFunded
    or M::compareAmounts(vaultFree, M::addAmounts(keptNow(pool), withdrawal)) >= 0
pure def lawWithdrawalKeepsPromise(pool: PoolFacts, vaultFree: M::Amount, withdrawal: M::Amount): bool =
  (poolDisplay(pool) == PoolFunded and withdrawalAllowedOnSlopPages(pool, vaultFree, withdrawal))
    implies M::compareAmounts(vaultFree, M::addAmounts(keptNow(pool), withdrawal)) >= 0
pure def lawUnpromisedMonthNeverRefuses(pool: PoolFacts, vaultFree: M::Amount, withdrawal: M::Amount): bool =
  poolDisplay(pool) != PoolFunded implies withdrawalAllowedOnSlopPages(pool, vaultFree, withdrawal)
pure val fundedPool: PoolFacts = { read: PoolCurrent, monthlyPool: true, period: 202612, amount: List(10),
  priorAmount: List(10), priorPending: true, freeNow: List(25), monthStartRead: true, freeAtStart: List(20), withdrawnSince: false,
  pledgeSupport: false, pledged: List(0), hour: 0, freeAll: List(25), earlierAmount: List(10), lockedElsewhere: List(0),
  heldSinceStart: List(25) }
pure val heldPool: PoolFacts = { ...fundedPool, period: 202701, hour: heldMonthStartsAtHours, monthStartRead: true, freeAtStart: List(0) }
pure val poolValues = Set(heldPool, { ...heldPool, freeAll: List(15) }, { ...heldPool, freeAll: List(15), priorPending: false },
  { ...heldPool, pledgeSupport: true, freeNow: List(0), lockedElsewhere: List(6) }, { ...heldPool, pledgeSupport: true, freeNow: List(0), lockedElsewhere: List(5) },
  { ...heldPool, freeAll: List(5), freeNow: List(5), freeAtStart: List(20), withdrawnSince: true }, { ...heldPool, read: PoolFailed },
  fundedPool, { ...fundedPool, read: PoolStale }, { ...fundedPool, freeNow: List(15), withdrawnSince: true },
  { ...fundedPool, freeAtStart: List(15) }, { ...fundedPool, period: 202611, monthStartRead: false },
  { ...fundedPool, pledgeSupport: true, pledged: List(10), freeNow: List(0), monthStartRead: false, freeAtStart: List(0) },
  { ...fundedPool, pledgeSupport: true, pledged: List(5), freeNow: List(0), monthStartRead: false, freeAtStart: List(0) })
pure val withdrawalValues = Set(List(0), List(5), List(6))
pure val vaultFreeValues = Set(List(15), List(25), List(30))
```

## Story: Show public cuts, merge activity and their freshness

### The cycle page lists public cuts with distinct loading, error, empty and list states

Each public cut of the [month](../settlement/monthly.md) shows the proposed
amount, the new amount, the reason and the time (`src/CyclePages.tsx`
`OwnerCuts`, `src/lib/use-monthly-cuts.ts`). The read follows the shared
[read lifecycle](./requests.md): while it loads the section says so; a
failed, invalid or unavailable read shows an error with Retry; an empty
current read says "No cuts."; a stale read keeps its retained list with the
stale notice.

```quint
import requests as R from "./requests"
type CutListView = CutsLoading | CutsError | NoCuts | CutsListed | CutsStale
pure val noCutsText = "No cuts."
pure def cutListView(status: R::ReadStatus): CutListView =
  if (status == R::Idle or status == R::Loading) CutsLoading
  else if (status == R::Current) CutsListed
  else if (status == R::Empty) NoCuts
  else if (status == R::Stale) CutsStale
  else CutsError
pure def offersRetry(view: CutListView): bool = view == CutsError
pure def lawOnlyCurrentEmptySaysNoCuts(status: R::ReadStatus): bool = cutListView(status) == NoCuts iff status == R::Empty
pure def lawFailuresOfferRetry(status: R::ReadStatus): bool =
  (status == R::Failed or status == R::Invalid or status == R::Unavailable) implies offersRetry(cutListView(status))
```

### The merge line stays hidden until a repository is read, and a failed read shows its date

The merge line (`src/App.tsx` `ProjectMergeActivity`, `src/lib/merge-activity.ts`)
reads the stored [merge activity](../backend/mergeActivity.md) rows. No row
hides the line. A row whose latest attempt failed shows the last values as
stale with their observed date. A row with an invalid date, a negative or
unsafe count, or a median without a merged pull request is refused, and the
line shows nothing from it. A null median or last merge stays absent, never
zero.

```quint
type MergeRow = { present: bool, observedAt: int, lastAttemptFailed: bool, lastMergedAt: int,
  waitingOutside: int, mergedOutside30d: int, medianDoubled: int }
type MergeLine = MergeHidden | MergeRefused | MergeCurrent({ observedAt: int }) | MergeStale({ observedAt: int })
pure def validMergeRow(row: MergeRow): bool = row.observedAt > 0 and row.lastMergedAt >= 0 and row.waitingOutside >= 0
  and row.mergedOutside30d >= 0 and row.medianDoubled >= -1 and (row.mergedOutside30d == 0 implies row.medianDoubled == -1)
pure def mergeLine(row: MergeRow): MergeLine =
  if (not(row.present)) MergeHidden
  else if (not(validMergeRow(row))) MergeRefused
  else if (row.lastAttemptFailed) MergeStale({ observedAt: row.observedAt })
  else MergeCurrent({ observedAt: row.observedAt })
pure def lineHidden(line: MergeLine): bool = match line { | MergeHidden => true | _ => false }
pure def lineRefused(line: MergeLine): bool = match line { | MergeRefused => true | _ => false }
pure def staleSince(line: MergeLine, observedAt: int): bool = match line { | MergeStale(s) => s.observedAt == observedAt | _ => false }
pure def lawNoRowHidesTheLine(row: MergeRow): bool = not(row.present) implies lineHidden(mergeLine(row))
pure def lawFailedAttemptIsStale(row: MergeRow): bool = (row.present and validMergeRow(row) and row.lastAttemptFailed)
  implies staleSince(mergeLine(row), row.observedAt)
pure def lawInvalidRowRefused(row: MergeRow): bool = (row.present and not(validMergeRow(row))) implies lineRefused(mergeLine(row))
pure val rowValues = Set(
  { present: false, observedAt: 0, lastAttemptFailed: false, lastMergedAt: 0, waitingOutside: 0, mergedOutside30d: 0, medianDoubled: -1 },
  { present: true, observedAt: 5, lastAttemptFailed: true, lastMergedAt: 3, waitingOutside: 2, mergedOutside30d: 1, medianDoubled: 4 },
  { present: true, observedAt: 5, lastAttemptFailed: false, lastMergedAt: 0, waitingOutside: 0, mergedOutside30d: 0, medianDoubled: 3 }
)
```

## Story: Let anyone fund a project from its public page and see who funded

> As a funder, I want to deposit from the project's public page and see my
> finalized deposit listed, knowing before I choose a wallet that I have no
> refund right.

### The public page offers only a deposit, after the no-refund disclosure

PRD section 6 (operator decision, 18 November 2026; Slop development
`b67e98e36`, `src/PublicVaultFunding.tsx`, `src/VaultActions.tsx` and
`formal/models/ui/ui_public_vault_funding.qnt`): an active project whose
vault counters are on record offers any connected wallet, the owner's
included, a deposit into its recorded vault, and never a withdrawal;
withdrawals stay on the owner's manage page. Before a wallet is chosen the
page states that depositors have no refund right and that the project owner
can withdraw free funds, less the 2% withdrawal fee. A withdrawal saved on
the manage page in the same tab is still checked here and never sent again;
once it settles the page offers a deposit again. A saved request keeps its
check panel when the project is paused or closed, for its status only: a
project that is not active takes no new deposit. A deposit never changes the
monthly amount, which only the owner sets.

```quint
type SavedFunding = NoSavedRequest | SavedDeposit | SavedWithdrawal
type PublicFunding = OfferNothing | OfferDeposit | CheckSavedRequest
pure val noRefundDisclosure = "Anyone can fund this project from their own wallet. Depositors have no refund right. The project owner can withdraw free funds, less a 2% fee."
pure def publicFunding(active: bool, countersOnRecord: bool, saved: SavedFunding): PublicFunding =
  if (saved != NoSavedRequest) CheckSavedRequest
  else if (active and countersOnRecord) OfferDeposit else OfferNothing
pure def publicSendAllowed(funding: PublicFunding, sendsWithdrawal: bool): bool = funding == OfferDeposit and not(sendsWithdrawal)
pure def lawPublicPageNeverSendsAWithdrawal(active: bool, countersOnRecord: bool, saved: SavedFunding): bool =
  not(publicSendAllowed(publicFunding(active, countersOnRecord, saved), true))
pure def lawSavedRequestIsCheckedNotRepeated(active: bool, countersOnRecord: bool, saved: SavedFunding): bool =
  saved != NoSavedRequest implies not(publicSendAllowed(publicFunding(active, countersOnRecord, saved), false))
pure def lawInactiveProjectOffersNothing(countersOnRecord: bool, saved: SavedFunding): bool =
  publicFunding(false, countersOnRecord, saved) == (if (saved == NoSavedRequest) OfferNothing else CheckSavedRequest)
pure def lawInactiveProjectTakesNoMoney(countersOnRecord: bool, saved: SavedFunding): bool =
  not(publicSendAllowed(publicFunding(false, countersOnRecord, saved), false))
pure val savedValues = Set(NoSavedRequest, SavedDeposit, SavedWithdrawal)
pure val countersOnRecordValues = Set(true, false)
pure val activeValues = Set(true, false)
```

### A public deposit asks the wallet only while the project stands as it was reviewed

A deposit cannot be taken back, and the owner can pause the project, replace
its vault or change its monthly amount while somebody has the form open. So
wherever somebody other than the owner deposits, the project's page and the
sponsor's link alike, the page reads the project again when the person returns
to the tab, before a review opens, the one after a token approval included,
and before the wallet is asked for an approval, a reset or the deposit. That
last read comes first of the final three: the project, then the
[vault's live free funds](./ownerVault.md#a-deposit-asks-the-wallet-only-while-the-vault-holds-no-more-than-its-review-showed)
for a deposit, then the wallet's account and network, so a slow project read
hides neither a deposit nor a network change made meanwhile. While the project is not active, its vault is another one, or its
monthly amount differs from the one the form was built on, the review closes,
the wallet is asked for nothing, the page says what changed and shows the
project as it is now. A project that cannot be read opens no review and sends
nothing; the page says so and the person can try again. The owner's own
deposit on the owner's pages is not held to this, because a pool is set up
while its project is still paused.

```quint
type ProjectRead = ProjectUnread | ProjectShut | ProjectLive
type DepositStanding = StandsAsReviewed | ProjectNotRead | ProjectClosed | VaultReplaced | AmountChanged
pure def depositStanding(projectRead: ProjectRead, vaultKept: bool, amountKept: bool): DepositStanding =
  if (projectRead == ProjectUnread) ProjectNotRead
  else if (projectRead == ProjectShut) ProjectClosed
  else if (not(vaultKept)) VaultReplaced
  else if (not(amountKept)) AmountChanged else StandsAsReviewed
pure def standingAsksWallet(standing: DepositStanding): bool = standing == StandsAsReviewed
pure def lawOnlyTheReviewedProjectAsksTheWallet(projectRead: ProjectRead, vaultKept: bool, amountKept: bool): bool =
  standingAsksWallet(depositStanding(projectRead, vaultKept, amountKept)) iff (projectRead == ProjectLive and vaultKept and amountKept)
pure def lawAnUnreadProjectIsNotCalledClosed(vaultKept: bool, amountKept: bool): bool =
  depositStanding(ProjectUnread, vaultKept, amountKept) == ProjectNotRead
pure val projectReadValues = Set(ProjectUnread, ProjectShut, ProjectLive)
pure val vaultKeptValues = Set(true, false)
pure val amountKeptValues = Set(true, false)
```

### Free funds show how many whole months of the current amount they cover

The project page and the funding page show how many whole months of the
current monthly amount the free funds of the project's recorded vaults on
paying networks cover (development `src/lib/pool-funding.ts` `monthsCovered`,
`monthsCoveredLabel`): the free balances on record, summed, divided by the
month's amount and rounded down, at most 1,200, shown as "Covers 1 month",
"Covers <n> months" or, for zero, "Covers less than one month". With no monthly amount this
month, or no such vault with a free balance on record, it shows nothing. It
is a reading of today's balance, not a promise: the owner can withdraw free
funds, and [pool funding](#pool-funding-is-funded-withdrawn-or-points-only)
still decides whether the month's amount shows.

```quint
type FreeRead = { recorded: bool, read: bool, free: M::Amount }
type Coverage = NoCoverage | Covers({ months: M::Amount })
pure val maxCoveredMonths = 1200
pure def monthsCovered(monthlyPool: bool, amount: M::Amount, vaults: List[FreeRead]): Coverage =
  val counted = vaults.select(v => v.recorded and v.read and M::validAmount(v.free))
  val free = counted.foldl(M::zero, (sum, v) => M::addAmounts(sum, v.free))
  val months = M::divideAmounts(free, amount).quotient
  if (not(monthlyPool) or not(M::positiveAmount(amount)) or counted.length() == 0) NoCoverage
  else if (M::compareAmounts(months, M::smallAmount(maxCoveredMonths)) > 0) Covers({ months: M::smallAmount(maxCoveredMonths) })
  else Covers({ months: months })
pure val lessThanOneMonthText = "Covers less than one month"
pure def hasCoverage(c: Coverage): bool = match c { | NoCoverage => false | _ => true }
pure def lawNoAmountNoCoverage(monthlyPool: bool, vaults: List[FreeRead]): bool =
  not(hasCoverage(monthsCovered(monthlyPool, M::zero, vaults)))
pure def lawUnreadVaultsNoCoverage(monthlyPool: bool, amount: M::Amount, vaults: List[FreeRead]): bool =
  vaults.every(v => not(v.recorded) or not(v.read)) implies not(hasCoverage(monthsCovered(monthlyPool, amount, vaults)))
pure val vaultsValues = Set(List(), List({ recorded: true, read: true, free: List(25) }),
  List({ recorded: true, read: false, free: List(0) }, { recorded: false, read: true, free: List(40) }),
  List({ recorded: true, read: true, free: List(5) }, { recorded: true, read: true, free: List(0, 3) }))
pure val monthlyPoolValues = Set(true, false)
pure val amountValues = Set(List(0), List(10), List(0, 1))
```

### "Funded by" lists finalized deposits, naming a depositor only by a single public account

The list reads the stored [deposit records](../settlement/vaultDeposits.md)
through the project's funders route, newest first, 50 a page with the full
count, and shows each deposit's depositor, network, amount and block date.
It is read only beside vault counters that are on record. Loading, empty
("No deposits recorded yet"), listed, stale and failed are distinct; a failed
read offers Retry and is left only by a retry, and a stale read (a refresh
that failed after an earlier read) keeps its retained list with the stale
notice. The server names each
depositor ([deposit records](../settlement/vaultDeposits.md),
`depositorLogin`): by GitHub login only when exactly one public, open Slop
account currently has that address registered (on Solana for a Solana
deposit, on any EVM network for an EVM deposit) and the wallet signed that
registration; an unsigned registration neither names a depositor nor hides
one; otherwise the address alone is shown. The page shows the name the
server gives and never names a depositor itself. Private bounty vaults are
not listed. The list is display evidence only: balances, funded months,
listing and payment come from the finalized vault counters.

```quint
type FundersView = FundersHidden | FundersLoading | FundersError | NoFunders | FundersListed | FundersStale
pure val noFundersText = "No deposits recorded yet"
pure def fundersView(countersOnRecord: bool, status: R::ReadStatus): FundersView =
  if (not(countersOnRecord)) FundersHidden
  else if (status == R::Idle or status == R::Loading) FundersLoading
  else if (status == R::Current) FundersListed
  else if (status == R::Stale) FundersStale
  else if (status == R::Empty) NoFunders
  else FundersError
pure def lawFundersNeedCounters(status: R::ReadStatus): bool = fundersView(false, status) == FundersHidden
pure def lawFailedFundersReadOffersRetry(status: R::ReadStatus): bool =
  (status == R::Failed or status == R::Invalid or status == R::Unavailable) implies fundersView(true, status) == FundersError
pure def lawStaleFundersAreNotCurrent(status: R::ReadStatus): bool = fundersView(true, status) == FundersListed iff status == R::Current
```

## Story: See my contributor allocation on Payouts

> As a contributor named in the published contributor allocation, I want
> Payouts to show my own row, its state and what I still need to do, and a
> failed read to say so rather than hide my allocation.

### Payouts shows only the signed-in account's allocation row, and a failed read is unavailable, never absent

Payouts reads the published allocation file (`/contributor-allocation.json`,
bounded and uncached). While it loads, when it publishes no distribution, and
when it has no row for the signed-in account's GitHub ID, the section is
absent. A failed, invalid or timed-out read shows "Allocation unavailable"
with Retry. Otherwise "Contributor allocation" shows the one row whose GitHub
ID is the signed-in account's: the amount in the token's decimals and symbol,
its state, "View transfer" when a transfer is recorded and, while a wallet is
awaited, "Add <network> wallet" to `/account#wallets` with the registration
deadline. Another account's row or transfer never appears, and an account
change selects the new account's row. Slop only displays the row; Slop Cash
S.P. sends the [allocation](../settlement/contributorAllocation.md) from its
own wallet (development `src/ContributorAllocation.tsx` in `src/Earnings.tsx`
at `24885ae9e`; legacy model `ui_contributor_allocation`).

```quint
type AllocationRecipient = { actor: int, transfer: str }
type AllocationFile = { chain: str, deadline: int, closed: bool, recipients: List[AllocationRecipient] }
type AllocationWallet = { chain: str, authorized: bool, firstAuthorizedAt: int }
type AllocationDisplay = AllocationSent | AllocationScheduled | AllocationAwaitingWallet | AllocationUnclaimed
type AllocationRow = AllocationHidden | AllocationUnavailable
  | AllocationShown({ display: AllocationDisplay, walletPrompt: bool, transferLink: bool })
pure val noAllocationRecipient: AllocationRecipient = { actor: 0, transfer: "" }
pure def allocationRecipient(allocation: AllocationFile, viewer: int): AllocationRecipient =
  if (viewer > 0) allocation.recipients.select(r => r.actor == viewer).nthOr(0, noAllocationRecipient) else noAllocationRecipient
pure def allocationReadFailed(status: R::ReadStatus): bool =
  status == R::Failed or status == R::Invalid or status == R::Unavailable or status == R::Denied
pure def allocationRow(status: R::ReadStatus, allocation: AllocationFile, viewer: int, allocationWallets: List[AllocationWallet],
  instant: int): AllocationRow =
  val recipient = allocationRecipient(allocation, viewer)
  val display = allocationDisplay(allocation, recipient, allocationWallets, instant)
  if (allocationReadFailed(status)) AllocationUnavailable
  else if (status != R::Current or recipient.actor <= 0) AllocationHidden
  else AllocationShown({ display: display, walletPrompt: display == AllocationAwaitingWallet, transferLink: recipient.transfer != "" })
pure def lawAllocationRowIsTheViewersOwn(status: R::ReadStatus, allocation: AllocationFile, viewer: int,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  val row = allocationRow(status, allocation, viewer, allocationWallets, instant)
  match row { | AllocationShown(x) => viewer > 0 and allocation.recipients.some(r => r.actor == viewer) | _ => true }
pure def allocationUnavailable(allocationView: AllocationRow): bool = match allocationView { | AllocationUnavailable => true | _ => false }
pure def lawFailedAllocationReadIsUnavailable(status: R::ReadStatus, allocation: AllocationFile, viewer: int,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  allocationReadFailed(status) iff allocationUnavailable(allocationRow(status, allocation, viewer, allocationWallets, instant))
pure def lawWalletPromptOnlyWhileAwaiting(status: R::ReadStatus, allocation: AllocationFile, viewer: int,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  val row = allocationRow(status, allocation, viewer, allocationWallets, instant)
  match row { | AllocationShown(x) => x.walletPrompt implies (instant < allocation.deadline and not(x.transferLink)) | _ => true }
pure val allocationValues = Set(
  { chain: "robinhood", deadline: 4, closed: false, recipients: List({ actor: 1, transfer: "" }, { actor: 2, transfer: "tx" }) },
  { chain: "robinhood", deadline: 4, closed: true, recipients: List({ actor: 1, transfer: "" }) },
  { chain: "robinhood", deadline: 4, closed: false, recipients: List({ actor: 1, transfer: "tx" }) },
  { chain: "robinhood", deadline: 4, closed: false, recipients: List() })
pure val viewerValues = Set(0, 1, 2, 3)
pure val allocationWalletsValues = Set(List(), List({ chain: "robinhood", authorized: true, firstAuthorizedAt: 3 }),
  List({ chain: "robinhood", authorized: true, firstAuthorizedAt: 4 }), List({ chain: "robinhood", authorized: false, firstAuthorizedAt: 3 }),
  List({ chain: "base", authorized: true, firstAuthorizedAt: 1 }, { chain: "robinhood", authorized: true, firstAuthorizedAt: 2 }))
pure val instantValues = Set(1, 3, 4, 5)
```

### The row is Sent with a transfer, Unclaimed after the final batch, Scheduled with a timely wallet, and otherwise Awaiting wallet until the deadline and Unclaimed from it

A recorded transfer is Sent. Otherwise a closed final batch is Unclaimed.
Otherwise the row is Scheduled when the account has a currently authorized
wallet on the allocation's chain whose first authorization was strictly
before the deadline; a later replacement keeps that first time, and a revoked
wallet stops counting. Otherwise it is Awaiting wallet before the deadline and
Unclaimed from it, and the row changes at the deadline without a reload
(`contributorAllocationState` in `src/lib/contributor-allocation.ts` and
`allocationDisposition` in `src/lib/verified-frontend.ts`). Each state is a
[status presentation](../ui/status.md).

```quint
pure def timelyAllocationWallet(allocation: AllocationFile, allocationWallets: List[AllocationWallet]): bool =
  allocationWallets.some(w => w.chain == allocation.chain and w.authorized and w.firstAuthorizedAt > 0
    and w.firstAuthorizedAt < allocation.deadline)
pure def allocationDisplay(allocation: AllocationFile, recipient: AllocationRecipient, allocationWallets: List[AllocationWallet],
  instant: int): AllocationDisplay =
  if (recipient.transfer != "") AllocationSent
  else if (allocation.closed) AllocationUnclaimed
  else if (timelyAllocationWallet(allocation, allocationWallets)) AllocationScheduled
  else if (instant < allocation.deadline) AllocationAwaitingWallet
  else AllocationUnclaimed
pure def allocationPresentation(display: AllocationDisplay): U::Presentation =
  if (display == AllocationSent) U::shown(D::Positive, U::Check, "Sent")
  else if (display == AllocationScheduled) U::shown(D::Neutral, U::Clock, "Scheduled")
  else if (display == AllocationAwaitingWallet) U::shown(D::Notice, U::Wallet, "Awaiting wallet")
  else U::shown(D::Neutral, U::Alert, "Unclaimed")
pure def lawRecordedTransferIsSent(allocation: AllocationFile, recipient: AllocationRecipient,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  (allocationDisplay(allocation, recipient, allocationWallets, instant) == AllocationSent) iff recipient.transfer != ""
pure def lawClosedBatchWithoutTransferIsUnclaimed(allocation: AllocationFile, recipient: AllocationRecipient,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  (allocation.closed and recipient.transfer == "")
    implies allocationDisplay(allocation, recipient, allocationWallets, instant) == AllocationUnclaimed
pure def lawScheduledNeedsATimelyAuthorizedWallet(allocation: AllocationFile, recipient: AllocationRecipient,
  allocationWallets: List[AllocationWallet], instant: int): bool =
  allocationDisplay(allocation, recipient, allocationWallets, instant) == AllocationScheduled implies
    allocationWallets.some(w => w.authorized and w.chain == allocation.chain and w.firstAuthorizedAt > 0
      and w.firstAuthorizedAt < allocation.deadline)
pure def lawNoWalletIsUnclaimedFromTheDeadline(allocation: AllocationFile, recipient: AllocationRecipient, instant: int): bool =
  (recipient.transfer == "" and instant >= allocation.deadline)
    implies allocationDisplay(allocation, recipient, List(), instant) == AllocationUnclaimed
pure def lawAllocationStatesAreDistinguishable(a: AllocationDisplay, b: AllocationDisplay): bool =
  a != b implies U::distinguishable(allocationPresentation(a), allocationPresentation(b))
pure val recipientValues = Set({ actor: 1, transfer: "" }, { actor: 1, transfer: "tx" })
```
