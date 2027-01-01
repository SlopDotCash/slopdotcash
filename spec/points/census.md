# Source census

PRD section 7 retains every open issue and PR in snapshots for source-count
integrity, publishes a deterministic selection decision for each item and
advertises only bounded, unblocked work. Paused projects are not collected,
and legacy projects are never collected or scored. Missing data is never
presented as an empty successful census. A complete census is ready for
publication; the [exact-prefix publication](./publication.md) machine alone
publishes it.

This machine collects one repository's GitHub inventory for one snapshot. It
follows `scripts/generate-leaderboard.ts`, `src/lib/github-census.ts` and the
legacy `github_census`, `ingestion_retry` and `ui_score_selection` models.
GitHub returns pages by cursor with a `totalCount` and a next cursor. The
GitHub read adapter supplies each page as read, with immutable node IDs.
The project view comes from the D1 registry ([projects](../backend/projects.md))
at collection time. The collector asks with the operator key and so reads every
registered project, whether or not it is
[on Slop](../backend/listing.md#story-show-only-projects-that-pay); an answer
marked `partial` stops the run, so an unfunded month never looks like a removed
project. The rolling 35-day ledger window is owned by the
[ledger window](./window.md); the historical publication hold is owned by
the [historical import](./historicalImport.md).

## Story: Collect a complete inventory and a decision for every item

### Collection starts only for a collected project and never moves its window back

The project view excludes paused, retired, quarantined and legacy projects.
A legacy project is a removed pre-registry project id kept in
`src/lib/legacy-projects.json` as a history label that the current D1
registry does not list. A project the registry lists is never legacy, even
when its id also appears in that file: a registered project that owns a
legacy repository keeps the legacy id (every id in that file is registered
today, among them eliza, slopdotcash, asi, feed, thenetwork, canonry and
delta-star) and is collected unless it is paused, retired or quarantined.
Legacy projects and the retired registry
listings are never collected, scored or paid.

```quint
import periods as P from "./periods"
type CensusPhase = Empty | Collecting | Incomplete | ReadyForPublication
type ProjectView = { registered: bool, paused: bool, retired: bool, legacy: bool, quarantined: bool }
type AuthorKind = HumanAuthor | BotAuthor | SlopbotAuthor | UnknownAuthor
type ItemKind = IssueItem | PullRequestItem
type Item = { id: int, kind: ItemKind, open: bool, author: AuthorKind, diffAvailable: bool, hasAssignee: bool,
  claimed: bool, draft: bool, reviewRequested: bool, approved: bool, changesRequested: bool,
  securityLabel: bool, humanGated: bool, epic: bool, contributorReady: bool, blockedLabel: bool }
type Page = { cursor: int, next: int, totalCount: int, items: List[Item] }
type Census = { phase: CensusPhase, lowerDay: int, expectedCursor: int, cursorsSeen: List[int],
  totalCount: int, terminalSeen: bool, countChanges: int, items: List[Item] }
pure val initial: Census = { phase: Empty, lowerDay: 0, expectedCursor: 0, cursorsSeen: List(),
  totalCount: -1, terminalSeen: false, countChanges: 0, items: List() }
pure def collected(p: ProjectView): bool = p.registered and not(p.paused) and not(p.retired) and not(p.legacy) and not(p.quarantined)
pure def canBegin(c: Census, project: ProjectView, lowerDay: int): bool =
  c.phase != Collecting and collected(project) and lowerDay >= c.lowerDay and lowerDay >= 0
pure def begin(c: Census, project: ProjectView, lowerDay: int): Census =
  { ...c, phase: Collecting, lowerDay: lowerDay, expectedCursor: 0, cursorsSeen: List(), totalCount: -1,
    terminalSeen: false, countChanges: 0, items: List() }
pure def lawPausedNotCollected(project: ProjectView): bool =
  (project.paused or project.legacy or project.retired or project.quarantined) implies not(collected(project))
pure def stepWindowNeverRegresses(before: Census, after: Census): bool = after.lowerDay >= before.lowerDay
```

### Pages follow the cursor chain and a changed count stops the pass

A repeated cursor, a cursor out of sequence and overlapping pages cannot
invent a count. The last page is the one without a next page (`next` 0); a
listing whose first page is also its last, an empty one included, is a
complete census. Every page that is not the last must advance: its next
cursor is neither its own cursor nor one already followed, or the pass stops
(development `collectOpenReferences`, "cursor did not advance"). The first
changed `totalCount` restarts collection once; a second change leaves the
census incomplete. The terminal page is required even when the count already
matches. That is the rule of a `strict` collection, the mode a month-end
collection runs in. A `full` or `delta` collection does not stop for a count
that changes while it reads (operator decision, 12 December 2026): it keeps
what it read, puts every item that changed on the dirty list for the next
run, and continues. In those modes an open listing whose count changes
a second time, or whose last page leaves fewer unique items than its count, is
listed once more through to its last page whatever the counts say, each item
it names is hydrated once, and the census holds exactly those items. They do not
go on the dirty list: the next run lists the open set in full again and compares
each item's `updatedAt` and head with the copy this run read, so it finds both a
changed item and a missed one (operator decision, 16 December 2026: marking them
made a delta read 18,468 unchanged open pull requests). In `full` and `delta`
modes a single issue or pull request whose own pages change while it is read
(its nested totals, its head during review pagination, its references, its
state, its commits, or a hydration that returns fewer items than were
listed) is read again from scratch, alone, at most twice; one complete read
is kept and two reads are never combined. If it still changes, a `delta`
keeps the base's version when the base holds the item and otherwise leaves it
out, a `full` read leaves it out, and in both the item goes on the dirty list.
In `full` and `delta` modes an item GitHub stops resolving while it is read
(`NOT_FOUND` for its own node, or for a commit it lists, in hydration, paging
or a review census) is left out in the same way without another read, logged
by node id and put on the dirty list, and the rest is read with no
recollection (operator decision, 15 December 2026: one vanished pull request
had restarted a four-hour listing). In `full` and `delta` modes a search
result, pull request, issue, review-census entry or commit list that GitHub
answers but that cannot be read whole (a missing merge time, a wrong type, a
repeated cursor, totals that do not match) is isolated to that one item, left
out in the same way, logged with its reason and put on the dirty list. A run
leaves out at most one hundred such items and then stops, because more than
that is a change in GitHub's answers and not a bad record (operator decision,
16 December 2026: one malformed item must not end a thirteen-hour run). A
merged pull request whose accepted implementation cannot be read stays
unresolved for the run. That includes one GitHub refuses to answer for when it
is asked alone, logged by node id and asked again by the next run; after ten of
them the run stops, because more is an outage (operator decision, 22 December
2026: one such pull request had ended two runs at the same step). An evidence artifact that stays unavailable leaves only its own
category unverified and its pull request on the dirty list. A run that left
any item out confirms, before its evidence is read, that every repository still resolves to the same
node; a repository that does not stops the run. Strict mode is unchanged.

For the exact Slop historical replay, GitHub Search can omit a merged
pull request that still belongs to the repository. The canonical census
also traverses the public repository's complete merged-PR connection.
Every Search entry must have the same ID, number, head and merge time in
that connection. For a connection-only entry in the date window, detail
hydration reads the exact node in the same repository and rechecks its
number, head and merge time. A missing or changed identity, drifting
total, repeated number or incomplete cursor chain stops the report
before scoring: the census agrees only when every Search entry is in the
connection unchanged, no number repeats in the connection, and every
connection-only entry was hydrated unchanged. The independent census and
detail checks do not change the trusted replay's registry or financial
protection checks.

```quint
pure def canRecordPage(c: Census, page: Page): bool =
  c.phase == Collecting and not(c.terminalSeen) and page.cursor == c.expectedCursor and
  not(c.cursorsSeen.includes(page.cursor)) and
  (page.next == 0 or (page.next != page.cursor and not(c.cursorsSeen.includes(page.next)))) and page.totalCount >= 0 and
  (c.totalCount == -1 or page.totalCount == c.totalCount) and page.items.every(i => i.id > 0)
type ChurnVerdict = ChurnStopsRun | ChurnGoesDirty
pure def churnVerdict(strictMode: bool): ChurnVerdict = if (strictMode) ChurnStopsRun else ChurnGoesDirty
pure def lawOnlyStrictChurnStopsTheRun(strictMode: bool): bool = (churnVerdict(strictMode) == ChurnStopsRun) == strictMode
pure val itemRereads = 2
type ItemReadOutcome = ItemKept | ItemReadAgain | ItemFromBase | ItemLeftOut
pure def itemReadOutcome(rereads: int, consistent: bool, delta: bool, baseHolds: bool): ItemReadOutcome =
  if (consistent) ItemKept else if (rereads < itemRereads) ItemReadAgain else if (delta and baseHolds) ItemFromBase else ItemLeftOut
pure def lawItemReadAtMostTwiceMore(rereads: int, consistent: bool, delta: bool, baseHolds: bool): bool =
  rereads >= itemRereads implies itemReadOutcome(rereads, consistent, delta, baseHolds) != ItemReadAgain
pure def lawFullNeverKeepsAnInconsistentItem(rereads: int, baseHolds: bool): bool =
  rereads >= itemRereads implies itemReadOutcome(rereads, false, false, baseHolds) == ItemLeftOut
pure val rereadsValues = Set(0, 1, 2)
pure def addItem(items: List[Item], i: Item): List[Item] = if (items.some(o => o.id == i.id)) items else items.append(i)
pure def recordPage(c: Census, page: Page): Census =
  { ...c, cursorsSeen: c.cursorsSeen.append(page.cursor), expectedCursor: page.next, totalCount: page.totalCount,
    terminalSeen: page.next == 0, items: page.items.foldl(c.items, (acc, i) => addItem(acc, i)) }
pure def canRecordCountChange(c: Census, page: Page): bool =
  c.phase == Collecting and page.cursor == c.expectedCursor and c.totalCount >= 0 and page.totalCount != c.totalCount
pure def recordCountChange(c: Census, page: Page): Census =
  if (c.countChanges == 0) { ...c, countChanges: 1, expectedCursor: 0, cursorsSeen: List(), totalCount: -1, terminalSeen: false, items: List() }
  else { ...c, phase: Incomplete, countChanges: 2 }
pure def canRecordFailure(c: Census): bool = c.phase == Collecting
pure def recordFailure(c: Census): Census = { ...c, phase: Incomplete }
pure def canFinish(c: Census): bool =
  c.phase == Collecting and c.terminalSeen and c.items.length() == c.totalCount
pure def finish(c: Census): Census = { ...c, phase: ReadyForPublication }
pure def sometimesOnePageReady(c: Census): bool =
  c.phase == ReadyForPublication and c.cursorsSeen.length() == 1 and c.items.length() > 0
pure def sometimesEmptyReady(c: Census): bool = c.phase == ReadyForPublication and c.totalCount == 0
type MergedRef = { id: int, number: int, head: int, mergedAt: int }
pure def mergedNumberRepeated(connection: List[MergedRef], entry: MergedRef): bool =
  connection.select(o => o.number == entry.number).length() > 1
pure def mergedCensusAgrees(search: List[MergedRef], connection: List[MergedRef], hydrated: List[MergedRef]): bool =
  search.every(s => connection.includes(s)) and connection.every(n => not(mergedNumberRepeated(connection, n)))
    and connection.every(n => search.some(s => s.id == n.id) or hydrated.includes(n))
pure def lawSearchEntryMustMatchConnection(entry: MergedRef, search: List[MergedRef], connection: List[MergedRef],
  hydrated: List[MergedRef]): bool =
  (search.includes(entry) and not(connection.includes(entry))) implies not(mergedCensusAgrees(search, connection, hydrated))
pure def lawConnectionOnlyEntryNeedsExactHydration(entry: MergedRef, search: List[MergedRef], connection: List[MergedRef],
  hydrated: List[MergedRef]): bool =
  (connection.includes(entry) and not(search.some(s => s.id == entry.id)) and not(hydrated.includes(entry)))
    implies not(mergedCensusAgrees(search, connection, hydrated))
pure def lawRepeatedMergedNumberStops(entry: MergedRef, search: List[MergedRef], connection: List[MergedRef],
  hydrated: List[MergedRef]): bool =
  (connection.includes(entry) and mergedNumberRepeated(connection, entry)) implies not(mergedCensusAgrees(search, connection, hydrated))
pure val entryValues = Set({ id: 1, number: 1, head: 1, mergedAt: 1 }, { id: 2, number: 2, head: 2, mergedAt: 2 },
  { id: 3, number: 1, head: 3, mergedAt: 3 }, { id: 1, number: 1, head: 2, mergedAt: 1 })
pure val searchValues = Set(List(), List({ id: 1, number: 1, head: 1, mergedAt: 1 }),
  List({ id: 1, number: 1, head: 2, mergedAt: 1 }))
pure val connectionValues = Set(List({ id: 1, number: 1, head: 1, mergedAt: 1 }),
  List({ id: 1, number: 1, head: 1, mergedAt: 1 }, { id: 2, number: 2, head: 2, mergedAt: 2 }),
  List({ id: 1, number: 1, head: 1, mergedAt: 1 }, { id: 3, number: 1, head: 3, mergedAt: 3 }))
pure val hydratedValues = Set(List(), List({ id: 2, number: 2, head: 2, mergedAt: 2 }),
  List({ id: 2, number: 2, head: 3, mergedAt: 2 }))
```

