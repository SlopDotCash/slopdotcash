# Required product presentation

PRD sections 3, 4 and 7 preserve the existing product layout and controls.
These pure view contracts specify observable behavior for the future React
shell. They do not certify rendered accessibility or introduce a redesign.
The read lifecycle owns freshness and failures; this contract keeps the
contribution and reporting entry points usable independently of discovery.

## Story: Start contribution or private reporting when discovery is unavailable

### Home keeps distinct contribution and report entry points and generic agent setup

Current security offers appear before the project lists. Loading,
empty, stale or failed discovery never removes the generic agent setup.
Offer data comes from its own authorized public read; failure never invents an
offer. The section-order list specifies relative placement, not extra headings,
cards or controls. The top contributors come last, after the projects, and
only while the [standings were collected recently](#home-shows-the-top-ten-public-contributors-only-while-the-standings-were-collected-within-the-last-36-hours):
owner decision, 6 December 2026, restoring the section that the operator
decision of 18 November 2026 removed (development `src/App.tsx` `HomePage`
at `8660a6121` has none).

```quint
import requests as R from "./requests"
type HomeSection = ContributionEntry | PrivateReportEntry | SecurityOffers | ProjectList | TopContributors
pure val homeOrder = List(ContributionEntry, PrivateReportEntry, SecurityOffers, ProjectList, TopContributors)
pure def genericAgentSetupAvailable(discovery: R::ReadStatus, clearedProjects: int): bool = true
pure def contributionEntryAvailable(discovery: R::ReadStatus): bool = true
pure def privateReportEntryAvailable(discovery: R::ReadStatus): bool = true
pure def lawDiscoveryFailureKeepsEntryPoints(discovery: R::ReadStatus, clearedProjects: int): bool =
  genericAgentSetupAvailable(discovery, clearedProjects) and contributionEntryAvailable(discovery) and privateReportEntryAvailable(discovery)
pure def lawOffersPrecedeDiscovery(order: List[HomeSection]): bool =
  order == homeOrder implies order.nthOr(2, ProjectList) == SecurityOffers and order.nthOr(3, SecurityOffers) == ProjectList
    and order.length() == 5
pure def lawTopContributorsFollowTheProjects(order: List[HomeSection]): bool =
  order == homeOrder implies order.nthOr(3, TopContributors) == ProjectList and order.nthOr(4, ProjectList) == TopContributors
```

### A dated sponsored-pools notice shows under the header until 12 December 2026 unless dismissed

Above Home's sections a one-line notice asks maintainers to enter an
open-source repo for a treasury-funded pool, says entries close
11 December and holders vote 15 December, and links to `/sponsored-pools`
(`SponsoredPoolsNotice` in
`packages/frontend/src/screens/home/SponsoredPoolsNotice.tsx`, operator
decision of 23 November 2026, dates of 2 December 2026). It stops rendering
at 2026-12-12T00:00:00Z with no release. A dismiss button hides it on that
browser for good (local storage key `slop:notice:sponsored-pools-2026`); a
storage failure leaves it shown. It adds no section to the Home order above.

```quint
pure val noticeEndsDay = 20261212
pure def noticeShown(today: int, dismissed: bool): bool = today < noticeEndsDay and not(dismissed)
pure def lawNoticeEndsByItself(today: int, dismissed: bool): bool = today >= noticeEndsDay implies not(noticeShown(today, dismissed))
pure def lawDismissedStaysHidden(today: int): bool = not(noticeShown(today, true))
pure val todayValues = Set(20261203, 20261211, 20261212, 20261220)
pure val dismissedValues = Set(true, false)
```

### The campaign keeps one stable accessible heading and respects reduced motion

The visible campaign may type and delete in normal motion mode. Its accessible
heading remains stable through that animation. Reduced motion displays the
complete heading and disables typing and deletion. The persistent header stays
at viewport top while scrolling. The existing main landmark and keyboard
navigation remain, without restoring the removed Skip to content link.

The heading follows the Home journey (`campaignOf`, from `audienceOf`
below), as development decides it (`src/App.tsx` `HOME_AUDIENCES` and
`HeroHeading` at `67fd54fd4`, settling owner decision frontend-ui:OD1). The
Contributor journey shows the lead "MAKE MONEY" and types and deletes four
rotating actions ("SHIPPING OPEN SOURCE.", "SECURING THE WEB.", "HACKING THE
PLANET.", "BUILDING AGI."), with the accessible heading "MAKE MONEY SHIPPING
OPEN SOURCE."; the Maintainer journey shows the lead "SHIP FASTER." with the
one action "WITH CONTRIBUTORS.", accessible heading "SHIP FASTER. WITH
CONTRIBUTORS.". Each holds 2 400 ms, types 55 ms and deletes 30 ms per
character, with 220 ms between actions, and a change of journey restarts the
campaign from its first action. Either keeps its stable accessible name and
the static heading under reduced motion.

```quint
type Motion = NormalMotion | ReducedMotion
pure def campaignAnimationEnabled(motion: Motion): bool = motion == NormalMotion
pure def campaignVisibleText(motion: Motion, completeHeading: str, animatedText: str): str =
  if (motion == ReducedMotion) completeHeading else animatedText
pure def campaignAccessibleHeading(completeHeading: str, animatedText: str): str = completeHeading
pure def headerViewportTop(scrollOffset: int): int = 0
type Campaign = { lead: str, accessibleHeading: str, actions: List[str] }
pure val heroHoldMs = 2400
pure val heroTypeMs = 55
pure val heroDeleteMs = 30
pure val heroGapMs = 220
pure def campaignOf(journey: HomeAudience): Campaign =
  if (journey == Maintainer) { lead: "SHIP FASTER.", accessibleHeading: "SHIP FASTER. WITH CONTRIBUTORS.",
    actions: List("WITH CONTRIBUTORS.") }
  else { lead: "MAKE MONEY", accessibleHeading: "MAKE MONEY SHIPPING OPEN SOURCE.",
    actions: List("SHIPPING OPEN SOURCE.", "SECURING THE WEB.", "HACKING THE PLANET.", "BUILDING AGI.") }
pure val mainLandmarkAvailable = true
pure val skipToContentLinkAvailable = false
pure def lawReducedMotionShowsCompleteHeading(heading: str, animatedText: str): bool =
  not(campaignAnimationEnabled(ReducedMotion)) and campaignVisibleText(ReducedMotion, heading, animatedText) == heading
pure def lawAccessibleHeadingIsStable(heading: str, firstFrame: str, secondFrame: str): bool =
  campaignAccessibleHeading(heading, firstFrame) == campaignAccessibleHeading(heading, secondFrame)
pure def lawHeaderStaysAtTop(scrollOffset: int): bool = headerViewportTop(scrollOffset) == 0
```

## Story: Find account controls on their existing separate pages

### Settings keeps wallet and email controls expanded without account navigation tabs

Settings, Payouts and Inbox are separate account-menu destinations. Wallet
management and email preferences stay expanded in Settings. Payouts links to
wallet management when needed and existing wallet deep links still resolve.
Recovery, closure and account appeal stay outside Settings. Contributor
profiles have no payout-wallet shortcut. Do not restore the session list,
Connections card or Security card. The Activity email switch has no outer
button border. Layout observations must be checked in the real browser.

```quint
type AccountLayout = { separatePages: bool, sharedAccountTabs: bool,
  walletExpanded: bool, emailExpanded: bool, payoutsWalletLink: bool,
  walletDeepLinks: bool, recoveryInSettings: bool, closureInSettings: bool,
  appealInSettings: bool, profileWalletShortcut: bool, sessionList: bool,
  connectionsCard: bool, securityCard: bool, activityOuterBorder: bool }
pure def acceptedAccountLayout(layout: AccountLayout): bool =
  layout.separatePages and not(layout.sharedAccountTabs) and layout.walletExpanded and
  layout.emailExpanded and layout.payoutsWalletLink and layout.walletDeepLinks and
  not(layout.recoveryInSettings) and not(layout.closureInSettings) and not(layout.appealInSettings) and
  not(layout.profileWalletShortcut) and not(layout.sessionList) and not(layout.connectionsCard) and
  not(layout.securityCard) and not(layout.activityOuterBorder)
pure def lawSettingsControlsStayVisible(layout: AccountLayout): bool =
  acceptedAccountLayout(layout) implies layout.walletExpanded and layout.emailExpanded
pure def lawNoUnapprovedAccountControls(layout: AccountLayout): bool =
  acceptedAccountLayout(layout) implies not(layout.sharedAccountTabs) and not(layout.recoveryInSettings) and
    not(layout.closureInSettings) and not(layout.appealInSettings) and not(layout.profileWalletShortcut) and
    not(layout.sessionList) and not(layout.connectionsCard) and not(layout.securityCard)
pure val layoutValues = Set(
  { separatePages: true, sharedAccountTabs: false, walletExpanded: true, emailExpanded: true,
    payoutsWalletLink: true, walletDeepLinks: true, recoveryInSettings: false, closureInSettings: false,
    appealInSettings: false, profileWalletShortcut: false, sessionList: false, connectionsCard: false,
    securityCard: false, activityOuterBorder: false },
  { separatePages: true, sharedAccountTabs: true, walletExpanded: false, emailExpanded: false,
    payoutsWalletLink: false, walletDeepLinks: false, recoveryInSettings: true, closureInSettings: true,
    appealInSettings: true, profileWalletShortcut: true, sessionList: true, connectionsCard: true,
    securityCard: true, activityOuterBorder: true }
)
pure val headingValues = Set("MAKE MONEY SHIPPING OPEN SOURCE.", "SHIP FASTER. WITH CONTRIBUTORS.")
pure val completeHeadingValues = headingValues
pure val animatedTextValues = Set("", "MAKE MONEY SHIP", "MAKE MONEY SHIPPING OPEN SOURCE.")
pure val firstFrameValues = Set("", "MAKE MONEY SHIP")
pure val secondFrameValues = Set("MAKE MONEY SHIP", "MAKE MONEY SHIPPING OPEN SOURCE.")
pure val orderValues = Set(homeOrder, List(ProjectList, SecurityOffers))
pure val clearedProjectsValues = Set(0, 1, 2)
pure val scrollOffsetValues = Set(0, 1, 1000)
```

## Story: Read the Inbox like an email inbox

> As a contributor, maintainer or moderator, I want my Slop notices to read
> like a calm email inbox, so that I can see at a glance what is new, find a
> kind of notice and act on one without scanning a wall of identical rows.

The Inbox lists the notices of the [notice store](../operations/notifications.md)
one compact row each: unread mark, sender (the project, case or account area
the notice is about), subject, a one-line preview of its detail and its age.
Opening a row shows its full detail, the time in UTC, its email word and its
link in place, on every screen width. The rows of a page are not grouped into
threads or by project: the notice store pages by time, 100 notices at a time,
so a thread or project group would split across pages and hide part of its
unread notices, and a notice is one source change, not a reply. Date sections,
kind filters and bundles of neighbouring rows from one sender give the same
overview without reordering anything.

### Each notice kind belongs to one of three Inbox categories

Money (awards, payments, payout holds and exceptions, wallets, paid
human-check updates and the retired trace-licensing notices), Projects (applications, scans, settings, enforcement and
reinstatement) and Reviews (security cases and receipts, Slopbot appeals,
disputes and scam reviews, human-check disputes to decide, reinstatement reviews, and the owner's reminder
that private reports are waiting). That reminder is stored with the settings
kind under a `security-queue:` event key, so the shell marks it as a review
reminder; a recruiting introduction (`recruiting-intro:`) stays a project
notice, since it is about the reader's own work. A kind the Inbox does not
name is a project notice. The filter shows every notice, the unread ones or
one category, and every notice passes exactly one category filter. The chosen
filter holds while the reader turns pages. A row opened while the Unread
filter is shown stays listed until the filter changes, so reading a notice
never pulls it out from under the reader. Under Unread an empty page says the
reader is all caught up only when no notice is unread anywhere; otherwise it
says how many unread notices other pages hold.

```quint
type NoticeCategory = MoneyCategory | ProjectCategory | ReviewCategory
type InboxFilter = AllNotices | UnreadNotices | MoneyNotices | ProjectNotices | ReviewNotices
type InboxRow = { key: str, noticeKind: str, bundle: str, unread: bool, openedHere: bool, awaiting: bool, reviewReminder: bool, atMinute: int }
pure val moneyKinds = Set("award_reserved", "payment_paid", "payout_held", "payout_exception", "wallet_changed",
  "trace_licensing_available", "human_check_update")
pure val reviewKinds = Set("security_case", "security_report_received", "slopbot_appeal_review", "slopbot_appeal_resolved",
  "slopbot_scam_review", "reinstatement_review", "human_check_dispute_review")
pure def noticeCategory(row: InboxRow): NoticeCategory =
  if (row.reviewReminder or reviewKinds.contains(row.noticeKind)) ReviewCategory
  else if (moneyKinds.contains(row.noticeKind)) MoneyCategory
  else ProjectCategory
pure def inboxShows(inboxFilter: InboxFilter, row: InboxRow): bool =
  if (inboxFilter == AllNotices) true
  else if (inboxFilter == UnreadNotices) row.unread or row.openedHere
  else if (inboxFilter == MoneyNotices) noticeCategory(row) == MoneyCategory
  else if (inboxFilter == ReviewNotices) noticeCategory(row) == ReviewCategory
  else noticeCategory(row) == ProjectCategory
pure def shownCount(row: InboxRow, inboxFilter: InboxFilter): int = if (inboxShows(inboxFilter, row)) 1 else 0
pure def lawEveryNoticePassesOneCategoryFilter(row: InboxRow): bool =
  shownCount(row, MoneyNotices) + shownCount(row, ProjectNotices) + shownCount(row, ReviewNotices) == 1
pure def lawUnreadFilterShowsOnlyUnread(row: InboxRow): bool = inboxShows(UnreadNotices, row) iff (row.unread or row.openedHere)
pure def lawAllFilterShowsEveryNotice(row: InboxRow): bool = inboxShows(AllNotices, row)
pure def lawCaseNoticesAreReviews(row: InboxRow): bool =
  (row.noticeKind == "security_case" or row.noticeKind == "security_report_received") implies inboxShows(ReviewNotices, row)
pure def lawReviewReminderIsAReview(row: InboxRow): bool = row.reviewReminder implies inboxShows(ReviewNotices, row)
pure val rowValues = Set(
  { key: "payment-paid:a", noticeKind: "payment_paid", bundle: "a|Payment paid", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 },
  { key: "security-case:b", noticeKind: "security_case", bundle: "Security|Case b", unread: false, openedHere: false, awaiting: true, reviewReminder: false, atMinute: 28998000 },
  { key: "project-revision:c", noticeKind: "project_revision", bundle: "c|Settings changed", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28990000 },
  { key: "slopbot-d", noticeKind: "slopbot_appeal_review", bundle: "Slopbot|Appeal to decide", unread: false, openedHere: true, awaiting: false, reviewReminder: false, atMinute: 28900000 },
  { key: "security-queue:e", noticeKind: "project_revision", bundle: "e|Reports are waiting", unread: true, openedHere: false, awaiting: false, reviewReminder: true, atMinute: 28900000 },
  { key: "slopbot-f", noticeKind: "slopbot_appeal_resolved", bundle: "Slopbot|Appeal resolved", unread: false, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28800000 },
  { key: "unnamed-g", noticeKind: "unnamed_kind", bundle: "g|Notice", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28700000 })
pure val inboxFilterValues = Set(AllNotices, UnreadNotices, MoneyNotices, ProjectNotices, ReviewNotices)
```

### Marking read takes only the unread notices the filter shows

Marking follows the filter: it marks the unread notices the chosen filter
shows on the page, never a hidden one, since a mark cannot be undone. Under
All and Unread the action reads "Mark page read", under a category "Mark
these read", and it is not offered when nothing shown is unread.

```quint
pure def marksWholePage(inboxFilter: InboxFilter): bool = inboxFilter == AllNotices or inboxFilter == UnreadNotices
pure def shownUnreadKeys(rows: List[InboxRow], inboxFilter: InboxFilter): List[str] =
  rows.select(row => inboxShows(inboxFilter, row) and row.unread).listMap(row => row.key)
pure def lawMarkingSkipsHiddenRows(row: InboxRow, inboxFilter: InboxFilter): bool =
  not(inboxShows(inboxFilter, row)) implies shownUnreadKeys(List(row), inboxFilter) == List()
pure def lawMarkingSkipsReadRows(row: InboxRow, inboxFilter: InboxFilter): bool =
  not(row.unread) implies shownUnreadKeys(List(row), inboxFilter) == List()
pure def lawMarkingTakesShownUnreadRows(row: InboxRow, inboxFilter: InboxFilter): bool =
  (inboxShows(inboxFilter, row) and row.unread) implies shownUnreadKeys(List(row), inboxFilter) == List(row.key)
```

### Rows fall into Today, Yesterday, This week and Earlier sections by the reader's calendar day, keeping the store's order

A notice's section counts calendar days, in the reader's own time zone,
between the page's read time and the notice's source time, since "Today"
means the reader's today: the same day (or a source time ahead of the clock)
is Today, one day back Yesterday, two to six days back This week, and
anything older Earlier. The shell gives both times as minutes of the
reader's local clock; the opened notice still shows its exact time in UTC,
as every other Slop timestamp does. Sections appear newest
first, only when the filter leaves a row in them, and keep the order the
store returned inside each section; a filter never reorders rows.

```quint
type DaySection = NoticedToday | NoticedYesterday | NoticedThisWeek | NoticedEarlier
type InboxSection = { day: DaySection, bundles: List[NoticeBundle] }
pure val minutesPerDay = 1440
pure val daySections = List(NoticedToday, NoticedYesterday, NoticedThisWeek, NoticedEarlier)
pure def daysBack(nowMinute: int, atMinute: int): int = nowMinute / minutesPerDay - atMinute / minutesPerDay
pure def daySection(nowMinute: int, atMinute: int): DaySection =
  if (daysBack(nowMinute, atMinute) <= 0) NoticedToday
  else if (daysBack(nowMinute, atMinute) == 1) NoticedYesterday
  else if (daysBack(nowMinute, atMinute) < 7) NoticedThisWeek
  else NoticedEarlier
pure def sectionRank(day: DaySection): int =
  if (day == NoticedToday) 0 else if (day == NoticedYesterday) 1 else if (day == NoticedThisWeek) 2 else 3
pure def sectionRows(rows: List[InboxRow], inboxFilter: InboxFilter, nowMinute: int, day: DaySection): List[InboxRow] =
  rows.select(row => inboxShows(inboxFilter, row) and daySection(nowMinute, row.atMinute) == day)
pure def inboxSections(rows: List[InboxRow], inboxFilter: InboxFilter, nowMinute: int): List[InboxSection] =
  daySections.foldl(List(), (shown, day) =>
    if (sectionRows(rows, inboxFilter, nowMinute, day).length() == 0) shown
    else shown.append({ day: day, bundles: bundleRun(sectionRows(rows, inboxFilter, nowMinute, day)) }))
pure def lawOlderNoticeNeverSitsInANewerSection(nowMinute: int, atMinute: int, earlierMinute: int): bool =
  earlierMinute <= atMinute implies sectionRank(daySection(nowMinute, earlierMinute)) >= sectionRank(daySection(nowMinute, atMinute))
pure def lawSameDayIsToday(nowMinute: int, atMinute: int): bool =
  (atMinute <= nowMinute and nowMinute / minutesPerDay == atMinute / minutesPerDay) implies daySection(nowMinute, atMinute) == NoticedToday
pure def lawFutureNoticeIsToday(nowMinute: int, atMinute: int): bool =
  atMinute >= nowMinute implies daySection(nowMinute, atMinute) == NoticedToday
pure def lawSectionBundlesKeepTheSectionRows(rows: List[InboxRow], inboxFilter: InboxFilter, nowMinute: int, day: DaySection): bool =
  bundleKeys(bundleRun(sectionRows(rows, inboxFilter, nowMinute, day)))
    == sectionRows(rows, inboxFilter, nowMinute, day).listMap(row => row.key)
pure val dayValues = Set(NoticedToday, NoticedYesterday, NoticedThisWeek, NoticedEarlier)
pure val nowMinuteValues = Set(29000000, 29001439)
pure val atMinuteValues = Set(29001440, 29000000, 28999000, 28998000, 28995000, 28990000)
pure val earlierMinuteValues = Set(28999999, 28990000, 28000000)
pure val rowsValues = Set(List(), List(
  { key: "payment-paid:a", noticeKind: "payment_paid", bundle: "a|Payment paid", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 },
  { key: "security-case:b", noticeKind: "security_case", bundle: "Security|Case b", unread: false, openedHere: false, awaiting: true, reviewReminder: false, atMinute: 28998000 },
  { key: "project-revision:c", noticeKind: "project_revision", bundle: "c|Settings changed", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28990000 }),
  List(
  { key: "payout-exception:d", noticeKind: "payout_exception", bundle: "d|Payout held", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 },
  { key: "payout-exception:e", noticeKind: "payout_exception", bundle: "d|Payout held", unread: false, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 },
  { key: "payment-paid:a", noticeKind: "payment_paid", bundle: "a|Payment paid", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28999000 },
  { key: "payout-exception:f", noticeKind: "payout_exception", bundle: "d|Payout held", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 28999000 }),
  List(
  { key: "security-case:b", noticeKind: "security_case", bundle: "Security|Case b", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 },
  { key: "security-case:c", noticeKind: "security_case", bundle: "Security|Case b", unread: false, openedHere: false, awaiting: true, reviewReminder: false, atMinute: 29000000 },
  { key: "security-case:d", noticeKind: "security_case", bundle: "Security|Case b", unread: true, openedHere: false, awaiting: false, reviewReminder: false, atMinute: 29000000 }))
```

### A run of rows from one sender with one subject inside a section reads as one bundle

A project owner's monthly batch reaches the owner as one notice per
contributor, with the same sender and subject (the public Points history has
a median of 20 and up to 86 contributors in one project's month), and a
moderator's Slopbot queue arrives the same way. Consecutive rows of one
section that share a sender and subject collapse into one bundle row that
names how many notices it holds and how many are unread; opening it lists
them. Bundling joins only neighbours inside one section of one page, so it
never reorders, hides or crosses a section or page, and it keeps every
notice and every unread mark. A closed bundle shows a failed or uncertain
email mark when any notice in it has one. Inside an opened bundle each notice
leads with its detail, or with its exact time when it has none, and does not
repeat the sender and subject. Which rows are open is kept by event key, and an
opened bundle stays open while any notice it held is still in it, and closing a
notice inside it leaves the bundle open, so a newer notice, an acknowledgment
or a closed row never closes what the reader opened. A case notice that still awaits
acknowledgment keeps its own row, so a closed bundle never covers its
Acknowledge button.

```quint
type NoticeBundle = { bundle: str, eventKeys: List[str], unread: int, awaiting: bool }
type BundleRun = { closed: List[NoticeBundle], open: NoticeBundle }
pure val noBundle: NoticeBundle = { bundle: "", eventKeys: List(), unread: 0, awaiting: false }
pure def unreadMark(row: InboxRow): int = if (row.unread) 1 else 0
pure def newBundle(row: InboxRow): NoticeBundle =
  { bundle: row.bundle, eventKeys: List(row.key), unread: unreadMark(row), awaiting: row.awaiting }
pure def joinRun(sofar: BundleRun, row: InboxRow): BundleRun =
  if (sofar.open.eventKeys.length() == 0) { ...sofar, open: newBundle(row) }
  else if (sofar.open.bundle == row.bundle and not(sofar.open.awaiting) and not(row.awaiting))
    { ...sofar, open: { ...sofar.open, eventKeys: sofar.open.eventKeys.append(row.key), unread: sofar.open.unread + unreadMark(row) } }
  else { closed: sofar.closed.append(sofar.open), open: newBundle(row) }
pure def bundleRun(rows: List[InboxRow]): List[NoticeBundle] =
  val built = rows.foldl({ closed: List(), open: noBundle }, (sofar, row) => joinRun(sofar, row))
  if (built.open.eventKeys.length() > 0) built.closed.append(built.open) else built.closed
pure def bundleKeys(bundles: List[NoticeBundle]): List[str] = bundles.foldl(List(), (listed, each) => listed.concat(each.eventKeys))
pure def bundleUnread(bundles: List[NoticeBundle]): int = bundles.foldl(0, (unread, each) => unread + each.unread)
pure def rowsUnread(rows: List[InboxRow]): int = rows.foldl(0, (unread, row) => unread + unreadMark(row))
pure def lawBundlesKeepEveryRowInOrder(rows: List[InboxRow]): bool = bundleKeys(bundleRun(rows)) == rows.listMap(row => row.key)
pure def lawBundlesKeepEveryUnreadMark(rows: List[InboxRow]): bool = bundleUnread(bundleRun(rows)) == rowsUnread(rows)
pure def lawNoBundleIsEmpty(rows: List[InboxRow]): bool = bundleRun(rows).every(each => each.eventKeys.length() > 0)
pure def lawAwaitingNoticeStartsItsOwnRow(sofar: BundleRun, row: InboxRow): bool =
  row.awaiting implies joinRun(sofar, row).open == newBundle(row)
pure def lawAwaitingNoticeStandsAlone(rows: List[InboxRow]): bool =
  bundleRun(rows).every(each => each.awaiting implies each.eventKeys.length() == 1)
pure val sofarValues = Set({ closed: List(), open: noBundle }, { closed: List(noBundle),
  open: { bundle: "Security|Case b", eventKeys: List("security-case:a"), unread: 1, awaiting: false } })
```

### A row's age reads as now, minutes or hours for a day and then as its date

Under a minute old, or with a source time ahead of the clock, a row reads
"now"; under an hour, whole minutes; under a day, whole hours; from a day on,
its date on the reader's calendar. Ages count elapsed minutes, whole and
never negative, and they are measured from
the time the page was read, so a row's age changes only when the Inbox reads
again.

```quint
type AgeUnit = AgeNow | AgeMinutes | AgeHours | AgeDate
type NoticeAge = { unit: AgeUnit, count: int }
pure def noticeAge(nowMinute: int, atMinute: int): NoticeAge =
  if (nowMinute - atMinute < 1) { unit: AgeNow, count: 0 }
  else if (nowMinute - atMinute < 60) { unit: AgeMinutes, count: nowMinute - atMinute }
  else if (nowMinute - atMinute < minutesPerDay) { unit: AgeHours, count: (nowMinute - atMinute) / 60 }
  else { unit: AgeDate, count: 0 }
pure def lawAgeIsNeverNegative(nowMinute: int, atMinute: int): bool = noticeAge(nowMinute, atMinute).count >= 0
pure def lawRecentAgeIsWithinADay(nowMinute: int, atMinute: int): bool =
  val age = noticeAge(nowMinute, atMinute)
  (age.unit == AgeMinutes implies age.count >= 1 and age.count < 60) and (age.unit == AgeHours implies age.count >= 1 and age.count < 24)
```

### Opening an unread row marks only that notice read and never acknowledges it

Opening is the email gesture for reading, so it marks the one notice read
with the recipient's [read](../operations/notifications.md) write; opening a
read row writes nothing. A notice with no detail has nothing to open: its row
is its link, and following it marks the notice read first: the mark waits for
any write in progress and takes along the rows opened meanwhile, the link is
followed only while the same account and lifetime still hold, and when the mark
fails the reader stays on the page and sees why. Acknowledgment stays its own action, shown on the row itself while a case
notice awaits it, and an acknowledged case notice keeps its acknowledgment mark
on the row. A row's accessible name is its unread state, sender, subject, a
failed or uncertain email mark, acknowledgment and age; a case notice adds its
revision, and inside a bundle a row adds the detail or exact time that leads it
and its place in the bundle, so no two rows share a name. Its preview only
describes it, and a bundle, whose name already counts its notices, has no
description. A write, or the read after it, that fails in
transport keeps the page shown and says what was not saved above the list;
only a confirmed sign-out or account change clears the page.

```quint
pure def readOnOpen(row: InboxRow): List[str] = if (row.unread) List(row.key) else List()
pure def lawOpeningMarksOnlyThatNotice(row: InboxRow): bool =
  readOnOpen(row) == List() or readOnOpen(row) == List(row.key)
pure def lawOpeningAReadRowWritesNothing(row: InboxRow): bool = not(row.unread) implies readOnOpen(row) == List()
pure def lawOpeningAnUnreadRowReadsIt(row: InboxRow): bool = row.unread implies readOnOpen(row) == List(row.key)
```

## Story: Complete project setup with explicit independent readiness

### Setup presents Project, Rewards and Review with both skill previews

The repository step offers the user's public-repository picker and URL entry
for another public repository, then loads the selected repository facts.
Project setup previews the public page and both generated skills. Rewards
presents the approved monthly pool or private-bounty choice and its terms;
it never adds a second review pool for a new project. A monthly pool also
offers "Promise this amount on the honor system" ([projections](./projections.md),
`promiseWarning`): setup and settings start it unchecked, and a project
saved without it reads unchecked; it can be checked only with a positive
amount, and a checked promise can always be unchecked; leaving the monthly
pool clears it. The review shows "Honor system (not vaulted or guaranteed)"
in place of "Pledge", and settings list an "Honor-system promise" On/Off
change (development `src/ProjectProposalPage.tsx` at `67fd54fd4`). Existing historical
review commitments retain their terms. A custom image falls back to the
GitHub owner avatar and never uses a social-preview image.

Review also offers the submission fee, wanted issues and the private report
deposit, each starting checked for a new project, while Slopbot's automatic
closure consent starts unchecked and a project saved without it reads
unchecked ([closure consent](../backend/closureConsent.md),
`defaultNewDraft`; the owner's decision of 13 November 2026 overrides
development's checked default). A listing that is only a security program
takes no contributions, so it publishes no closure consent, submission fee
or wanted issues, and keeps the report deposit. Settings add the intake cap,
empty (off) or a whole number from 1 to 500 ([intake cap](../backend/intakeCap.md)),
and, for a monthly pool, the maintainer share, empty or a whole percent from
0 to 30, where 0 is none ([maintainer share](../settlement/maintainerShare.md)).
An invalid entry shows its error, blocks Publish and keeps the published
value until it is corrected. Each changed row says what publishing it does:
the vault, the monthly amount and the maintainer share take effect next
month; the Slopbot settings, the report deposit, the image, headline,
description and integration branch are live at once; any other change is
live for a cleared project and otherwise needs a rescan. An integration
branch change is refused beside any other change except the contribution
section, its guide, scope and skill rules ("Save the other settings before changing the integration branch.")
(development `src/ProjectProposalPage.tsx:187–220,1657–1676,2463–2510,2990–3020,3182–3198,3600–3615`
at `8660a6121`).

```quint
import closureConsent as CC from "../backend/closureConsent"
import intakeCap as IC from "../backend/intakeCap"
import maintainerShare as MS from "../settlement/maintainerShare"
type SetupPresentation = { projectStep: bool, rewardsStep: bool, reviewStep: bool,
  publicRepositoryPicker: bool, repositoryUrlEntry: bool, selectedFactsLoaded: bool,
  publicPreview: bool, contributorSkillPreview: bool, reviewerSkillPreview: bool,
  monthlyPoolChoice: bool, privateBountyChoice: bool, secondReviewPool: bool,
  grossAwardVisible: bool, researcherShareVisible: bool, slopShareVisible: bool,
  privateReportTermsVisible: bool, honorSystemOption: bool }
pure val honorSystemDefault = false
pure def honorSystemEditable(amountPositive: bool, checked: bool): bool = amountPositive or checked
pure def honorSystemKept(monthlyPool: bool, checked: bool): bool = monthlyPool and checked
pure def lawHonorSystemStartsOff(monthlyPool: bool): bool = not(honorSystemKept(monthlyPool, honorSystemDefault))
pure def lawCheckedPromiseCanAlwaysBeWithdrawn(amountPositive: bool): bool = honorSystemEditable(amountPositive, true)
pure def lawLeavingTheMonthlyPoolClearsThePromise(checked: bool): bool = not(honorSystemKept(false, checked))
pure def acceptedSetupPresentation(view: SetupPresentation): bool =
  view.projectStep and view.rewardsStep and view.reviewStep and view.publicRepositoryPicker and
  view.repositoryUrlEntry and view.selectedFactsLoaded and view.publicPreview and
  view.contributorSkillPreview and view.reviewerSkillPreview and view.monthlyPoolChoice and
  view.privateBountyChoice and not(view.secondReviewPool) and view.grossAwardVisible and
  view.researcherShareVisible and view.slopShareVisible and view.privateReportTermsVisible and view.honorSystemOption
pure def projectImage(customImage: str, ownerAvatar: str): str =
  if (customImage != "") customImage else ownerAvatar
pure def lawImageFallback(ownerAvatar: str): bool = projectImage("", ownerAvatar) == ownerAvatar
pure def lawNoSecondReviewPool(view: SetupPresentation): bool = acceptedSetupPresentation(view) implies not(view.secondReviewPool)
type ListingChoices = { closureConsent: bool, submissionFee: bool, wantedIssues: bool, reportDeposit: bool }
type SettingEntry = EntryEmpty | EntryWhole({ whole: int }) | EntryInvalid
type SettingField = VaultField | MonthlyField | MaintainerShareField | SlopbotField | ReportDepositField | ImageField
  | HeadlineField | DescriptionField | IntegrationBranchField | ContributionGuideField | OtherField
type SettingEffect = LiveNow | NextMonth | NeedsRescan
pure val submissionFeeDefault = true
pure val wantedIssuesDefault = true
pure val reportDepositDefault = true
pure val newChoices: ListingChoices = { closureConsent: CC::defaultNewDraft, submissionFee: submissionFeeDefault,
  wantedIssues: wantedIssuesDefault, reportDeposit: reportDepositDefault }
pure val branchConflictText = "Save the other settings before changing the integration branch."
pure def publishedChoices(bountyOnly: bool, choices: ListingChoices): ListingChoices =
  val consent = CC::consents(CC::newProjectConsent(if (bountyOnly) CC::BountyOnly else CC::OrdinarySetup, choices.closureConsent))
  if (bountyOnly) { closureConsent: consent, submissionFee: false, wantedIssues: false, reportDeposit: choices.reportDeposit }
  else { ...choices, closureConsent: consent }
pure def intakeCapEntryValid(entry: SettingEntry): bool =
  match entry { | EntryEmpty => true | EntryWhole(e) => e.whole >= IC::minCap and e.whole <= IC::maxCap | _ => false }
pure def shareEntryValid(entry: SettingEntry): bool =
  match entry { | EntryEmpty => true | EntryWhole(e) => e.whole >= 0 and e.whole * 100 <= MS::maxShareBasisPoints | _ => false }
pure def entryNumber(entry: SettingEntry): int = match entry { | EntryWhole(e) => e.whole | _ => 0 }
pure def entryOrPublished(valid: bool, entered: int, published: int): int = if (valid) entered else published
pure def lawShareEntryAtMostThirtyPercent(entry: SettingEntry): bool =
  shareEntryValid(entry) implies entryNumber(entry) * 100 <= MS::maxShareBasisPoints
pure def lawIntakeCapEntryWithinLimits(entry: SettingEntry): bool =
  (intakeCapEntryValid(entry) and entry != EntryEmpty) implies (entryNumber(entry) >= IC::minCap and entryNumber(entry) <= IC::maxCap)
pure def changeEffect(settingField: SettingField, cleared: bool): SettingEffect =
  if (settingField == VaultField or settingField == MonthlyField or settingField == MaintainerShareField) NextMonth
  else if (settingField == SlopbotField or settingField == ReportDepositField or settingField == ImageField or settingField == HeadlineField
    or settingField == DescriptionField or settingField == IntegrationBranchField or cleared) LiveNow
  else NeedsRescan
pure def branchChangeAllowed(branchChanged: bool, others: List[SettingField]): bool =
  not(branchChanged) or others.every(f => f == ContributionGuideField)
pure def lawNewSettingsStartOn(bountyOnly: bool): bool =
  newChoices.submissionFee and newChoices.wantedIssues and newChoices.reportDeposit and not(newChoices.closureConsent)
    and publishedChoices(bountyOnly, newChoices).reportDeposit
pure def lawBountyOnlyTakesNoFee(choices: ListingChoices): bool =
  val listed = publishedChoices(true, choices)
  not(listed.closureConsent) and not(listed.submissionFee) and not(listed.wantedIssues)
    and listed.reportDeposit == choices.reportDeposit
pure def lawInvalidEntryKeepsPublished(entered: int, published: int): bool = entryOrPublished(false, entered, published) == published
pure def lawBranchChangeStandsAlone(others: List[SettingField]): bool =
  branchChangeAllowed(true, others) iff others.every(f => f == ContributionGuideField)
pure def lawShareChangesNextMonth(cleared: bool): bool = changeEffect(MaintainerShareField, cleared) == NextMonth
pure val choicesValues = Set(newChoices, { closureConsent: true, submissionFee: false, wantedIssues: true, reportDeposit: false })
pure val entryValues = Set(EntryEmpty, EntryInvalid, EntryWhole({ whole: 0 }), EntryWhole({ whole: 30 }), EntryWhole({ whole: 31 }),
  EntryWhole({ whole: 500 }), EntryWhole({ whole: 501 }))
pure val othersValues = Set(List(), List(ContributionGuideField), List(ContributionGuideField, HeadlineField))
pure val enteredValues = Set(0, 20)
pure val publishedValues = Set(10)
```

### Setup readiness shows authority, Slopbot, security and funding separately

A single summary shows each result and its next action. Funding is optional
for project activation. Unavailable or incomplete authority, installation or
security evidence cannot be presented as ready. Required project fields and
license evidence are checked by the backend's setup rules before publication.

```quint
type SetupStatus = SetupMissing | SetupChecking | SetupReady | SetupRefused | SetupUnavailable
type SetupAction = ResolveAuthority | InstallSlopbot | ResolveSecurity | ReviewAndPublish
type SetupSummary = { authority: SetupStatus, slopbot: SetupStatus, security: SetupStatus, funding: SetupStatus }
pure def setupNextAction(summary: SetupSummary): SetupAction =
  if (summary.authority != SetupReady) ResolveAuthority
  else if (summary.slopbot != SetupReady) InstallSlopbot
  else if (summary.security != SetupReady) ResolveSecurity
  else ReviewAndPublish
pure def lawFundingDoesNotBlockSetup(summary: SetupSummary): bool =
  summary.authority == SetupReady and summary.slopbot == SetupReady and summary.security == SetupReady
    implies setupNextAction(summary) == ReviewAndPublish
pure def lawMissingAuthorityRefusesReady(summary: SetupSummary): bool =
  summary.authority != SetupReady implies setupNextAction(summary) == ResolveAuthority
pure val summaryValues = Set(
  { authority: SetupReady, slopbot: SetupReady, security: SetupReady, funding: SetupMissing },
  { authority: SetupReady, slopbot: SetupReady, security: SetupReady, funding: SetupReady },
  { authority: SetupUnavailable, slopbot: SetupReady, security: SetupReady, funding: SetupReady },
  { authority: SetupReady, slopbot: SetupMissing, security: SetupReady, funding: SetupReady },
  { authority: SetupReady, slopbot: SetupReady, security: SetupRefused, funding: SetupReady }
)
pure val viewValues = Set(
  { projectStep: true, rewardsStep: true, reviewStep: true, publicRepositoryPicker: true,
    repositoryUrlEntry: true, selectedFactsLoaded: true, publicPreview: true,
    contributorSkillPreview: true, reviewerSkillPreview: true, monthlyPoolChoice: true,
    privateBountyChoice: true, secondReviewPool: false, grossAwardVisible: true,
    researcherShareVisible: true, slopShareVisible: true, privateReportTermsVisible: true, honorSystemOption: true }
)
pure val customImageValues = Set("", "custom-image")
pure val ownerAvatarValues = Set("owner-avatar")
```

## Story: Use the approved page-view beacon without exposing private navigation

### Only production slop.cash loads the approved first-party Cloudflare beacon

PRD section 9 approves Cloudflare Web Analytics solely for path and referring-site
page views. The production Pages Function adds that same beacon where automatic
injection is unavailable. Staging, local development and tests never load it.
It uses neither cookies nor local storage and sends no query strings. Transport
stays on the site's own origin. Private Inbox, case and administration query
parameters cannot enter the payload. No other third-party script or analytics
provider is authorized by this contract.

```quint
type SiteEnvironment = Production | Staging | Local | Test
type BeaconEvidence = { cloudflareWebAnalytics: bool, sameOrigin: bool,
  cookies: bool, localStorage: bool, queryStrings: bool, pathAndReferringSiteOnly: bool }
pure def analyticsMayLoad(environment: SiteEnvironment, host: str, evidence: BeaconEvidence): bool =
  environment == Production and host == "slop.cash" and evidence.cloudflareWebAnalytics and
  evidence.sameOrigin and not(evidence.cookies) and not(evidence.localStorage) and
  not(evidence.queryStrings) and evidence.pathAndReferringSiteOnly
pure def lawNonproductionHasNoBeacon(environment: SiteEnvironment, host: str, evidence: BeaconEvidence): bool =
  environment != Production implies not(analyticsMayLoad(environment, host, evidence))
pure def lawBeaconRequiresPrivateNavigationOmitted(environment: SiteEnvironment, host: str, evidence: BeaconEvidence): bool =
  analyticsMayLoad(environment, host, evidence) implies host == "slop.cash" and
    not(evidence.cookies) and not(evidence.localStorage) and not(evidence.queryStrings) and
    evidence.sameOrigin and evidence.pathAndReferringSiteOnly
```

### A blocked or failed beacon cannot block the page or its actions

Analytics is an optional independent side effect. No data load, private action,
contribution, report, consent or payment state depends on its completion.

```quint
type BeaconStatus = BeaconNotRequested | BeaconLoading | BeaconBlocked | BeaconFailed | BeaconComplete
pure def pageMayProceed(beacon: BeaconStatus): bool = true
pure def lawBeaconNeverBlocksPage(beacon: BeaconStatus): bool = pageMayProceed(beacon)
pure val hostValues = Set("slop.cash", "slop.tech", "localhost", "staging.slop.cash")
pure val evidenceValues = Set(
  { cloudflareWebAnalytics: true, sameOrigin: true, cookies: false, localStorage: false,
    queryStrings: false, pathAndReferringSiteOnly: true },
  { cloudflareWebAnalytics: false, sameOrigin: false, cookies: true, localStorage: true,
    queryStrings: true, pathAndReferringSiteOnly: false }
)
```

## Story: Read token tickers without mistaking them for a dollar valuation

### Project tokens have one dollar prefix while native and approved stablecoin tickers have none

PRD section 6 changes displayed ticker notation only. Asset classification
comes from the verified registry and token identity, never from a symbol's
spelling. The adapter decodes the canonical stored symbol into its count of
leading dollar signs and its remaining Unicode characters. It verifies that
this is an exact decomposition, each list entry is one character, and the body
is nonempty and no longer starts with a dollar sign. The model uses this decoded
representation because the supported Quint subset does not split strings.
Rendering joins the returned prefix and body characters; it never writes them
back to the canonical symbol. Invalid decoding produces no ticker.

```quint
type TickerKind = NativeCoin | ApprovedStablecoin | ProjectToken
type DecodedTicker = { canonicalSymbol: str, leadingDollars: int, body: List[str] }
type TickerView = { available: bool, canonicalSymbol: str, prefixDollars: int, body: List[str], usdValuation: bool }
pure def validTicker(symbol: DecodedTicker): bool = symbol.canonicalSymbol != "" and
  symbol.leadingDollars >= 0 and symbol.body.length() > 0 and
  symbol.body.nthOr(0, "") != "$" and symbol.body.every(character => character != "")
pure def displayTicker(kind: TickerKind, symbol: DecodedTicker): TickerView = {
  available: validTicker(symbol), canonicalSymbol: symbol.canonicalSymbol,
  prefixDollars: if (validTicker(symbol) and kind == ProjectToken) 1 else 0,
  body: if (validTicker(symbol)) symbol.body else List(), usdValuation: false
}
pure def lawProjectTokenHasOnePrefix(symbol: DecodedTicker): bool =
  validTicker(symbol) implies displayTicker(ProjectToken, symbol).available and
    displayTicker(ProjectToken, symbol).prefixDollars == 1 and
    displayTicker(ProjectToken, symbol).body.nthOr(0, "") != "$"
pure def lawNativeAndStablecoinHaveNoPrefix(kind: TickerKind, symbol: DecodedTicker): bool =
  (kind == NativeCoin or kind == ApprovedStablecoin) implies displayTicker(kind, symbol).prefixDollars == 0
pure def lawCanonicalTickerIsUnchanged(kind: TickerKind, symbol: DecodedTicker): bool =
  displayTicker(kind, symbol).canonicalSymbol == symbol.canonicalSymbol and
    (validTicker(symbol) implies displayTicker(kind, symbol).body == symbol.body)
pure def lawTickerIsNotUsdValuation(kind: TickerKind, symbol: DecodedTicker): bool =
  not(displayTicker(kind, symbol).usdValuation)
pure def lawInvalidTickerIsUnavailable(kind: TickerKind, symbol: DecodedTicker): bool =
  not(validTicker(symbol)) implies not(displayTicker(kind, symbol).available) and
    displayTicker(kind, symbol).prefixDollars == 0 and displayTicker(kind, symbol).body.length() == 0
pure val symbolValues = Set(
  { canonicalSymbol: "CREDIT", leadingDollars: 0, body: List("C", "R", "E", "D", "I", "T") },
  { canonicalSymbol: "$$EPYH", leadingDollars: 2, body: List("E", "P", "Y", "H") },
  { canonicalSymbol: "SOL", leadingDollars: 0, body: List("S", "O", "L") },
  { canonicalSymbol: "ETH", leadingDollars: 0, body: List("E", "T", "H") },
  { canonicalSymbol: "USDC", leadingDollars: 0, body: List("U", "S", "D", "C") },
  { canonicalSymbol: "USDG", leadingDollars: 0, body: List("U", "S", "D", "G") },
  { canonicalSymbol: "", leadingDollars: 0, body: List() },
  { canonicalSymbol: "$$", leadingDollars: 1, body: List("$") }
)
```

Ticker notation does not alter integer amounts, asset identity, reward terms,
or the existing formatting of dollar-denominated amounts. A prefix does not
supply an exchange rate or a USD equivalent.

## Story: Read exact amounts in their own asset

> As a contributor, sponsor or project owner, I want every amount shown
> exactly as the base units it records, in its asset's decimals, so that
> what I read is what is owed or paid.

### Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros

An amount is canonical integer base units and its asset's decimals, from 0 to
36 (six when the registry names no asset). The text is the whole part with
comma groups of three digits, then, when the remainder is not zero, a point
and the remainder padded to the decimals with its trailing zeros removed. The
formatter works on big integers and never on floating point; its reverse
parses whole and fraction digits and refuses more fraction digits than the
asset has. The model below states the same arithmetic over integers;
the hand-written formatter carries it as a `//@` contract on its round trip.
Grouping is a rendering of the whole part. Project cards may abbreviate a
token pool or a bounty amount in compact notation (at most two fraction
digits); a page where an amount is reviewed, signed or paid always shows the
exact text.

```quint
type ShownAmount = { whole: int, fraction: int, fractionDigits: int }
pure val decimalPlaces = List(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36)
pure def tenTo(power: int): int = decimalPlaces.foldl(1, (product, place) => if (place < power) product * 10 else product)
pure def validDecimals(decimals: int): bool = decimals >= 0 and decimals <= 36
pure def scaledDown(n: int, power: int): int = if (tenTo(power) > 0) n / tenTo(power) else 0
pure def belowScale(n: int, power: int): int = if (tenTo(power) > 0) n % tenTo(power) else 0
pure def trailingZeros(remainder: int, decimals: int): int =
  if (remainder == 0) decimals
  else decimalPlaces.foldl(0, (zeros, place) =>
    if (place <= decimals and belowScale(remainder, place) == 0) place else zeros)
pure def showAmount(units: int, decimals: int): ShownAmount =
  val remainder = belowScale(units, decimals)
  val zeros = trailingZeros(remainder, decimals)
  { whole: scaledDown(units, decimals), fraction: scaledDown(remainder, zeros), fractionDigits: decimals - zeros }
pure def lawShownAmountRoundTrips(units: int, decimals: int): bool =
  (units >= 0 and validDecimals(decimals)) implies
    showAmount(units, decimals).whole * tenTo(decimals) +
      showAmount(units, decimals).fraction * tenTo(decimals - showAmount(units, decimals).fractionDigits) == units
pure def lawNoTrailingFractionZero(units: int, decimals: int): bool =
  (units >= 0 and validDecimals(decimals) and showAmount(units, decimals).fractionDigits > 0)
    implies showAmount(units, decimals).fraction % 10 != 0
pure def lawWholeAmountHasNoFraction(units: int, decimals: int): bool =
  (units >= 0 and validDecimals(decimals) and belowScale(units, decimals) == 0)
    implies showAmount(units, decimals).fractionDigits == 0
pure val unitsValues = Set(0, 1, 10, 1500000, 1234567, 100000000)
pure val decimalsValues = Set(0, 2, 6)
```

## Story: See the site under the name it was reached by

> As a visitor who came through slop.tech, I want the site to name slop.tech
> wherever it names its own domain.

### The wordmark and footer domain follow the serving host

The shell lowercases the host name and removes one trailing dot. `slop.tech`
and `www.slop.tech` are shown as slop.tech; every other host, including
staging and local hosts, as slop.cash. The production Pages Function applies
the same choice to the social metadata of each HTML response (canonical
origin, site name and `og-slop-tech.png` or `og-slop-cash.png`), adds
`no-transform` to its cache control and varies on the host; that code is
carried byte for byte.

```quint
type PublicDomain = SlopCash | SlopTech
pure def publicDomain(normalizedHost: str): PublicDomain =
  if (normalizedHost == "slop.tech" or normalizedHost == "www.slop.tech") SlopTech else SlopCash
pure def lawOnlyTechHostsShowTech(normalizedHost: str): bool =
  publicDomain(normalizedHost) == SlopTech iff Set("slop.tech", "www.slop.tech").contains(normalizedHost)
pure val normalizedHostValues = Set("slop.cash", "slop.tech", "www.slop.tech", "localhost", "staging.slop.cash")
```

## Story: Hand the contribution prompt to an agent

> As a contributor, I want to open the prompt in the agent I use, or copy it
> for any other agent.

### Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt

Beside the prompt and its Copy button ("Copy", "Copied", or "Select text" when
the clipboard refuses), "Open in" offers desktop agent shortcuts aligned with
`lalalune/agent-deeplinks`: Claude Code, Codex, Cursor, Antigravity, OpenClaw,
Hermes Agent, GitHub Copilot, Grok Bot, Meta Muse and OpenCode. Claude Code,
Codex, Cursor (double-encoded to preserve literal `+` and percent escapes),
Antigravity, OpenClaw (up to its 240-grapheme limit, falling back to its
dashboard launch), GitHub Copilot and Grok Bot open their native desktop app
schemes with the prompt in the same tab. Hermes Agent opens its confirmed
desktop skill install (`hermes://skill/install`) for the page's skill address
in the same tab: on Home the selected journey's (`/contribute/SKILL.md` or
`/maintain/SKILL.md`, below), on a cleared project page that project's
`/projects/<slug>/SKILL.md`, and on uncleared project and security bounty pages
this site's `/SKILL.md`. Meta Muse opens its desktop Universal Link handoff
(`https://agent.meta.ai/chat`) in a new tab without a referrer, and OpenCode
launches its desktop app (`opencode://`) in the same tab; neither carries a
prompt parameter. Opening any shortcut also copies the prompt to the clipboard.
Any provider, model and agent client may participate, so the list is never
exclusive: the generic prompt and copy stay available whatever the list holds.

```quint
type AgentTarget = DesktopHandoff | AppScheme
type AgentPayload = PromptPayload | SkillPayload | LaunchOnly
type AgentShortcut = { agent: str, target: AgentTarget, payload: AgentPayload }
pure val agentShortcuts = List(
  { agent: "Claude Code", target: AppScheme, payload: PromptPayload },
  { agent: "Codex", target: AppScheme, payload: PromptPayload },
  { agent: "Cursor", target: AppScheme, payload: PromptPayload },
  { agent: "Antigravity", target: AppScheme, payload: PromptPayload },
  { agent: "OpenClaw", target: AppScheme, payload: PromptPayload },
  { agent: "Hermes Agent", target: AppScheme, payload: SkillPayload },
  { agent: "GitHub Copilot", target: AppScheme, payload: PromptPayload },
  { agent: "Grok Bot", target: AppScheme, payload: PromptPayload },
  { agent: "Meta Muse", target: DesktopHandoff, payload: LaunchOnly },
  { agent: "OpenCode", target: AppScheme, payload: LaunchOnly })
pure val siteSkillPath = "/SKILL.md"
pure def shortcutSkillPath(onHome: bool, journey: HomeAudience, projectSkillPath: str): str =
  if (onHome) skillPath(journey) else if (projectSkillPath != "") projectSkillPath else siteSkillPath
pure def opensNewTab(shortcut: AgentShortcut): bool = shortcut.target == DesktopHandoff
pure def openingCopiesPrompt(shortcut: AgentShortcut): bool = true
pure def genericPromptAvailable(shortcuts: List[AgentShortcut]): bool = true
pure def lawOpeningAnyShortcutCopies(shortcut: AgentShortcut): bool = openingCopiesPrompt(shortcut)
pure def lawShortcutsNeverReplaceGenericSetup(shortcuts: List[AgentShortcut]): bool = genericPromptAvailable(shortcuts)
pure def lawOnlyDesktopHandoffsOpenNewTabs(shortcut: AgentShortcut): bool = opensNewTab(shortcut) iff shortcut.target == DesktopHandoff
pure val shortcutValues = Set(
  { agent: "Claude Code", target: AppScheme, payload: PromptPayload },
  { agent: "Hermes Agent", target: AppScheme, payload: SkillPayload },
  { agent: "Meta Muse", target: DesktopHandoff, payload: LaunchOnly })
pure val shortcutsValues = Set(List(), agentShortcuts)
```

## Story: Choose the contributor or maintainer journey on Home

> As a visitor, I want to say whether I contribute or maintain, so that the
> heading, the prompt and every agent shortcut lead to the right skill.

### Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together

The journey comes from the `audience` query parameter alone: "maintainer" is
the Maintainer journey, and an absent or any other value is the Contributor
journey. The switch (a group labelled "Choose your Slop journey" of two
pressed-state buttons, "Contributor" and "Maintainer") pushes one history
entry, dropping forward entries, that sets `audience=maintainer` or removes
the parameter, keeping every other query parameter and the fragment; it
stores nothing. Choosing the journey already shown does nothing. The
heading (`campaignOf`), the prompt ("Read <origin><skill path> and follow
it.", under "Paste into your agent.") and every agent shortcut's skill
address derive from the journey alone, so back, forward and reload restore
all three together. A change resets the copy feedback, discards a pending
copy result of the old prompt and restarts the campaign. The direct "Add a
project" route and the shared sections stay (development `src/App.tsx`
`HomePage`, `formal/models/ui/ui_home_audience.qnt` and
`tests/e2e/home-audience.spec.ts` at `67fd54fd4`).

```quint
type HomeAudience = Contributor | Maintainer
type CopyFeedback = CopyIdle | CopyCopied | CopySelectText
pure val maintainerQuery = "maintainer"
pure def audienceOf(query: str): HomeAudience = if (query == maintainerQuery) Maintainer else Contributor
pure def audienceQuery(journey: HomeAudience): str = if (journey == Maintainer) maintainerQuery else ""
pure def skillPath(journey: HomeAudience): str = if (journey == Maintainer) "/maintain/SKILL.md" else "/contribute/SKILL.md"
pure def audienceChanges(shown: HomeAudience, chosen: HomeAudience): bool = shown != chosen
pure def feedbackAfterChoice(shown: HomeAudience, chosen: HomeAudience, feedback: CopyFeedback): CopyFeedback =
  if (audienceChanges(shown, chosen)) CopyIdle else feedback
pure def lawPromptAndLauncherFollowTheAudience(query: str): bool =
  skillPath(audienceOf(query)) == skillPath(audienceOf(audienceQuery(audienceOf(query))))
    and campaignOf(audienceOf(query)) == campaignOf(audienceOf(audienceQuery(audienceOf(query))))
pure def lawUnknownAudienceIsContributor(query: str): bool = query != maintainerQuery implies audienceOf(query) == Contributor
pure def lawSwitchResetsFeedback(shown: HomeAudience, chosen: HomeAudience, feedback: CopyFeedback): bool =
  shown != chosen implies feedbackAfterChoice(shown, chosen, feedback) == CopyIdle
pure def lawChoosingTheShownJourneyDoesNothing(shown: HomeAudience, feedback: CopyFeedback): bool =
  feedbackAfterChoice(shown, shown, feedback) == feedback
pure val queryValues = Set("", "maintainer", "contributor", "invalid")
```

## Story: See who is contributing now on Home

> As a visitor, I want Home to show the top contributors while their
> standings are kept up to date, and nothing at all when they are not, so an
> old ranking is never presented as the current one (owner decision,
> 6 December 2026).

### Home shows the top ten public contributors only while the standings were collected within the last 36 hours

Home reads the published Points summary (`/data/points-summary.json`): the
lifetime total of each contributor and `collectedThrough`, the newest end of
the collected coverage. `collectedThrough` advances only when a new
collection is published. The summary's `generatedAt` is not used, because
every journal build re-stamps it even when nothing new was collected. The
shell parses `collectedThrough` as an exact UTC time. A summary whose
`collectedThrough` is null, or is a time that does not parse, has no known
collection. A summary without `collectedThrough`, or whose totals or logins
do not parse, is an invalid read. The section shows only
when the read is current, its collection is known and under 36 hours old by
the page's clock, and at least one contributor remains once the
[owner accounts are left out](./projections.md#a-public-ranking-leaves-out-the-owner-accounts-and-ranks-everyone-else-among-themselves).
The clock is read once when the page opens. A collection up to five minutes
ahead of that clock counts as just made. A collection is about 12 hours old
by the time it is live and stays up while the next one, as long again, runs,
so 36 hours leaves room for a slow one. Otherwise (loading, failed, invalid, empty, stale, no
known collection, too old or too far ahead) Home renders nothing for it: no
heading, placeholder, empty table or retry.

The section, titled "Top contributors", lists the first ten public
standings by lifetime Points with
[equal ranks for equal totals](./projections.md#monthly-and-lifetime-standings-sum-the-same-accepted-work-history).
It says "Updated N min ago" while the collection is under an hour old and
"Updated N h ago" from an hour, both rounded down, and links to all
contributors at `/points`.

```quint
type UpdatedAgo = MinutesAgo({ minutes: int }) | HoursAgo({ hours: int })
type HomeStandingsView = StandingsHidden | StandingsShown({ updated: UpdatedAgo })
type CollectedThrough = CollectionUnknown | CollectedAt({ atMs: int })
pure val homeStandingsTop = 10
pure val standingsFreshMs = 129600000
pure val standingsClockSkewMs = 300000
pure def updatedAgo(ageMs: int): UpdatedAgo =
  if (ageMs < 3600000) MinutesAgo({ minutes: if (ageMs < 0) 0 else ageMs / 60000 }) else HoursAgo({ hours: ageMs / 3600000 })
pure def standingsFresh(collectedAtMs: int, nowMs: int): bool =
  collectedAtMs - nowMs <= standingsClockSkewMs and nowMs - collectedAtMs < standingsFreshMs
pure def homeStandingsView(status: R::ReadStatus, collected: CollectedThrough, nowMs: int, publicContributors: int): HomeStandingsView =
  match collected {
    | CollectedAt(c) =>
      if (status == R::Current and publicContributors > 0 and standingsFresh(c.atMs, nowMs))
        StandingsShown({ updated: updatedAgo(nowMs - c.atMs) })
      else StandingsHidden
    | CollectionUnknown => StandingsHidden
  }
pure def standingsShown(standings: HomeStandingsView): bool = match standings { | StandingsShown(_) => true | _ => false }
pure def lawOldStandingsAreHidden(status: R::ReadStatus, collectedAtMs: int, nowMs: int, publicContributors: int): bool =
  nowMs - collectedAtMs >= standingsFreshMs
    implies not(standingsShown(homeStandingsView(status, CollectedAt({ atMs: collectedAtMs }), nowMs, publicContributors)))
pure def lawFutureCollectionIsHidden(status: R::ReadStatus, collectedAtMs: int, nowMs: int, publicContributors: int): bool =
  collectedAtMs - nowMs > standingsClockSkewMs
    implies not(standingsShown(homeStandingsView(status, CollectedAt({ atMs: collectedAtMs }), nowMs, publicContributors)))
pure def lawUnknownCollectionHidesTheSection(status: R::ReadStatus, nowMs: int, publicContributors: int): bool =
  not(standingsShown(homeStandingsView(status, CollectionUnknown, nowMs, publicContributors)))
pure def lawOnlyACurrentReadIsShown(status: R::ReadStatus, collected: CollectedThrough, nowMs: int, publicContributors: int): bool =
  status != R::Current implies not(standingsShown(homeStandingsView(status, collected, nowMs, publicContributors)))
pure def lawNoPublicContributorHidesTheSection(status: R::ReadStatus, collected: CollectedThrough, nowMs: int): bool =
  not(standingsShown(homeStandingsView(status, collected, nowMs, 0)))
pure def lawFreshCurrentStandingsAreShown(collectedAtMs: int, nowMs: int, publicContributors: int): bool =
  (publicContributors > 0 and collectedAtMs <= nowMs and nowMs - collectedAtMs < standingsFreshMs)
    implies standingsShown(homeStandingsView(R::Current, CollectedAt({ atMs: collectedAtMs }), nowMs, publicContributors))
pure def lawShownAgeStaysUnderTheLimit(ageMs: int): bool =
  val updated = updatedAgo(ageMs)
  ageMs < standingsFreshMs implies (match updated { | HoursAgo(h) => h.hours < 36 | MinutesAgo(m) => m.minutes < 60 })
pure val statusValues = Set(R::Current, R::Stale, R::Loading, R::Failed, R::Invalid, R::Empty)
pure val collectedValues = Set(CollectionUnknown, CollectedAt({ atMs: 0 }), CollectedAt({ atMs: 129000000 }), CollectedAt({ atMs: 129900000 }))
pure val collectedAtMsValues = Set(0, 1000000, 129000000, 129600000, 129900000, 129900001, 130200000)
pure val nowMsValues = Set(0, 129600000, 129600001)
pure val publicContributorsValues = Set(0, 1, 12)
pure val ageMsValues = Set(-300000, 0, 59999, 3599999, 3600000, 86400000, 129599999)
```