### Every retained item has a deterministic, fail-closed selection decision with all its reasons

Unknown authors, unavailable diffs, existing assignees, maintainer claims,
drafts, blocked labels, active review requests, approvals, changes
requested, security labels, human-gated work and epics are not offered. An
issue without a contributor-ready label is untriaged and not offered.
Closed items and bot authors are not offered either. Every retained item
keeps its decision, which lists every applicable reason once, in the model's
fixed order of fifteen reasons: closed, unknown author, bot-authored,
unavailable diff, untriaged, blocked, security label, human-gated, epic,
assigned, claimed, draft, review requested, approved and changes requested.
An item is a candidate exactly when it has none.

The published work queue (`apps/points/src/census/selection.vibe`,
`wire.ts`) states this decision with development's ten published reasons
(`src/lib/leaderboard.ts`, `candidateExclusionReasons`), in their order:
unknown-author, bot-authored, security-sensitive, untriaged, claimed,
blocked, draft, active-review-request, already-approved and
changes-requested. An epic is published as untriaged, an assignee as
claimed and an unavailable diff as blocked; blocked is left out when draft
is present; a closed item is not published. An open human-gated item has no
published reason, so the census refuses it rather than publish a decision
that omits it.

```quint
type Reason = Closed | AuthorUnknown | BotAuthored | DiffUnavailable | Untriaged | Blocked | Assigned | Claimed |
  DraftItem | ReviewRequested | Approved | ChangesRequested | SecurityLabel | HumanGated | Epic
type Status = Candidate | Excluded
type Selection = { status: Status, reasons: List[Reason] }
pure def reasonIf(c: bool, r: Reason): List[Reason] = if (c) List(r) else List()
pure def blocked(i: Item): bool =
  not(i.open) or i.author != HumanAuthor or (i.kind == PullRequestItem and not(i.diffAvailable)) or
  (i.kind == IssueItem and not(i.contributorReady)) or i.blockedLabel or i.securityLabel or i.humanGated or i.epic or
  i.hasAssignee or i.claimed or i.draft or i.reviewRequested or i.approved or i.changesRequested
pure def authorReasons(i: Item): List[Reason] =
  reasonIf(not(i.open), Closed).concat(reasonIf(i.author == UnknownAuthor, AuthorUnknown))
    .concat(reasonIf(i.author == BotAuthor or i.author == SlopbotAuthor, BotAuthored))
pure def readinessReasons(i: Item): List[Reason] =
  reasonIf(i.kind == PullRequestItem and not(i.diffAvailable), DiffUnavailable)
    .concat(reasonIf(i.kind == IssueItem and not(i.contributorReady), Untriaged)).concat(reasonIf(i.blockedLabel, Blocked))
pure def scopeReasons(i: Item): List[Reason] =
  reasonIf(i.securityLabel, SecurityLabel).concat(reasonIf(i.humanGated, HumanGated)).concat(reasonIf(i.epic, Epic))
pure def claimReasons(i: Item): List[Reason] =
  reasonIf(i.hasAssignee, Assigned).concat(reasonIf(i.claimed, Claimed)).concat(reasonIf(i.draft, DraftItem))
pure def reviewReasons(i: Item): List[Reason] =
  reasonIf(i.reviewRequested, ReviewRequested).concat(reasonIf(i.approved, Approved)).concat(reasonIf(i.changesRequested, ChangesRequested))
pure def reasons(i: Item): List[Reason] =
  val first = authorReasons(i).concat(readinessReasons(i))
  val second = scopeReasons(i).concat(claimReasons(i))
  first.concat(second).concat(reviewReasons(i))
pure def decide(i: Item): Selection = { status: if (blocked(i)) Excluded else Candidate, reasons: reasons(i) }
pure def offered(c: Census): List[Item] = c.items.select(i => not(blocked(i)))
pure def lawUnknownAuthorFailsClosed(i: Item): bool = i.author == UnknownAuthor implies (blocked(i) and reasons(i).some(x => x == AuthorUnknown))
pure def lawUnavailableDiffFailsClosed(i: Item): bool =
  (i.kind == PullRequestItem and not(i.diffAvailable)) implies (blocked(i) and reasons(i).some(x => x == DiffUnavailable))
pure def lawUntriagedIssueFailsClosed(i: Item): bool =
  (i.kind == IssueItem and not(i.contributorReady)) implies (blocked(i) and reasons(i).some(x => x == Untriaged))
pure def lawOfferedIsUnblocked(i: Item): bool = not(blocked(i)) implies
  (i.open and i.author == HumanAuthor and not(i.hasAssignee or i.claimed or i.draft or i.reviewRequested or i.blockedLabel or
    i.approved or i.changesRequested or i.securityLabel or i.humanGated or i.epic))
pure def lawCandidateIffNoReason(i: Item): bool =
  blocked(i) iff reasons(i).length() > 0
pure def lawEveryReasonListed(i: Item): bool =
  (i.hasAssignee implies reasons(i).some(x => x == Assigned)) and (i.claimed implies reasons(i).some(x => x == Claimed)) and
  (i.approved implies reasons(i).some(x => x == Approved)) and (i.changesRequested implies reasons(i).some(x => x == ChangesRequested))
```

### Only a complete census is ready for publication

A census is complete only when its last page is seen and it holds as many
items as its count. In a `full` or `delta` collection (operator decision,
12 December 2026) a census listed again after a
changed count is complete by the count of the listing that was read, and the
items it held are on the dirty list for the next run.

```quint
pure def alwaysItemsDistinct(c: Census): bool = c.items.every(i => i.id > 0 and c.items.select(o => o.id == i.id).length() == 1)
pure def alwaysCursorsDistinct(c: Census): bool = c.cursorsSeen.every(k => c.cursorsSeen.select(o => o == k).length() == 1)
pure def alwaysCompleteWhenReady(c: Census): bool = c.phase == ReadyForPublication implies
  (c.terminalSeen and c.items.length() == c.totalCount)
pure def sometimesReady(c: Census): bool = c.phase == ReadyForPublication and c.items.length() > 0
pure def sometimesIncomplete(c: Census): bool = c.phase == Incomplete and c.countChanges == 2
pure def sometimesRetriedComplete(c: Census): bool = c.phase == ReadyForPublication and c.countChanges == 1
pure def sometimesRetainedButNotOffered(c: Census): bool =
  c.phase == ReadyForPublication and c.items.some(i => blocked(i)) and c.items.some(i => not(blocked(i)))
```

### A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days

The GitHub adapter supplies each item's `claimed` from this derivation
(`src/lib/leaderboard.ts`, `issueClaim`, `pullRequestClaim`,
`latestClaimComment`), at the collection's reference time. The claim
sources are tried in this order: a non-bot assignee (on a pull request, one
other than its author); for an issue, an open pull request that references
it; a claim comment; a claim label. A claim comment is a Markdown line that
starts `CLAIMING:` on an issue or `CLAIMING REVIEW:` on a pull request,
written by a non-bot author whose association is `OWNER`, `MEMBER` or
`COLLABORATOR`, never by the pull request's own author, created at or
before the reference time and no more than seven days (604,800,000 ms)
before it. A claim label is, ignoring case, `claimed`, `in-progress`,
`in progress` or `working` (each optionally followed by `: name`),
`status: claimed` or `status: in-progress` on an issue, and
`review-claimed` or `review-in-progress` (optionally followed by `: name`)
or `review: claimed` on a pull request. A label claim does not lapse. The
adapter matches the line and label patterns and supplies the booleans
below; times are integer milliseconds.

```quint
pure val claimMaxAgeMs = 604800000
type ClaimSource = NoClaim | AssigneeClaim | LinkedPullRequestClaim | CommentClaim | LabelClaim
type ClaimComment = { botAuthor: bool, trustedAssociation: bool, byItemAuthor: bool, claimLine: bool, createdAt: int }
type ClaimEvidence = { kind: ItemKind, otherAssignee: bool, openLinkedPullRequest: bool, comments: List[ClaimComment],
  claimLabel: bool }
pure def claimCommentCounts(claim: ClaimEvidence, comment: ClaimComment, now: int): bool =
  not(comment.botAuthor) and comment.trustedAssociation and comment.claimLine and
  (claim.kind == IssueItem or not(comment.byItemAuthor)) and
  comment.createdAt <= now and now - comment.createdAt <= claimMaxAgeMs
pure def claimSource(claim: ClaimEvidence, now: int): ClaimSource =
  if (claim.otherAssignee) AssigneeClaim
  else if (claim.kind == IssueItem and claim.openLinkedPullRequest) LinkedPullRequestClaim
  else if (claim.comments.some(m => claimCommentCounts(claim, m, now))) CommentClaim
  else if (claim.claimLabel) LabelClaim
  else NoClaim
pure def claimedFrom(claim: ClaimEvidence, now: int): bool = claimSource(claim, now) != NoClaim
pure def lawUntrustedOrBotCommentNeverClaims(claim: ClaimEvidence, comment: ClaimComment, now: int): bool =
  (comment.botAuthor or not(comment.trustedAssociation)) implies not(claimCommentCounts(claim, comment, now))
pure def lawClaimCommentLapsesAfterSevenDays(claim: ClaimEvidence, comment: ClaimComment, now: int): bool =
  (now - comment.createdAt > claimMaxAgeMs or comment.createdAt > now) implies not(claimCommentCounts(claim, comment, now))
pure def lawAuthorCannotClaimOwnPullRequest(claim: ClaimEvidence, comment: ClaimComment, now: int): bool =
  (claim.kind == PullRequestItem and comment.byItemAuthor) implies not(claimCommentCounts(claim, comment, now))
pure def lawNoClaimWithoutEvidence(claim: ClaimEvidence, now: int): bool =
  (not(claim.otherAssignee) and not(claim.openLinkedPullRequest) and not(claim.claimLabel) and
    claim.comments.every(m => not(claimCommentCounts(claim, m, now)))) implies not(claimedFrom(claim, now))
pure def lawLabelClaimNeverLapses(claim: ClaimEvidence, now: int): bool = claim.claimLabel implies claimedFrom(claim, now)
pure val claimComment: ClaimComment = { botAuthor: false, trustedAssociation: true, byItemAuthor: false, claimLine: true,
  createdAt: 1000000000 }
pure val commentValues = Set(claimComment, { ...claimComment, botAuthor: true }, { ...claimComment, trustedAssociation: false },
  { ...claimComment, byItemAuthor: true }, { ...claimComment, claimLine: false }, { ...claimComment, createdAt: 395200000 },
  { ...claimComment, createdAt: 395199999 })
pure val issueClaim: ClaimEvidence = { kind: IssueItem, otherAssignee: false, openLinkedPullRequest: false,
  comments: List(claimComment), claimLabel: false }
pure val claimValues = Set(issueClaim, { ...issueClaim, comments: List() }, { ...issueClaim, comments: List(), claimLabel: true },
  { ...issueClaim, comments: List(), openLinkedPullRequest: true },
  { ...issueClaim, kind: PullRequestItem, openLinkedPullRequest: true, comments: List() },
  { ...issueClaim, kind: PullRequestItem, comments: List({ ...claimComment, byItemAuthor: true }) },
  { ...issueClaim, kind: PullRequestItem, otherAssignee: true, comments: List() })
pure val nowValues = Set(1000000000, 1604800000, 1604800001)
```

### A live collection spends at most 9,900 GraphQL cost points per rate-limit window, keeps a 100-point reserve and recollects a changed review census once within the same budget

The live GraphQL client of `scripts/generate-leaderboard.ts`
(`MAX_GENERATION_COST`, `MINIMUM_RATE_LIMIT_RESERVE`, `ensureBudget`,
`ensureEstimatedBudget`, `runGenerator`) checks each estimated cost before
it spends it. What is available is the smaller of 9,900 less the larger of
the cost this run spent in the current rate-limit window and the points the
shared token lost since this run's first response in that window, and the
reported remaining points less a reserve of 100. A cost that fits is spent.
One that does not fit waits for the reported reset once, which starts a new
window with nothing spent; a cost that still does not fit after waiting for
that same reset, or that exceeds 9,900 on its own, stops the collection with
no partial snapshot. Before GitHub has reported a rate limit, the first
request is sent. A changed review census (`ReviewCensusChangedError`) or an
enumerated node that became unavailable (`SourceNodeUnavailableError`)
discards the first attempt and recollects every source once, with the same
client: the cost spent, the reserve and the reset already waited for carry
over. Any other failure, or a second such failure, stops the collection.
That is the rule of a `strict` collection. In a `full` or `delta` collection
(operator decision, 12 December 2026) a changed review census
does not recollect: each pull request whose count changed keeps the record
and the count it was hydrated with. A count that still differs from the
hydrated record after the reconciling read keeps the record's own count.
A pull request that search listed as closed without a merge but whose
hydration finds it merged or open is left out of the run's closed pull
requests.
One exception (operator decision, 20 November 2026; main 2ffedc0c6,
development 7f71c6ce9, `JOINT_SOURCE_CONFIRMATION_PROBES`,
`JOINT_SOURCE_CONFIRMATION_DELAY_MS`): a joint value-record member outside
the live census that GitHub cannot resolve is, in the first attempt, probed
twice more, 5,000 ms apart, each probe a counted request of the same budget.
When every probe reports the same unavailable sources, its work unit is held
and the source recorded unavailable in that attempt, with no recollection; a
probe that resolves the batch, reports other sources or fails otherwise
discards the attempt and the collection recollects once, as above. The
recollection holds such a member on its own single probe.
The value read applies the recollection's rule in every attempt (operator
decision, 14 December 2026): a joint member it cannot resolve is held on its
single probe, the run logs its node id, and the collection goes on, because a
full recollection now takes longer than the run's time limit. A held member
earns nothing in that run.
GitHub charges a query by the page sizes it asks for, so no listing query
nests a third connection under a page of items (operator decision, 15 December
2026: co-authors nested under the commits of a search page had cost 101
points a page instead of 1, and the listing waited hours for the reset). The
co-authors of a merged pull request's listed commits are read apart, 100
commits a query, only for commits whose message carries a `Co-authored-by`
line, which is where GitHub takes them from.
A joint value-record member that GitHub resolves but that is no longer
closed (its author reopened it) holds its work unit in the same way, with no
probe and no recollection: the record earns nothing while the member is open,
and it is consumed again once the member is closed (operator decision,
3 December 2026). A reopened member never stops the collection.
The 9,900 is GitHub's 10,000-point hourly GraphQL limit for an app
installation on an Enterprise organization, less the reserve (operator
decision, 29 November 2026; it was 4,900 for the 5,000-point limit). On a
smaller reported limit the reserve keeps each window at that limit less 100,
so a 5,000-point limit still spends at most 4,900.
GitHub can answer a query with status 200 and only the error "Something went
wrong while executing your query". That is a failure of GitHub's own and not a
refusal (operator decision, 16 December 2026): the client sends the query
again like a gateway error, at most five times in all with a smaller page each
time, and a batch that still fails is split like one the gateway cannot build.
A request that shares the client with others in flight must fit beside them
(operator decision, 19 December 2026): its own point, 200 points for each
other one, which is what GitHub has charged a query it gave up on without
reporting it, and 200 more for each such failure that no later answer has
accounted for yet. When that does not fit, or no limit has been reported yet,
it waits for another to finish; alone, it follows the rule above, so only a
request that is alone waits for a reset. An answer is accounted before its
place is given up. An answer that another one overtook never raises the
remaining points of its window and never reopens an earlier window. While one
request waits out a secondary rate limit none starts, and after it they go one
at a time until ten minutes have passed without another, then at the usual
bound again; each further secondary limit doubles that time, and limits that
overlap count as one. A secondary limit uses up none of the five attempts:
the client rests as long as GitHub asks, or a minute when it names no time,
and asks again, until one request has rested ten times or would rest more
than an hour in all, and only then fails (operator decision, 19 December
2026: one on the fifth attempt ended a collection). A primary REST limit
holds only REST.
Publication is outside the retry. The [ingestion read](./ingestion.md) is a
separate REST transport with no budget of its own.

```quint
pure val maxGenerationCost = 9900
pure val rateLimitReserve = 100
type Budget = { windowSpent: int, windowDrain: int, remaining: int, waitedForReset: bool }
type BudgetDecision = SpendNow | WaitForReset | StopCollection
type RetryCause = ReviewCensusChanged | SourceNodeUnavailable | OtherFailure
pure def availableCost(budget: Budget): int =
  val used = if (budget.windowSpent > budget.windowDrain) budget.windowSpent else budget.windowDrain
  val byCap = maxGenerationCost - used
  val byReserve = budget.remaining - rateLimitReserve
  if (byCap < byReserve) byCap else byReserve
pure def budgetDecision(budget: Budget, cost: int): BudgetDecision =
  if (cost < 0 or cost > maxGenerationCost) StopCollection
  else if (cost <= availableCost(budget)) SpendNow
  else if (budget.waitedForReset) StopCollection
  else WaitForReset
pure def afterReset(remaining: int): Budget = { windowSpent: 0, windowDrain: 0, remaining: remaining, waitedForReset: true }
pure def recollects(attempt: int, cause: RetryCause): bool = attempt == 1 and cause != OtherFailure
pure val confirmationProbes = 2
pure val confirmationDelayMs = 5000
pure def holdsJointMember(attempt: int, agreeingProbes: int): bool =
  (attempt == 1 and agreeingProbes == confirmationProbes + 1) or (attempt == 2 and agreeingProbes >= 1)
pure def lawFirstAttemptHoldNeedsEveryProbe(agreeingProbes: int): bool =
  holdsJointMember(1, agreeingProbes) implies agreeingProbes == confirmationProbes + 1
pure def lawRecollectionHoldsOnOneProbe(agreeingProbes: int): bool =
  agreeingProbes >= 1 implies holdsJointMember(2, agreeingProbes)
pure def lawUnprobedMemberNeverHeld(attempt: int): bool = not(holdsJointMember(attempt, 0))
type MemberState = MemberClosed | MemberReopened
type JointOutcome = ConsumeRecord | HoldRecord
pure def jointOutcome(memberState: MemberState): JointOutcome =
  if (memberState == MemberReopened) HoldRecord else ConsumeRecord
pure def lawReopenedMemberHoldsItsRecord(memberState: MemberState): bool =
  memberState == MemberReopened implies jointOutcome(memberState) == HoldRecord
pure def lawClosedMemberIsConsumed(memberState: MemberState): bool =
  memberState == MemberClosed implies jointOutcome(memberState) == ConsumeRecord
pure def lawSpendKeepsCapAndReserve(budget: Budget, cost: int): bool =
  budgetDecision(budget, cost) == SpendNow implies
    (budget.windowSpent + cost <= maxGenerationCost and budget.windowDrain + cost <= maxGenerationCost and
      budget.remaining - cost >= rateLimitReserve)
pure def lawWaitsOnceForAReset(budget: Budget, cost: int): bool =
  budget.waitedForReset implies budgetDecision(budget, cost) != WaitForReset
pure def lawResetStillShortStops(remaining: int, cost: int): bool =
  (cost >= 0 and cost <= maxGenerationCost and remaining - rateLimitReserve < cost) implies
    budgetDecision(afterReset(remaining), cost) == StopCollection
pure def lawRecollectsOnlyOnceAndOnlyForCensusChurn(attempt: int, cause: RetryCause): bool =
  recollects(attempt, cause) implies (attempt == 1 and (cause == ReviewCensusChanged or cause == SourceNodeUnavailable))
pure val openBudget: Budget = { windowSpent: 0, windowDrain: 0, remaining: 5000, waitedForReset: false }
pure val budgetValues = Set(openBudget, { ...openBudget, windowSpent: 4800 }, { ...openBudget, remaining: 150 },
  { ...openBudget, windowDrain: 4900, waitedForReset: true }, { ...openBudget, remaining: 50 },
  { ...openBudget, remaining: 10000 }, { ...openBudget, remaining: 10000, windowSpent: 9800 },
  { ...openBudget, remaining: 10000, windowDrain: 9900, waitedForReset: true })
pure val costValues = Set(-1, 0, 1, 100, 4900, 4901, 9900, 9901)
pure val remainingValues = Set(0, 100, 5000, 10000)
pure val attemptValues = Set(1, 2)
pure val agreeingProbesValues = Set(0, 1, 2, 3, 4)
pure val memberStateValues = Set(MemberClosed, MemberReopened)
```

### A split Search range whose children disagree with the parent count is repeated once

The closed and merged references of the live collection come from GitHub
Search (`collectSearchReferences`, `collectSearchReferenceRange` in
`scripts/generate-leaderboard.ts`). GitHub records a close or merge time to
the whole second and compares it with a range's bounds exactly, so a range
names whole seconds only: for a window from `from` up to but not including
`to` it runs from the first whole second at or after `from` through the last
whole second before `to`, and every split falls on a whole second. The two
halves of a split then cover each second of their parent exactly once,
whatever millisecond the collection time carries (the old collector got the
same ranges by truncating its collection time to a whole second,
`parseIsoDate`). A range whose first page reports a
`totalCount` of 950 or more, or whose cursor pages deduplicate by node ID to a
count other than that `totalCount`, is split at its midpoint into two halves,
each collected the same way; a range of one second (1,000 ms) or less is never
split and refuses the snapshot. The deduplicated union of the two halves must
equal the parent's `totalCount`. The first such mismatch, at any depth,
discards every reference of that attempt and repeats the original range the
collection asked for once, with the same client (its request accounting,
cutoff and completeness checks carry over). A mismatch in the repeat refuses
the snapshot (`Split GitHub Search returned <n> unique references but parent
reported <m> for <range>`). Any other failure is not repeated, and a count
that changes between the cursor pages of one range refuses the snapshot in
a `strict` collection. In a `full` or `delta` collection (operator decision,
12 December 2026) a range whose
count changes is read once more from scratch; if it changes again, the range
keeps the unique references that second read returned, is not split for the
count change, every reference read goes on the dirty list, and so does a
marker naming the repository, the qualifiers and the range. The next delta
lists every marked range in full again and reads every item it finds that
the base does not hold, so a reference that slid past a page boundary is
missing for at most one run; a full read lists every range anyway. In those two
modes a second disagreement between a split and its parent count, or a
one-second range whose unique references differ from its count, does not stop
the run either (operator decision, 16 December 2026: pull requests move between
the halves while a busy repository is listed, and one reference of 2,304 ended
a delta): the references read are kept and the range gets the same marker. The
searches that find what changed since the base follow the same rule.

```quint
pure val searchSafeResultLimit = 950
pure val minimumSearchSliceMs = 1000
type SplitOutcome = SplitCollected | SplitRepeated | SplitRefused
pure def splitNeeded(parentCount: int, cursorUnique: int): bool =
  parentCount >= searchSafeResultLimit or cursorUnique != parentCount
pure def splitAllowed(rangeMs: int): bool = rangeMs > minimumSearchSliceMs
pure def splitOutcome(attempt: int, childrenUnique: int, parentCount: int): SplitOutcome =
  if (childrenUnique == parentCount) SplitCollected else if (attempt == 1) SplitRepeated else SplitRefused
pure def lawSplitRepeatedOnlyOnce(attempt: int, childrenUnique: int, parentCount: int): bool =
  splitOutcome(attempt, childrenUnique, parentCount) == SplitRepeated implies (attempt == 1 and childrenUnique != parentCount)
pure def lawSecondSplitMismatchRefused(childrenUnique: int, parentCount: int): bool =
  childrenUnique != parentCount implies splitOutcome(2, childrenUnique, parentCount) == SplitRefused
pure def lawReconciledSplitCollected(attempt: int, parentCount: int): bool =
  splitOutcome(attempt, parentCount, parentCount) == SplitCollected
pure def lawLargeRangeSplits(parentCount: int, cursorUnique: int): bool =
  parentCount >= searchSafeResultLimit implies splitNeeded(parentCount, cursorUnique)
pure def lawMinimumRangeNeverSplits(rangeMs: int): bool = rangeMs <= minimumSearchSliceMs implies not(splitAllowed(rangeMs))
type RangeOutcome = RangeCollected | RangeSplit | RangeRefused
pure def rangeOutcome(rangeMs: int, parentCount: int, cursorUnique: int, pageCountChanged: bool): RangeOutcome =
  if (parentCount < searchSafeResultLimit and pageCountChanged) RangeRefused
  else if (not(splitNeeded(parentCount, cursorUnique))) RangeCollected
  else if (splitAllowed(rangeMs)) RangeSplit
  else RangeRefused
pure def lawUnsplittableRangeRefused(rangeMs: int, parentCount: int, cursorUnique: int): bool =
  (splitNeeded(parentCount, cursorUnique) and rangeMs <= minimumSearchSliceMs)
    implies rangeOutcome(rangeMs, parentCount, cursorUnique, false) == RangeRefused
pure def lawPageCountChangeRefused(rangeMs: int, parentCount: int, cursorUnique: int): bool =
  parentCount < searchSafeResultLimit implies rangeOutcome(rangeMs, parentCount, cursorUnique, true) == RangeRefused
pure def lawReconciledRangeCollected(rangeMs: int, parentCount: int): bool =
  parentCount < searchSafeResultLimit implies rangeOutcome(rangeMs, parentCount, parentCount, false) == RangeCollected
pure def secondAtOrAfter(ms: int): int = if (ms % 1000 == 0) ms else (ms / 1000 + 1) * 1000
pure def splitMidpoint(fromMs: int, toMs: int): int =
  fromMs + (if ((toMs - fromMs) / 2000 > 1) (toMs - fromMs) / 2000 else 1) * 1000
pure def lawRangeBoundsWholeSeconds(ms: int): bool = ms >= 0 implies
  (secondAtOrAfter(ms) % 1000 == 0 and secondAtOrAfter(ms) >= ms and secondAtOrAfter(ms) < ms + 1000)
pure def lawSplitFallsInsideOnWholeSecond(fromMs: int, toMs: int): bool =
  (fromMs >= 0 and splitAllowed(toMs - fromMs)) implies
    (fromMs < splitMidpoint(fromMs, toMs) and splitMidpoint(fromMs, toMs) < toMs and (splitMidpoint(fromMs, toMs) - fromMs) % 1000 == 0)
pure val msValues = Set(-1, 0, 1, 999, 1000, 1001, 2500)
pure val fromMsValues = Set(0, 1, 500)
pure val toMsValues = Set(1000, 1001, 2001, 4500, 10000)
pure val parentCountValues = Set(0, 949, 950, 951)
pure val childrenUniqueValues = Set(0, 949, 950, 951)
pure val cursorUniqueValues = Set(0, 949, 950)
pure val rangeMsValues = Set(999, 1000, 1001)
```

### An optional discussion probe starts only with two available points and never waits for quota to probe

The live GraphQL client may run one optional reference-discussion read
(`tryReferenceDiscussion`) only after GitHub has reported a rate limit and
only when the available cost above is at least 2: one point for the probe
and one kept for the ordinary timeline fallback. It never waits for budget
to probe and makes one attempt. A complete answer is a discovery; an
incomplete, invalid or timed-out answer yields no discovery and the ordinary
path continues. A rate-limited answer (a 403 or 429 naming a primary or
secondary limit or a Retry-After, or a `RATE_LIMITED` error) waits once for
the reported delay, or checkpoints when that wait would reach the run's
deadline, and then yields no discovery; a primary limit without a usable
reset fails the run, and a bare 403 fails the run.

```quint
pure val probeCost = 2
type ProbeAnswer = ProbeComplete | ProbeIncomplete | ProbeRateLimited | ProbeForbidden
type ProbeOutcome = ProbeSkipped | ProbeDiscovered | ProbeNoDiscovery | ProbeWaitedNoDiscovery | ProbeCheckpointed | ProbeFailed
pure def probeStarts(budget: Budget, reported: bool): bool = reported and availableCost(budget) >= probeCost
pure def probeOutcome(budget: Budget, reported: bool, answer: ProbeAnswer, delay: int, now: int, deadline: int): ProbeOutcome =
  if (not(probeStarts(budget, reported))) ProbeSkipped
  else match answer {
    | ProbeComplete => ProbeDiscovered
    | ProbeIncomplete => ProbeNoDiscovery
    | ProbeRateLimited => if (delay < 0) ProbeFailed else if (now + delay >= deadline) ProbeCheckpointed else ProbeWaitedNoDiscovery
    | ProbeForbidden => ProbeFailed }
pure def lawProbeKeepsFallbackPoint(budget: Budget, reported: bool): bool =
  probeStarts(budget, reported) implies availableCost(budget) - 1 >= 1
pure def lawProbeNeverWaitsForBudget(budget: Budget, answer: ProbeAnswer, delay: int, now: int, deadline: int): bool =
  availableCost(budget) < probeCost implies probeOutcome(budget, true, answer, delay, now, deadline) == ProbeSkipped
pure def lawUnreportedLimitSkipsProbe(budget: Budget, answer: ProbeAnswer, delay: int, now: int, deadline: int): bool =
  probeOutcome(budget, false, answer, delay, now, deadline) == ProbeSkipped
pure def lawRateLimitedProbeDiscoversNothing(budget: Budget, reported: bool, delay: int, now: int, deadline: int): bool =
  probeOutcome(budget, reported, ProbeRateLimited, delay, now, deadline) != ProbeDiscovered
pure val reportedValues = Set(true, false)
pure val answerValues = Set(ProbeComplete, ProbeIncomplete, ProbeRateLimited, ProbeForbidden)
pure val delayValues = Set(-1, 0, 60000)
pure val deadlineValues = Set(1000, 2000000000)
```

### Simulation samples include repeated cursors, count changes and blocked items

```quint
pure val human: Item = { id: 1, kind: PullRequestItem, open: true, author: HumanAuthor, diffAvailable: true, hasAssignee: false,
  claimed: false, draft: false, reviewRequested: false, approved: false, changesRequested: false,
  securityLabel: false, humanGated: false, epic: false, contributorReady: true, blockedLabel: false }
pure val emptyPage: Page = { cursor: 0, next: 0, totalCount: 0, items: List() }
pure val collectedProject: ProjectView = { registered: true, paused: false, retired: false, legacy: false, quarantined: false }
pure val eval_witness_sometimesEmptyReady = (("begin", collectedProject, 0), ("recordPage", emptyPage), "finish")
pure val eval_witness_sometimesOnePageReady = (("begin", collectedProject, 0),
  ("recordPage", { cursor: 0, next: 0, totalCount: 1, items: List({ ...human, id: 4, hasAssignee: true }) }), "finish")
pure val eval_witness_sometimesIncomplete = (
  ("begin", collectedProject, 0),
  ("recordPage", { cursor: 0, next: 5, totalCount: 2, items: List(human) }),
  ("recordCountChange", { cursor: 5, next: 0, totalCount: 3, items: List({ ...human, id: 3 }) }),
  ("recordPage", { cursor: 0, next: 5, totalCount: 2, items: List(human) }),
  ("recordCountChange", { cursor: 5, next: 0, totalCount: 3, items: List({ ...human, id: 3 }) })
)
pure val eval_witness_sometimesRetriedComplete = (
  ("begin", collectedProject, 0),
  ("recordPage", { cursor: 0, next: 5, totalCount: 2, items: List(human) }),
  ("recordCountChange", { cursor: 5, next: 0, totalCount: 3, items: List({ ...human, id: 3 }) }),
  ("recordPage", emptyPage),
  "finish"
)
pure val eval_witness_sometimesRetainedButNotOffered = (
  ("begin", collectedProject, 0),
  ("recordPage", { cursor: 0, next: 5, totalCount: 2, items: List(human) }),
  ("recordPage", { cursor: 5, next: 0, totalCount: 2, items: List({ ...human, id: 2, author: UnknownAuthor }) }),
  "finish"
)
pure val pageValues = Set(
  { cursor: 0, next: 5, totalCount: 2, items: List(human) },
  { cursor: 5, next: 0, totalCount: 2, items: List({ ...human, id: 2, author: UnknownAuthor }) },
  { cursor: 5, next: 0, totalCount: 3, items: List({ ...human, id: 3 }) },
  { cursor: 0, next: 0, totalCount: 1, items: List({ ...human, id: 4, hasAssignee: true }) },
  { cursor: 5, next: 5, totalCount: 2, items: List(human) },
  emptyPage)
pure val projectValues = Set({ registered: true, paused: false, retired: false, legacy: false, quarantined: false },
  { registered: true, paused: true, retired: false, legacy: false, quarantined: false },
  { registered: true, paused: false, retired: false, legacy: true, quarantined: false })
pure val lowerDayValues = Set(0, 1, 2)
pure val iValues = Set(human, { ...human, author: UnknownAuthor }, { ...human, diffAvailable: false }, { ...human, epic: true },
  { ...human, open: false }, { ...human, kind: IssueItem, contributorReady: false }, { ...human, kind: IssueItem },
  { ...human, blockedLabel: true, hasAssignee: true })
```

## Story: Reapply the current bands to eligible unpaid September and October work only

> As a contributor, I want my unpaid September and October 2026 work scored
> by the current size and review bands, without anyone's approved or paid
> award changing.

### The band reapplication touches only eligible unpaid work from 1 September through 31 October 2026

PRD section 7, "Historical scoring and source integrity". The reapplication appends
a reassessment for eligible unpaid work that occurred in September or
October 2026. Approved, scheduled, paid and frozen awards keep their
original Points and terms; work outside those months and ineligible work keep
their recorded Points. Source IDs, occurrence times and eligibility and
penalty dates are retained, so the reapplication changes only the Points.

```quint
type AwardStage = UnpaidAward | ApprovedAward | ScheduledAward | PaidAward | FrozenAward
type BandedWork = { source: int, occurredAt: int, eligible: bool, stage: AwardStage, points: int }
pure def septemberOrOctober(at: int): bool = at >= P::september2026Start and at < P::november2026Start
pure def reapplicable(w: BandedWork): bool = septemberOrOctober(w.occurredAt) and w.eligible and w.stage == UnpaidAward
pure def reapplyBands(w: BandedWork, currentBandPoints: int): BandedWork =
  if (reapplicable(w)) { ...w, points: currentBandPoints } else w
pure def lawReapplicationOnlyUnpaidSeptemberOctober(w: BandedWork, currentBandPoints: int): bool =
  reapplyBands(w, currentBandPoints) != w implies reapplicable(w)
pure def lawSettledAwardsUnchanged(w: BandedWork, currentBandPoints: int): bool =
  w.stage != UnpaidAward implies reapplyBands(w, currentBandPoints) == w
pure def lawIdentityAndDatesKept(w: BandedWork, currentBandPoints: int): bool =
  reapplyBands(w, currentBandPoints).source == w.source and reapplyBands(w, currentBandPoints).occurredAt == w.occurredAt
    and reapplyBands(w, currentBandPoints).eligible == w.eligible and reapplyBands(w, currentBandPoints).stage == w.stage
pure val workSample: BandedWork = { source: 1, occurredAt: 2432105, eligible: true, stage: UnpaidAward, points: 10 }
pure val wValues = Set(workSample, { ...workSample, stage: PaidAward }, { ...workSample, stage: FrozenAward },
  { ...workSample, stage: ApprovedAward }, { ...workSample, stage: ScheduledAward }, { ...workSample, eligible: false },
  { ...workSample, occurredAt: 2431999 }, { ...workSample, occurredAt: 2432200 })
pure val currentBandPointsValues = Set(10, 20)
```

## Story: Delta collection

### A tolerant collection counts an unmerged pull request it cannot credit and reads it in full only when something can depend on it

Proposed 28 December 2026; the operator's merge approves it. Slopbot sizes only
merged pull requests, so a pull request closed without a merge earns review
credit only when an assessment of it, alone or in a joint group, already exists. In `full` and
`delta` collections an unmerged pull request is therefore counted first: its
number, title, text, author, labels, head and times are asked 100 to a query,
and its reviews, comments, files, line counts and linked issues are not. A
counted pull request keeps its row in the census, the outcome list, the value
coverage and the work queue, and a penalty on it still counts. It is read in
full when any of these hold:

- it is one of the 500 most recently updated open pull requests of its
  repository;
- it was opened before the payment review policy instant, so one of its
  reviews could be older than that instant;
- once the value decisions of the run are known, it is closed and any single
  or joint decision other than a missing one names it. It is read then, before
  assembly. One whose update time moved in between is scored as it was when it
  was counted, without the comments and reviews made since, and one whose
  update time or head moved is read again by the next run. One closed at another
  time keeps its count and is held;
- a delta counted it and it has more than 20 comments or 20 reviews. A delta
  also asks for the text of its comments and of its reviews and keeps what names
  another item, so a merged pull request named there is read again. A comment on
  a line of code is not asked for: a merged pull request named only there waits
  for the next full read, unless a search or the event log finds it first.

A closed pull request that carries a decision and could not be read in full
is held at assembly by name, like any other item that stops it, in every month
from its opening to its closing that its reviews could count in, so its reviewers' credit waits and is never
dropped. A decision set aside by the value stage counts as a decision. Run
evidence is verified for open pull requests read in full. Reviews of a counted
pull request are not in the activity counts or in the list of reviews that did not score. A closed list
is searched by id alone, because asking for line counts on every result makes
GitHub give up on the page. A `strict` collection counts none and reads every
one in full.

```quint
pure val openReadWhole = 500
type UnmergedRead = ReadWhole | ReadCounted
pure def unmergedRead(tolerant: bool, openPull: bool, place: int, reviewedBeforePolicy: bool, decided: bool): UnmergedRead =
  if (not(tolerant) or decided or reviewedBeforePolicy or (openPull and place < openReadWhole)) ReadWhole else ReadCounted
pure def lawStrictCountsNone(openPull: bool, place: int, reviewedBeforePolicy: bool, decided: bool): bool =
  unmergedRead(false, openPull, place, reviewedBeforePolicy, decided) == ReadWhole
pure def lawDecidedIsReadWhole(tolerant: bool, openPull: bool, place: int, reviewedBeforePolicy: bool): bool =
  unmergedRead(tolerant, openPull, place, reviewedBeforePolicy, true) == ReadWhole
pure def lawOlderThanThePolicyIsReadWhole(tolerant: bool, openPull: bool, place: int, decided: bool): bool =
  unmergedRead(tolerant, openPull, place, true, decided) == ReadWhole
pure def lawUndecidedClosedIsCounted(place: int): bool = unmergedRead(true, false, place, false, false) == ReadCounted
pure val placeValues = Set(0, 499, 500)
```

### A base is used only when its digests match and its last full read is under 8 days old

Operator decision, 12 December 2026. A successful collection may save what it
read as a base file (`slop-collection-base-v2`) so that the next collection
re-reads only what changed since it. The file is written and read in
blocks, so its size is not bound by what one write can carry. The base records the time of its last
full read, the collection mode that produced it (`strict`, `full` or `delta`),
and the digests of the collector code, the collection rules and the project
registry it was read under. A later run uses the base only when the rules and
registry digests equal the run's own and the base's last full read is not more
than eight days before the run and not after it; otherwise it reads everything
again. Operator decision, 16 December 2026: the code digest is recorded but a
different one no longer refuses the base, because every fix to the collector
then cost a full read of many hours and no delta ever ran. The rules digest
covers a collection read version, raised by hand when the meaning or shape of
what a collection stores changes, and the attribution and
accepted-implementation rule versions, which are raised by hand as they are
for the collection memo; a re-pinned hash of those rules without a version
raised refuses nothing. The one-in-fifty audit and the weekly full read
still catch a saved answer the new code would read differently. The registry
digest covers each collected repository's id, owner, name, node id,
integration branch, project and aliases, so an edited description refuses
nothing. Operator decision, 21 December 2026: when the digests differ and the
only difference is that repositories were added, the base is still used,
because listing one repository cost a full read of all of them. The run proves
it from the registry the base itself holds: that registry's own digest is the
one recorded for the base, every repository in it is registered now with the
same id, owner, name, node id, integration branch, project and aliases, and the
base holds a collection for each. An added repository may share no node id, id,
name or alias with one the base knows. The order repositories are listed in
decides nothing. A repository that was removed, renamed, moved to another
branch or project, or given another node id or alias, alone or beside an
addition, still reads everything. The file is written and read in parts, with an item held in several
lists written once, so its size is not bounded by the longest text the runtime
can hold. A base the
run cannot decode is not used either, and assembly, scoring, attribution and
value rules are unchanged by it.

```quint
pure val baseMaxAgeMs = 691200000
type RegistryRelation = RegistrySame | RegistryOnlyAdded | RegistryChanged
pure def registryRelation(everyBaseRepositoryKept: bool, anyAdded: bool, addedAreNew: bool): RegistryRelation =
  if (not(everyBaseRepositoryKept)) RegistryChanged
  else if (not(anyAdded)) RegistrySame
  else if (addedAreNew) RegistryOnlyAdded
  else RegistryChanged
pure def lawAnyOtherRegistryChangeIsAChange(anyAdded: bool, addedAreNew: bool): bool =
  registryRelation(false, anyAdded, addedAreNew) == RegistryChanged
pure def lawAddedRepositoryIsNeverOneTheBaseKnows(everyBaseRepositoryKept: bool): bool =
  registryRelation(everyBaseRepositoryKept, true, false) == RegistryChanged
type BaseVerdict = BaseFromFuture | BaseUsable | BaseTooOld | BaseRulesChanged | BaseRegistryChanged
pure def baseVerdict(ageMs: int, rulesSame: bool, registry: RegistryRelation): BaseVerdict =
  if (ageMs < 0) BaseFromFuture
  else if (ageMs > baseMaxAgeMs) BaseTooOld
  else if (not(rulesSame)) BaseRulesChanged
  else if (registry == RegistryChanged) BaseRegistryChanged
  else BaseUsable
pure def lawBaseUsableOnlyWhenEverythingMatches(ageMs: int, rulesSame: bool, registry: RegistryRelation): bool =
  baseVerdict(ageMs, rulesSame, registry) == BaseUsable implies
    (ageMs >= 0 and ageMs <= baseMaxAgeMs and rulesSame and registry != RegistryChanged)
pure def lawMatchingFreshBaseIsUsable(ageMs: int, registry: RegistryRelation): bool =
  (ageMs >= 0 and ageMs <= baseMaxAgeMs and registry != RegistryChanged) implies baseVerdict(ageMs, true, registry) == BaseUsable
pure def lawOldBaseIsNeverUsable(ageMs: int, rulesSame: bool, registry: RegistryRelation): bool =
  ageMs > baseMaxAgeMs implies baseVerdict(ageMs, rulesSame, registry) == BaseTooOld
pure val ageMsValues = Set(-1000, 0, 691199000, 691200000, 691201000)
```

### A delta reads every item that search, the event log, the open list or the dirty list names as changed since the base, and every item a base record relates to one

Operator decision, 12 December 2026. A delta run finds what changed since
the base from a time 15 minutes before the earlier of the base's cutoff and
the time the base was produced, so a base collected to a cutoff before its
own start loses nothing that changed in between. It takes the
union of four sources, so that no single hint is trusted alone: a GitHub
search per repository for pull requests and for issues updated since that
time; every pull request and issue, and every review and comment, named by
an event-log record after the sequence the base read up to; the open pull
requests and issues listed in full now, against the base's open records
(an item whose `updatedAt` or head differs, an item open in the base and not
now, and an item open now and absent from the base); and every id on the
base's dirty list. A page of the event log that fails is asked for twice
more. An event log that still cannot be read leaves the run on the
other three sources and is reported as unread; it never stops the run. The
union is then closed over the relations the base's records hold: every
member of a joint work unit or held work unit that names a changed item,
every item a changed item's text or links name and every item that names
it (cross-references, reverts, "fixes" and "closes"), issues and the pull
requests that close or reference them, pull requests sharing a commit, an
accepted implementation digest or a retained commit credit with a changed
one, and the item that owns a changed review or comment. Every item the
closure reaches through a group, and every changed item, is followed one
reference step (what its own text and links name, and what names it); an
item reached only through a reference is not followed further by
reference. An item the base holds that the closure reaches only through a
reference the base's own records already hold is carried from the base and
not read again: its own update time, head and state did not change, or a
source above would have named it, and a mention that was already in the
base is already in its record. A mention a changed item's new text adds, and
a link to an item the base does not hold, are still read (operator decision,
17 December 2026: of 38,123 ids one delta read, 13,519 were pull requests
reached only through such a mention). An event-log record that carries a repository node id is matched
to a registered repository by that id alone; a record without one is
matched by the registered name or an alias, because a wrong match can only
cause more reading. When a relation
cannot be told from the base, the delta reads more, never less. Pull
requests merged and items closed since that time and up to the run's
cutoff are listed as new, and base items merged or closed before the
window's start leave it. A count that changes while the open list or a
search is read is read once more; if it changes again, the ids read are
kept, and an open set needs no mark, because the next run compares it in full;
a search that changes again also puts a marker for its range on the dirty
list. Every search-range marker on the base's dirty list is listed again in
full, and every item it finds that the base does not hold is read (operator
decision, 12 December 2026). A repository added to the registry since the base
is read in full (operator decision, 21 December 2026): its merged and closed
items are searched from the window's start, as a full read searches them, and
every open item it lists is read. Those items are changed items like any
other, so an item of another repository that names one, or that one names, is
read again too. The run names the added repositories in one line. An added
repository that GitHub answers with a node the base already holds, or that a
second added one resolves to, stops the delta and the run reads everything.

```quint
pure val deltaLookbackMs = 900000
pure def changedSinceMs(producedAtMs: int, cutoffAtMs: int): int =
  (if (cutoffAtMs < producedAtMs) cutoffAtMs else producedAtMs) - deltaLookbackMs
pure def acceptedSearchFromMs(added: bool, sinceMs: int, windowFromMs: int): int = if (added) windowFromMs else sinceMs
pure def lawAddedRepositoryIsSearchedFromTheWindowStart(sinceMs: int, windowFromMs: int): bool =
  acceptedSearchFromMs(true, sinceMs, windowFromMs) == windowFromMs
type ListingOutcome = ListingComplete | ListingRepeated | ListingDirty
pure def listingOutcome(attempt: int, countChanged: bool): ListingOutcome =
  if (not(countChanged)) ListingComplete else if (attempt < 2) ListingRepeated else ListingDirty
pure def lawLookbackPrecedesTheBase(producedAtMs: int, cutoffAtMs: int): bool =
  changedSinceMs(producedAtMs, cutoffAtMs) < producedAtMs
pure def lawLookbackPrecedesTheCutoff(producedAtMs: int, cutoffAtMs: int): bool =
  changedSinceMs(producedAtMs, cutoffAtMs) < cutoffAtMs
pure def lawListingRepeatsOnlyOnce(attempt: int, countChanged: bool): bool =
  attempt >= 2 implies listingOutcome(attempt, countChanged) != ListingRepeated
pure def lawUnchangedCountCompletes(attempt: int): bool = listingOutcome(attempt, false) == ListingComplete
pure val producedAtMsValues = Set(0, 900000, 1765519200000)
pure val cutoffAtMsValues = Set(0, 900000, 1765519100000, 1765519200000)
pure val sinceMsValues = Set(0, 1765519200000)
pure val windowFromMsValues = Set(0, 1762495200000)
```

### A delta replaces every item it read again by node id, carries the rest of the base and drops what left the window

Operator decision, 12 December 2026. A delta reads its changed set again with
the hydration code a full read uses and merges the result into the base. An
item read again replaces the base's record of the same node id; if the read
finds it no longer merged, closed or open within the window, it is dropped.
Every base item not read again is carried unchanged. Merged pull requests are
read again by id 25 to a query and at most two queries at a time (operator
decision, 19 December 2026: GitHub gave up on queries of 100 that ask for
every pull request's line counts, one at a time they took an hour, and four at
a time met GitHub's secondary limit, which allows GraphQL 60 seconds of server
time a minute, within five minutes). The
answers are joined in the order asked, and what a query found gone or
unreadable is recorded in that order too, so the result does not depend on
which answer came first. What was accepted for a merged pull request, and for
an earlier rewarded one, is asked the same way, 25 to a query and at most two
at a time, joined in the order asked (operator decision, 19 December 2026:
two of three queries of 100 got no answer within GitHub's ten seconds). Each round says in one line how many ids were
merged, open or closed pull requests, issues or none of these, and how many
of the merged ones carry the `updatedAt` the base holds. A merged pull request,
closed pull request or closed issue whose merge or close time is now before
the window's start, or not before its end, leaves the merge, exactly as a
full read at the same cutoff would leave it out. Which merged pull requests
get full detail and which get a review-only record is decided again over the
merged set, with the base's review counts for carried pull requests and new
counts for those read again; a carried pull request whose kind of record
changes is read again, and so is a closed issue a merged pull request newly
closes. The relation closure is applied again to the merged records, and
every item it newly reaches is read too, until nothing new is reached; a
reference the base's records already held still carries an item the base
holds. Each
later round reads only the items newly reached, and those read earlier whose
kind of record changed, and adds them to what was already read. A delta reads
at most six rounds and at most 80,000 items again; past either limit it stops
and the run reads everything instead. Only items read in full count toward the
limit: an identifier that is a review, a comment or an item outside the window
is only looked up, and a counted pull request is only counted, 100 to a query
each (28 December 2026: a flood of unmerged pull requests put 91,598 changed
identifiers in one delta) (operator decision, 16 December 2026: the
limit was 5,000, and one six-hour delta now meets about 18,000 identifiers,
4,490 of them new pull requests; 17 December 2026: it was
40,000, and a delta ten hours after its base met 32,731). Which pull requests get full detail is
decided from the review counts known at that point, as a full read decides it
before hydration; the two can differ only when a review count changes while
the delta reads it, and the pull request whose kind then changes is read
again in the next round. The open list read this run decides which items are
open. Merging the same records read again a second time gives the same
result. Implementation
evidence, run evidence, value inputs and the feeds are then gathered over the
merged window as a full read gathers them, and assembly, scoring, attribution
and value rules are unchanged.

```quint
pure def inDeltaWindow(atMs: int, fromMs: int, toMs: int): bool = atMs >= fromMs and atMs < toMs
pure def baseKept(reread: bool, inWindow: bool): bool = inWindow and not(reread)
pure def presentAfterMerge(baseHas: bool, reread: bool, freshHas: bool, inWindow: bool): bool =
  (baseHas and baseKept(reread, inWindow)) or (reread and freshHas and inWindow)
pure def lawReadAgainNeverKeepsTheBase(inWindow: bool): bool = not(baseKept(true, inWindow))
pure def lawUntouchedInWindowIsCarried(baseHas: bool): bool = presentAfterMerge(baseHas, false, false, true) == baseHas
pure def lawLeftTheWindowIsDropped(baseHas: bool, reread: bool, freshHas: bool): bool =
  not(presentAfterMerge(baseHas, reread, freshHas, false))
pure val deltaMaxRounds = 6
pure val deltaMaxItems = 80000
type DeltaRound = DeltaReadOn | DeltaTooManyRounds | DeltaTooManyItems
pure def deltaRound(deltaRoundNumber: int, rereadCount: int, maxRounds: int, maxItems: int): DeltaRound =
  if (rereadCount > maxItems) DeltaTooManyItems else if (deltaRoundNumber > maxRounds) DeltaTooManyRounds else DeltaReadOn
pure def lawDeltaReadsAtMostSixRounds(deltaRoundNumber: int, rereadCount: int): bool =
  deltaRound(deltaRoundNumber, rereadCount, deltaMaxRounds, deltaMaxItems) == DeltaReadOn implies deltaRoundNumber <= deltaMaxRounds
pure def lawDeltaReadsAtMostEightyThousandItems(deltaRoundNumber: int, rereadCount: int): bool =
  deltaRound(deltaRoundNumber, rereadCount, deltaMaxRounds, deltaMaxItems) == DeltaReadOn implies rereadCount <= deltaMaxItems
pure val deltaRoundNumberValues = Set(1, 6, 7)
pure val rereadCountValues = Set(0, 80000, 80001)
pure def lawMergeIsIdempotent(baseHas: bool, reread: bool, freshHas: bool, inWindow: bool): bool =
  presentAfterMerge(presentAfterMerge(baseHas, reread, freshHas, inWindow), reread, freshHas, inWindow) ==
    presentAfterMerge(baseHas, reread, freshHas, inWindow)
```

### A delta reuses an unchanged item's saved answers and reads its journals, registry and feeds fresh

Operator decision, 12 December 2026. An item is unchanged in a delta when the
base holds it and the delta did not read it again; in a strict or full
collection no item is unchanged. For an unchanged merged pull request the
delta takes from the base the saved acceptance answer of its merge, and its
value decision while the Slopbot journal rows for it are exactly the base's
rows and every pull request its evidence relates to, including a carrier
that merged it, is unchanged too. A pull request a saved decision relates
to, as opposed to the decided pull request or a joint member, counts as
unchanged when the delta did not read it again, whether or not the base holds
it (operator decision, 17 December 2026). A decision whose evidence named a reference
that could not be read, or rests on an observed branch state, is never taken
from the base. A joint decision is taken from the base only while its own
journal rows, the latest record of every member's value history and the
availability of every member outside the window are what the base saw, and
no member and no pull request a member's evidence relates to was read again;
one member read again recomputes the decision for every member. The newest
sequence of the whole joint journal is not part of that comparison, because any
record for any other group advances it; a reused joint decision carries the
current one (operator decision, 17 December 2026). A saved
attribution answer is reused without checking its fences again only when its
pull request, every pull request it read and every reference it resolved in a
registered repository are unchanged and it recorded no other read; any other
saved answer is checked as before. The authors of a reused answer, the
implementation actors of a reused decision and every credited account are
still read live. Run evidence is verified fresh every run. The Slopbot value,
joint and work-unit journals, the registry, bans, penalties, trace
qualifications and evaluation feeds are read fresh every run. A base that
holds no saved acceptance answers cannot serve a delta, and the run reads
everything instead. Line proofs, the accepted line counts of a pull request
with several commits, are kept in the accepted implementation memo under the
exact commits and trees they read. A `full` or `delta` collection reuses a
saved proof and saves each proof it reads; a proof that could not be read is
read again next run. The memo's audit reads a sampled saved entry live: a line
proof, an implementation digest or what an earlier pull request was. A live
read that could not be made (a fetch refused or timed out, Git failed, or
GitHub gave no answer) is not a difference, and the saved entry is kept. A live
read that finds another answer, or finds that nothing can be proved, is a
difference: the run logs the repository and the pull request number, uses the
live answer from then on and replaces or drops only that entry, and every other
saved entry stays (operator decision, 18 December 2026). A `strict` collection reads every line proof live and
neither reuses nor saves one (operator decision, 12 December 2026), so its
reads and its result are those of a collection from before modes existed,
whatever the memo holds. A delta can differ from a full read at the same
cutoff in seven known ways, each corrected by the weekly full read: a mention
of an unchanged pull request from outside the window that does not change
its update time; a commit email that GitHub links to another account; an
item that changed but that search, the event log and the open list all
missed; a reused value decision whose context file or recovery source, read
at a pinned commit, would no longer be readable or would read differently;
an item whose own pages kept changing while the delta read it again, which
keeps the base's version for that run and is on the dirty list for the next;
an acceptance answer, saved in the base or reused on the value side,
for an unchanged pull request whose base branch history was rewritten
afterwards, which a full read would read again; and a reused value decision
that relates to a pull request the base does not hold and that changed
without search, the event log or the open list finding it.

```quint
pure def reusesSaved(delta: bool, inBase: bool, readAgain: bool): bool = delta and inBase and not(readAgain)
pure def lawStrictAndFullNeverReuse(inBase: bool, readAgain: bool): bool = not(reusesSaved(false, inBase, readAgain))
pure def lawReadAgainIsNeverReused(delta: bool, inBase: bool): bool = not(reusesSaved(delta, inBase, true))
pure def relatedUnchanged(delta: bool, readAgain: bool): bool = delta and not(readAgain)
pure def lawStrictAndFullNeverTrustRelated(readAgain: bool): bool = not(relatedUnchanged(false, readAgain))
pure def lawRelatedReadAgainIsNeverUnchanged(delta: bool): bool = not(relatedUnchanged(delta, true))
pure def decisionReused(unchangedItem: bool, sameRows: bool, memberReadAgain: bool): bool =
  unchangedItem and sameRows and not(memberReadAgain)
pure def lawChangedRowsRecompute(unchangedItem: bool, memberReadAgain: bool): bool =
  not(decisionReused(unchangedItem, false, memberReadAgain))
pure def lawMemberReadAgainRecomputes(unchangedItem: bool, sameRows: bool): bool =
  not(decisionReused(unchangedItem, sameRows, true))
type AuditedEntry = KeepSavedEntry | TakeLiveEntry | DropEntry
pure def auditedEntry(read: bool, provable: bool, same: bool): AuditedEntry =
  if (not(read) or (provable and same)) KeepSavedEntry else if (provable) TakeLiveEntry else DropEntry
pure def lawUnreadAuditKeepsTheEntry(provable: bool, same: bool): bool = auditedEntry(false, provable, same) == KeepSavedEntry
pure def lawADifferenceNeverKeepsTheEntry(provable: bool): bool = auditedEntry(true, provable, false) != KeepSavedEntry
pure def lawUnprovableEntryIsDropped(same: bool): bool = auditedEntry(true, false, same) == DropEntry
```

### A pull request read again whose record is the base's keeps its saved value decision

Operator decision, 19 December 2026. A delta reads again many pull requests
that did not change: an event from while the base was being read names them,
or they share a group with one that did. For value decisions and the saved
attribution answers checked with them, a pull request read again counts as
unchanged when everything the delta collected about it is what the base holds:
its census outcome with every commit, and its merged, closed unmerged or open
record with its text, files, reviews and comments where that record has them.
An equal `updatedAt` is part of that comparison and is never enough alone. It
still counts as changed when the base does not hold it, when it was left out,
failed or arrived malformed, when it is on the base's dirty list, the reread
list or this run's dirty list, when the event log was not read to its end, and
when an event logged since the base names it with a kind whose fields its
record does not hold, such as an inline review comment. A counted pull request
is compared by the fields a count reads, and an event about its reviews or
comments makes it changed. It also counts as
changed when any collected item mentions it, or it mentions one, that the base
did not relate to it, and when a pull request the base did not hold with that
commit now shares one of its commits. A new Slopbot record for it or its group,
and a pull request its saved decision relates to that did change, stop the
reuse as they do for an unchanged pull request. Everything else reads the
fresh record, the one in fifty live check samples these pull requests with the
unchanged ones, and a `strict` or `full` collection is not affected.

A value decision also rests on things no collected record holds: the text of
inline review comments, the diffs and merge commit at the recorded commits,
the base branch's commit and protection, the incoming references GitHub lists
from outside the window or from a repository that is not collected, and the
state of a related pull request outside the window. They are trusted as they
are for an unchanged pull request, with the same corrections. The run logs how
many pull requests kept their decision this way and why the rest did not, how
many single decisions and joint groups were reused or made again and why, how
many pull requests needed evidence, and how many REST requests counted against
the hourly limit beside the ones GitHub answered 304.

```quint
pure def recordUnchanged(equal: bool, dirty: bool, eventsShown: bool, newReference: bool): bool =
  equal and not(dirty) and eventsShown and not(newReference)
pure def readDifferently(readAgain: bool, sameRecord: bool): bool = readAgain and not(sameRecord)
pure def lawDifferentRecordIsChanged(dirty: bool, eventsShown: bool, newReference: bool): bool =
  not(recordUnchanged(false, dirty, eventsShown, newReference))
pure def lawDirtyRecordIsChanged(equal: bool, eventsShown: bool, newReference: bool): bool =
  not(recordUnchanged(equal, true, eventsShown, newReference))
pure def lawUnshownEventIsChanged(equal: bool, dirty: bool, newReference: bool): bool =
  not(recordUnchanged(equal, dirty, false, newReference))
pure def lawNewReferenceIsChanged(equal: bool, dirty: bool, eventsShown: bool): bool =
  not(recordUnchanged(equal, dirty, eventsShown, true))
pure def lawUnreadIsNeverDifferent(sameRecord: bool): bool = not(readDifferently(false, sameRecord))
```

### A collection reads a base only for a delta, reads everything when the base cannot serve it, and saves a base only after it succeeded

Operator decision, 12 December 2026. `SLOP_COLLECTION_MODE` names what a
collection run is asked to do: `strict` (the default when unset), `full`,
`delta` or `verify`; any other value stops the run before it reads anything.
The separate `SLOP_COLLECTION_FULL` switch disables [collection memo](./collectionMemo.md)
reuse and forces verification of [kept node answers](./keptNodeAnswers.md)
when configured. The release workflow leaves `SLOP_COLLECTION_MODE` unset,
so its collections default to `strict`.
A `strict` or `full` run never reads a base. A `delta` or `verify` run reads
the base named by `SLOP_COLLECTION_BASE` and reads everything instead, in
`full` mode, saying why in one line, when there is no base file, when the
base cannot be decoded, when the run cannot tell whether a discard marker
lies beside it (it says "the base's discard marker could not be read"), when
one does (the file named
like the base with `.discard` appended, which the runner writes when a run
could not write its reread list; the run says "discarded after an audit
mismatch" and never removes the marker itself, the runner does when it makes a
new base current), when the base's reread list cannot be read, when
the base is not usable (older than 8 days, a
last full read in the future, another rules digest, or a registry that
changed in any way but added repositories),
when the base lacks a section the delta needs (its saved acceptance answers,
or a saved decision in an older shape, which is then simply not reused), and
when the delta stops itself (more than six rounds or 80,000 items read again,
or a repository whose node id on GitHub is not the one the registry records,
which a full read does not compare unless the repository was renamed, or an
added repository whose node the base already holds).
A delta or verify run that read everything records `full` everywhere it
records a mode. The
code digest of a base is the collection memo's code digest, and its rules
digest covers the collection read version and the pinned attribution and
accepted-implementation rule digests. The run writes a base only after its snapshot was written, and only
to `SLOP_COLLECTION_BASE_OUT`, which may not name the base it read: the runner
makes it the current base after the batch is imported and published, so a
base saved by a run that never published is never used. The new base records
the mode actually used, the time the run started (its `producedAt`, from which
the next delta's search looks back), the event-log sequence read up to before
the listing began (0 when the log could not be read, said in one line, so the
next delta reads the log from its start and still has its search and open
list), the time of its last full read (this run's start for a
`strict` or `full` run, carried from the base for a delta) and the run's own
dirty list: every item and every search-range marker that changed while it
was read, which the next run reads first. A `strict` run behaves exactly as
before and also saves a base when `SLOP_COLLECTION_BASE_OUT` is set. The
published snapshot of a `full` or `delta` collection records that mode as
`source.collectionMode`; a `strict` snapshot carries no label, which the import
reads as `strict`, so strict output is unchanged.

```quint
type RequestedMode = AskStrict | AskFull | AskDelta | AskVerify
type BaseStatus = BaseMissing | BaseCannotServe | BaseServes
type CollectionPlan = PlanStrict | PlanFull | PlanDelta | PlanVerify
pure def collectionPlan(requested: RequestedMode, base: BaseStatus): CollectionPlan =
  if (requested == AskStrict) PlanStrict
  else if (requested == AskFull) PlanFull
  else if (base != BaseServes) PlanFull
  else if (requested == AskDelta) PlanDelta
  else PlanVerify
pure def baseSaved(succeeded: bool, auditFinished: bool): bool = succeeded and auditFinished
pure def lawOnlyDeltaOrVerifyUsesABase(requested: RequestedMode, base: BaseStatus): bool =
  (collectionPlan(requested, base) == PlanDelta or collectionPlan(requested, base) == PlanVerify) implies
    ((requested == AskDelta or requested == AskVerify) and base == BaseServes)
pure def lawUnusableBaseReadsEverything(requested: RequestedMode, base: BaseStatus): bool =
  (base != BaseServes and requested != AskStrict) implies collectionPlan(requested, base) == PlanFull
pure def lawFailedRunSavesNoBase(auditFinished: bool): bool = not(baseSaved(false, auditFinished))
```

### A full read is saved before its last steps, and a later run finishes from it

Operator decision, 16 December 2026. From 11 to 16 December every full read
ended on one refused record after 5 to 13 hours, and each failure threw away
everything it had read. A `full` or `strict` run given
`SLOP_COLLECTION_SAVEPOINT_OUT` now writes what it has read to that file
(`slop-collection-savepoint-v1`, the base file's encoding): a `full` run once
after the listing, accepted-implementation evidence and run evidence, and
both modes once more when everything is read and only assembly and
publication checks remain, replacing the first. A savepoint that cannot be
written is said in one line and never stops the run. A run given
`SLOP_COLLECTION_RESUME` finishes that read instead of starting one, with the
code it now has: from the second savepoint it runs assembly and the
publication checks and reads nothing from GitHub again; from the first it
reads the value histories and what follows. It keeps the saved read's cutoff,
mode, event-log sequence, start time and dirty list, so its snapshot and its
base are the ones the first run would have written, and the next delta looks
back to the first run's start. The saved read is used only when it is at most
three days old and not from the future, was read under the run's own rules and
registry digests, and, when the run is asked to be `strict`, was itself
`strict`; otherwise the run says why in one line and reads as asked. A
`strict` run saves no first savepoint, because its value histories must be
read against the census of the same run. Operator decision, 17 December 2026:
a delta saves the second savepoint too, before it assembles and before its
audit, because a delta of 30,000 items reads for hours. A run that finishes a
delta publishes it as a `delta`, runs no audit, since the first pass's reuse is
not in the file, and therefore saves no base and writes no marker: the old base
stays and the next delta looks back to it. A delta saves no first savepoint,
and the delta half of a `verify` run saves none.

```quint
pure val savedReadMaxAgeMs = 259200000
type ResumeVerdict = ResumeUsable | ResumeFromFuture | ResumeTooOld | ResumeRulesChanged | ResumeRegistryChanged | ResumeNotStrict
pure def resumeVerdict(ageMs: int, rulesSame: bool, registrySame: bool, strictAsked: bool, strictSaved: bool): ResumeVerdict =
  if (ageMs < 0) ResumeFromFuture
  else if (ageMs > savedReadMaxAgeMs) ResumeTooOld
  else if (not(rulesSame)) ResumeRulesChanged
  else if (not(registrySame)) ResumeRegistryChanged
  else if (strictAsked and not(strictSaved)) ResumeNotStrict
  else ResumeUsable
pure def lawStrictFinishesOnlyAStrictRead(ageMs: int, rulesSame: bool, registrySame: bool): bool =
  resumeVerdict(ageMs, rulesSame, registrySame, true, false) != ResumeUsable
pure def lawSavedReadIsFreshAndUnderTheSameRules(ageMs: int, rulesSame: bool, registrySame: bool, strictAsked: bool, strictSaved: bool): bool =
  resumeVerdict(ageMs, rulesSame, registrySame, strictAsked, strictSaved) == ResumeUsable implies
    (ageMs >= 0 and ageMs <= savedReadMaxAgeMs and rulesSame and registrySame)
pure def lawFreshSavedReadIsFinished(ageMs: int, strictSaved: bool): bool =
  (ageMs >= 0 and ageMs <= savedReadMaxAgeMs) implies resumeVerdict(ageMs, true, true, strictSaved, strictSaved) == ResumeUsable
```

### A verify run compares a delta with a full read at the same cutoff and publishes the full read

Operator decision, 12 December 2026. A `verify` run first collects a delta
from the base to a side file that is never published, then a full read at
the same cutoff. The delta half opens its own copies of the collection and
accepted-implementation memos from their files and never writes them, and
reads no kept GitHub answers, so nothing it records changes what the full
half reads; it runs no audit of its own. Both halves spend the same GitHub
allowance: when the delta half leaves fewer GraphQL points than a full read
needs to start, the full half waits for the window to reset, saying so in one
line, instead of stopping. The run compares the two snapshots' scored sections (leaders,
ledger, attributions, attribution coverage, value-assessment coverage,
review exclusions and penalties; never opportunities, the work queue, times
or source metadata) item by item, prints `delta compare: N differences` with
the first 20 differing sections and node ids, and counts separately the
differences on items either half put on its dirty list, which are excused.
It publishes the full read, labelled `full`. Operator decision, 12 December
2026: when the comparison finds no difference that is not excused, the base
it saves is the delta half's collection, recorded as `delta` with the time
of the last full read carried from the base it used and the dirty lists of
both halves, so the next verify run compares a delta built on a delta with
a full read, as production chains deltas for up to eight days. When a
difference remains, or the delta half did not finish, it saves its base from
the full read. The delta half's side file is removed when the run ends. A
verify run without a usable base reads everything and compares nothing.

```quint
type DifferenceVerdict = Agrees | ExcusedDifference | Differs
pure def differenceVerdict(differs: bool, excused: bool): DifferenceVerdict =
  if (not(differs)) Agrees else if (excused) ExcusedDifference else Differs
pure def lawExcusedNeverCountsAsADifference(differs: bool): bool = differenceVerdict(differs, true) != Differs
pure def lawUnexcusedDifferenceCounts(excused: bool): bool = (not(excused)) implies differenceVerdict(true, excused) == Differs
type VerifyBase = BaseFromDeltaHalf | BaseFromFullHalf
pure def verifyBase(compared: bool, differs: bool): VerifyBase =
  if (compared and not(differs)) BaseFromDeltaHalf else BaseFromFullHalf
pure def lawOnlyACleanComparisonChainsTheDelta(compared: bool, differs: bool): bool =
  (verifyBase(compared, differs) == BaseFromDeltaHalf) == (compared and not(differs))
```

### A delta reads one in fifty unchanged merged pull requests live, and the next delta reads again what scored differently

Operator decision, 12 December 2026. A delta samples one in fifty of the
unchanged merged pull requests it carries, by a hash of the node id and the
cutoff, so the sample moves from run to run. After the delta's own answers
are gathered it gathers them a second time, taking every answer from the
first pass except the sample's, which it reads live through every path that
reuses a saved answer: the saved acceptance answer, the attribution memo
entry, the single and joint value decisions, the saved line proof and the saved
implementation digest, the last two of which stand when their live read could
not be made (operator decision, 18 December 2026). The first pass's
answers include the ones that proved nothing: an implementation digest, a line
proof or an earlier pull request that could not be proved, and, kept apart from
it, one that could not be read, so an unsampled pull request is never computed
again. What a sampled pull request needs is read live with it and is never
carried: every pull request of the window with the same counts of files, added
and deleted lines, which duplicate checking compares it with, and every
earlier pull request with those counts or that owns one of its commits
(operator decision, 19 December 2026). Values are read again only for the
sample and for every pull request in a joint group with a sampled one, from
the first pass's copy of the value journals
([history read-ahead](../slopbot/historyReadAhead.md), "A collection answers
every history page from one copy of each repository's journals when the feed
serves them"). Every other decision, hold, credit, held group and context pull
request, and the source facts of the snapshot, are the first pass's own, so a
record published while the collection ran cannot change what the second pass
assembles outside the sample. A pull request the second pass finds
unavailable is added to the ones the first pass found
(operator decision, 19 December 2026). It
assembles both and compares each sampled item's scored result. A difference
on an item GitHub reports updated since the time the delta looked back to is
excused, and so is a difference on an item whose value history has other rows
in the second pass, because Slopbot recorded a value between the two passes,
which can happen only when the journals could not be copied
(operator decision, 17 December 2026); any other difference is an audit mismatch: the run logs the node id
and the paths whose answers differ and publishes the first pass as usual.
Operator decision, 17 December 2026, replacing the one of 12 December that
discarded the base and read everything: the next delta reads again only the
mismatched pull requests and everything a base record relates to them. The
run puts the mismatched node ids on the dirty list of the base it saves,
drops their entries from the attribution memo it writes, and writes a reread
list beside the base it read (the base's name with `.reread` appended: that
base's `producedAt` and the node ids, joined to the ones already listed for
it), so a base that is never made current is not used without them. A delta
adds the list's node ids to its base's dirty list when the list names that
base's `producedAt`, and ignores a list for another base. When a list cannot
be read, the run says so and reads everything; when one cannot be written, the
run says "the reread list could not be written" and the runner marks the base
discarded. A wider fault than the sample showed can stay published until the
next full read; a month's payouts read only a `strict` batch, which reuses no
base. When the second pass itself cannot finish (a read failed), the
run logs `delta audit: could not finish (<error>)` and what stopped it, and
so does an assembly that stops (operator decision, 19 December 2026),
publishes the first pass,
saves no base and writes no marker, so the old base stays and the next run is
a larger delta. Operator decision, 12 December 2026: a pass that fails after
its live read of the sample's acceptance answers, line proofs and
implementation digests has already found one that differs from the saved
answer, on an item not updated since the delta looked back, keeps that
finding: it is an audit mismatch, with the reread list, even though
the scored comparison was never reached. Because that pass did not finish, the
run saves no base, and the old one stays with its list. The run logs one line,
`delta audit: sampled N, mismatches M, excused K`. The memos' own one-in-fifty
audits are unchanged.

```quint
pure val deltaAuditOneIn = 50
pure def auditSampled(sample: int): bool = sample % deltaAuditOneIn == 0
pure def answerCarried(neededBySample: bool, answered: bool): bool = answered and not(neededBySample)
pure def lawSampledEvidenceIsNeverCarried(answered: bool): bool = not(answerCarried(true, answered))
pure def lawAnsweredUnsampledIsCarried(answered: bool): bool = answerCarried(false, answered) == answered
pure def lawUnfinishedAuditSavesNoBase(succeeded: bool): bool = not(baseSaved(succeeded, false))
pure def lawUpdatedItemIsExcused(differs: bool): bool = differenceVerdict(differs, true) != Differs
pure val sampleValues = Set(0, 1, 49, 50, 100)
type AuditOutcome = AuditClean | AuditMismatched | AuditMismatchedUnfinished | AuditUnfinished
type BaseAfterRun = SaveNewBase | SaveNewBaseRereading | KeepOldBase | KeepOldBaseRereading
pure def baseAfterAudit(audit: AuditOutcome): BaseAfterRun =
  if (audit == AuditClean) SaveNewBase
  else if (audit == AuditMismatched) SaveNewBaseRereading
  else if (audit == AuditMismatchedUnfinished) KeepOldBaseRereading
  else KeepOldBase
pure def lawUnfinishedAuditKeepsTheOldBase(audit: AuditOutcome): bool = (audit == AuditUnfinished) implies baseAfterAudit(audit) == KeepOldBase
pure def auditOutcome(finished: bool, mismatched: bool): AuditOutcome =
  if (mismatched and finished) AuditMismatched
  else if (mismatched) AuditMismatchedUnfinished
  else if (finished) AuditClean
  else AuditUnfinished
pure def lawAMismatchIsAlwaysReadAgain(finished: bool): bool =
  baseAfterAudit(auditOutcome(finished, true)) == (if (finished) SaveNewBaseRereading else KeepOldBaseRereading)
pure def lawFailureWithoutAMismatchKeepsTheOldBase(mismatched: bool): bool =
  not(mismatched) implies baseAfterAudit(auditOutcome(false, mismatched)) == KeepOldBase
pure def lawOnlyAFinishedAuditSavesABase(audit: AuditOutcome): bool =
  (baseAfterAudit(audit) == SaveNewBase or baseAfterAudit(audit) == SaveNewBaseRereading) implies (audit == AuditClean or audit == AuditMismatched)
```
