# Public record pages

The public `/record`, `/receipts` and `/earnings-board` pages (main `src/RecordPage.tsx`,
`src/ReceiptsPage.tsx`, `src/RecordLoad.tsx`, `src/lib/record-data.ts` and
`formal/models/ui/ui_record_pages.qnt` at `bd8ab0f67`): both pages read one
same-origin file, `/data/record.json`, through the shared public resource read
and never read GitHub or a chain; `/record` also reads the current registry
and this month's pool funding, as Home does, only to order its Pools
section. A failed read (no file, an HTTP error,
invalid JSON, or a shape without the fields the pages read) shows a
not-available message with Try again, never an empty record or zero amounts. A
ready `/receipts` page shows its published receipts, or the one empty sentence
when there are none. Leaving the page drops any pending answer (`life` counts
mounts). `/earnings-board` also reads the public list of
[members who chose to be named](../settlement/publicRecords.md#story-name-a-paid-member-on-the-earnings-board-only-with-their-consent).

`/buyback` reads the public [burn ledger](../fees/feeReport.md) the same way,
from `GET /api/v1/buyback/ledger` instead of the record file: a failed read
shows the ledger as not available with Try again, never as zero bought or
burned. A ready ledger shows its totals, verified fee-wallet balance or
Unavailable, and one page of transactions. The Older transactions link
opens the next page, with the original upper time carried by the public
cursor. The Newest transactions link starts a new traversal. The buyback
terms below the ledger do not wait on the read.

## Story: Read the public record and published payout receipts without mistaking failure for an empty record

> As a visitor, I want `/record` and `/receipts` to load `/data/record.json`,
> and `/buyback` to load the burn ledger, offer Try again when the read fails
> instead of showing zero amounts or an empty record, and drop any in-flight
> answer when I leave the page.

### A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers

Each mount starts a new lifetime (`life`) with a loading read (`pending` true,
`read` `RecordLoading`). A valid answer settles `read` to `RecordReady` with
its non-negative count of receipts, or of ledger sends on `/buyback` (`0`
shows `ShownEmpty`, positive shows `ShownReceipts`); an invalid or failed answer settles `read` to `RecordFailed`
with `receipts` `0` (`ShownUnavailable`) and enables `retry` up to three total
loads. On `/earnings-board` the read is the record together with the list of
named members, and either one failing fails it, so the board never shows a
month without its names or its payments. A ready page never retries. Remounting increments `life` (up to three
lifetimes in this bounded model), resets the
view to `RecordLoading`, and moves any in-flight read into `stale` so a later
`staleAnswer` is dropped without changing the current lifetime's view.

```quint
type RecordRead = RecordLoading | RecordReady | RecordFailed
type RecordShown = ShownLoading | ShownUnavailable | ShownEmpty | ShownReceipts
type RecordPage = { life: int, read: RecordRead, loads: int, receipts: int, stale: int, pending: bool }
pure val initial: RecordPage = { life: 1, read: RecordLoading, loads: 1, receipts: 0, stale: 0, pending: true }
pure def canAnswer(s: RecordPage, valid: bool, receipts: int): bool =
  s.pending and 0 <= receipts
pure def answer(s: RecordPage, valid: bool, receipts: int): RecordPage =
  { ...s, pending: false, read: if (valid) RecordReady else RecordFailed, receipts: if (valid) receipts else 0 }
pure def canRetry(s: RecordPage): bool = not(s.pending) and s.read == RecordFailed and s.loads < 3
pure def retry(s: RecordPage): RecordPage = { ...s, pending: true, read: RecordLoading, loads: s.loads + 1 }
pure def canRemount(s: RecordPage): bool = s.life < 3
pure def remount(s: RecordPage): RecordPage =
  { life: s.life + 1, read: RecordLoading, loads: s.loads, receipts: 0,
    stale: s.stale + (if (s.pending) 1 else 0), pending: true }
pure def canStaleAnswer(s: RecordPage): bool = s.stale > 0
pure def staleAnswer(s: RecordPage): RecordPage = { ...s, stale: s.stale - 1 }
pure def shown(s: RecordPage): RecordShown =
  if (s.read == RecordLoading) ShownLoading
  else if (s.read == RecordFailed) ShownUnavailable
  else if (s.receipts == 0) ShownEmpty
  else ShownReceipts
pure def alwaysLoadingMatchesPending(s: RecordPage): bool = s.pending == (s.read == RecordLoading)
pure def alwaysFailedShowsNoReceipts(s: RecordPage): bool = s.read == RecordFailed implies s.receipts == 0
pure def alwaysLoadsBounded(s: RecordPage): bool = s.loads <= 3
pure def alwaysStaleNonNegative(s: RecordPage): bool = s.stale >= 0
pure def alwaysReceiptsNonNegative(s: RecordPage): bool = s.receipts >= 0
pure def alwaysReadyNeverRetries(s: RecordPage): bool = s.read == RecordReady implies not(canRetry(s))
pure def sometimesValidRecordShowsReceipts(s: RecordPage): bool = shown(s) == ShownReceipts
pure def sometimesEmptyRecordShowsEmptySentence(s: RecordPage): bool = shown(s) == ShownEmpty
pure def sometimesFailedReadRecoversOnRetry(s: RecordPage): bool = shown(s) == ShownReceipts and s.loads >= 2
pure def sometimesRemountDropsStaleAnswer(s: RecordPage): bool = s.life >= 2 and s.pending and s.stale == 0
pure val validValues = Set(false, true)
pure val receiptsValues = Set(0, 1, 2)
pure val eval_witness_sometimesFailedReadRecoversOnRetry =
  (("answer", false, 0), "retry", ("answer", true, 1))
pure val eval_witness_sometimesRemountDropsStaleAnswer =
  ("remount", "staleAnswer")
```

## Story: Find the pools with money this month and learn what an unverified authority asks of its owner

> As a visitor, I want the record's registered projects to show the open pools
> whose money is in the vault this month first, so that I do not mistake the
> registry for an empty market or take a pledge for money. As the owner of a
> project marked "authority unverified", I want to read what it means and the
> step that resolves it.

### The record lists the open pools Funded this month first, then every other registered project

`/record` shows the record's registered projects in two tables, each in the
record's order: first "Funded this month", then "Every other registered
project". Whether a project has money this month is not in the record: the
page reads the current registry and this month's pool funding as Home does
([monthly listing](./poolListing.md)). A project is in the first table only
when the current registry lists it as active and its pool shows Funded on a
current funding read (`P::poolDisplay`, [pool funding](./projections.md)): a
monthly pool whose amount for this month, its month override resolved, is
positive and is held by the vaults' first read of the 1st or locked by
pledges. Every such project is also listed this month by /sponsors and agent
discovery (`PL::listedThisMonth`). A configured or pledged amount the vaults
do not hold, a zero amount, a paused
project, another reward kind, and a project the current registry does not
list go in the second table. Unlike the listings, a funding read that cannot
be used puts no project first: while it loads the section shows a loading
placeholder in place of the tables, and once it is stale or failed every
project is in the second table under a sentence saying this month's vault
funding could not be read. Once the [on Slop rule](../backend/listing.md#story-show-only-projects-that-pay)
runs, a project the current registry does not list is in neither table while
the funding read is current (`recordRowShown`); an unusable read removes
nobody. Every other registered project is in exactly one table,
an empty table is not shown, the second table prints no monthly cap (operator
decision, 20 December 2026), and the repository authority never moves a
project between them.

```quint
import projections as P from "./projections"
import poolListing as PL from "./poolListing"
import money as M from "../settlement/money"
import listing as BL from "../backend/listing"
type CurrentProject = Unlisted | Listed({ open: bool, pool: P::PoolFacts })
type RegistryRow = { live: CurrentProject, verified: bool }
type RegistrySection = FundedThisMonth | OtherProjects
type PoolsShown = PoolsLoading | PoolsSorted | PoolsUnread
pure def fundedNow(live: CurrentProject): bool = match live {
  | Listed(c) => c.open and P::poolDisplay(c.pool) == P::PoolFunded
  | _ => false
}
pure def registrySection(row: RegistryRow): RegistrySection =
  if (fundedNow(row.live)) FundedThisMonth else OtherProjects
pure def recordRowShown(row: RegistryRow, read: P::PoolRead, now: int): bool =
  not(BL::onSlopRuleRuns(now)) or read != P::PoolCurrent or row.live != Unlisted
pure def lawUnusableReadHidesNoRow(row: RegistryRow, read: P::PoolRead, now: int): bool =
  read != P::PoolCurrent implies recordRowShown(row, read, now)
pure def lawEveryRowShowsBeforeTheRule(row: RegistryRow, read: P::PoolRead, now: int): bool =
  not(BL::onSlopRuleRuns(now)) implies recordRowShown(row, read, now)
pure val readValues = Set(P::PoolCurrent, P::PoolLoading, P::PoolStale, P::PoolFailed)
pure val nowValues = BL::nowValues
pure def poolsShown(read: P::PoolRead): PoolsShown =
  if (read == P::PoolLoading) PoolsLoading else if (read == P::PoolCurrent) PoolsSorted else PoolsUnread
pure def listedRow(open: bool, pool: P::PoolFacts, verified: bool): RegistryRow =
  { live: Listed({ open: open, pool: pool }), verified: verified }
pure def lawFirstNeedsACurrentPositiveMonth(open: bool, pool: P::PoolFacts, verified: bool): bool =
  registrySection(listedRow(open, pool, verified)) == FundedThisMonth implies
    (open and pool.read == P::PoolCurrent and pool.monthlyPool and M::positiveAmount(pool.amount))
pure def lawFirstIsListedThisMonth(open: bool, pool: P::PoolFacts, verified: bool): bool =
  registrySection(listedRow(open, pool, verified)) == FundedThisMonth
    implies PL::listedThisMonth({ securityOpen: false, pool: pool })
pure def lawUnusableReadPutsNoProjectFirst(open: bool, pool: P::PoolFacts, verified: bool): bool =
  poolsShown(pool.read) != PoolsSorted implies registrySection(listedRow(open, pool, verified)) == OtherProjects
pure def lawPausedProjectComesAfter(pool: P::PoolFacts, verified: bool): bool =
  registrySection(listedRow(false, pool, verified)) == OtherProjects
pure def lawUnlistedProjectComesAfter(verified: bool): bool =
  registrySection({ live: Unlisted, verified: verified }) == OtherProjects
pure def lawAuthorityNeverMovesAProject(row: RegistryRow): bool =
  registrySection(row) == registrySection({ ...row, verified: not(row.verified) })
pure val poolValues = Set(P::fundedPool,
  { ...P::fundedPool, freeAtStart: List(15) },
  { ...P::fundedPool, freeNow: List(15), withdrawnSince: true },
  { ...P::fundedPool, pledgeSupport: true, pledged: List(10), freeNow: List(0), monthStartRead: false, freeAtStart: List(0) },
  { ...P::fundedPool, pledgeSupport: true, pledged: List(5), freeNow: List(0), monthStartRead: false, freeAtStart: List(0) },
  { ...P::fundedPool, amount: List(0) },
  { ...P::fundedPool, monthlyPool: false },
  { ...P::fundedPool, read: P::PoolStale },
  { ...P::fundedPool, read: P::PoolFailed },
  { ...P::fundedPool, read: P::PoolLoading })
pure val rowValues = Set(
  { live: Unlisted, verified: false },
  listedRow(true, P::fundedPool, true),
  listedRow(true, P::fundedPool, false),
  listedRow(false, P::fundedPool, true),
  listedRow(true, { ...P::fundedPool, freeAtStart: List(15) }, false))
```

### An unverified authority links to what it means and the step its owner takes

A project whose recorded repository authority is anything but verified shows
"authority unverified" as a link to one note under the tables; a verified one
shows "authority verified" and no link. The note is shown only when some
project links to it. It says that Slop has not recorded a commit in the
project's repository that names the project and its steward, that merged work
still counts and monthly proposals still run without it (operator decision,
29 November 2026, [monthly settlement](../settlement/monthly.md)), and that
until it is recorded the project's signed run receipts stay pending. It asks
the project's owner to commit `.github/slop-project.json` to the integration
branch, copied from Slop's own file at a pinned commit with its `projectId`,
`policyRevision`, `repository` (`fullName`, `id`, `integrationBranch`) and
`steward` (`actorId`, `login`, `nodeId`) changed to the project's, keeping
`kind` and `schemaVersion` as they are (the branch declaration of
[projects](../backend/projects.md)), and then to ask Slop in a GitHub issue to
record it: the authority is a field only an administrator revision changes.

```quint
pure val verifiedAuthorityLabel = "authority verified"
pure val unverifiedAuthorityLabel = "authority unverified"
pure def authorityExplained(row: RegistryRow): bool = not(row.verified)
pure def authorityLabel(row: RegistryRow): str =
  if (authorityExplained(row)) unverifiedAuthorityLabel else verifiedAuthorityLabel
pure def authorityNoteShown(rows: List[RegistryRow]): bool = rows.some(row => authorityExplained(row))
```

## Story: Read how every archived month ended, or what it still awaits

> As a contributor or sponsor, I want every archived month on `/record` to
> say how it ended, or that it awaits the owner's close-out, so no month
> looks settled or abandoned when nobody has decided it.

### An archived pool that was never approved awaits the owner's close-out unless it committed nothing

The table's months after August 2026 are the cycle files of the archived
repository revision (`apps/operations/src/release/record/agg.ts`
`ARCHIVE_REF`); July 2026, the trial month, is its proposal
(`SOURCES.proposal`), and its row keeps the trial context ("Trial · " before
its state). Months allocated in D1 ([monthly allocations](../settlement/monthly.md))
are read on their cycle pages, not here. Each pool's state comes from its
files in this order: a recorded paid settlement, a wind-up, recorded
transfers, an execution plan, an approval (an allocation file or an
approval time), a review window still open. A pool with none of these was
never approved, and whether it is paid or closed is the owner's decision,
which no record holds yet: it reads "Proposal never approved, awaiting the
owner's close-out" unless its cap is known to be zero, which reads "Closed,
no funds committed, nothing due" because its proposal committed nothing to
anyone. A cap missing from the file is unknown, never zero. A month whose
pools share one state shows it once.

```quint
type ArchivedCap = CapUnknown | CapZero | CapAbove
type ArchivedPool = { settled: bool, woundUp: bool, transfersRecorded: bool, scheduled: bool, approved: bool,
  cap: ArchivedCap, reviewOpen: bool }
type ArchivedState = ArchivedPaid | ArchivedWoundUp | ArchivedTransfersRecorded | ArchivedScheduled | ArchivedApproved
  | ArchivedInReview | AwaitingOwnerCloseOut | ClosedNothingOwed
pure def archivedState(archived: ArchivedPool): ArchivedState =
  if (archived.settled) ArchivedPaid
  else if (archived.woundUp) ArchivedWoundUp
  else if (archived.transfersRecorded) ArchivedTransfersRecorded
  else if (archived.scheduled) ArchivedScheduled
  else if (archived.approved) ArchivedApproved
  else if (archived.reviewOpen) ArchivedInReview
  else if (archived.cap == CapZero) ClosedNothingOwed
  else AwaitingOwnerCloseOut
pure def lawAnEndedReviewNeverWaits(archived: ArchivedPool): bool =
  not(archived.reviewOpen) implies archivedState(archived) != ArchivedInReview
pure def lawOnlyAnUnapprovedUnpaidPoolAwaitsTheOwner(archived: ArchivedPool): bool =
  archivedState(archived) == AwaitingOwnerCloseOut implies
    not(archived.settled or archived.woundUp or archived.transfersRecorded or archived.scheduled or archived.approved or archived.reviewOpen)
pure def lawNothingOwedOnlyWhenTheCapIsKnownZero(archived: ArchivedPool): bool =
  archivedState(archived) == ClosedNothingOwed implies archived.cap == CapZero
pure val archivedValues = Set(
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapAbove, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapZero, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapUnknown, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapAbove, reviewOpen: true },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: true, cap: CapZero, reviewOpen: false },
  { settled: true, woundUp: false, transfersRecorded: true, scheduled: true, approved: true, cap: CapAbove, reviewOpen: false }
)
```

## Story: See what members earned each month

> As a visitor, I want one page, `/earnings-board`, that shows for each month
> what members were paid, by member and by project, with the totals and the
> number of people paid, so that I can see that members get paid. As a paid
> member, I want my row to show my name only when I chose to be named.

The board is built from the receipts `/receipts` shows, so a month's totals
are that page's totals for the month. A receipt is one project, month,
network and asset; its amounts are whole cents of its asset.

### A month's totals are the sums of its published receipts, per asset, and its people paid count each recipient once

```quint
type BoardRecipient = { key: str, login: str, cents: int }
type BoardReceipt = { projectId: str, project: str, month: str, asset: str, totalCents: int, recipients: List[BoardRecipient] }
type BoardAmount = { asset: str, cents: int }
pure def addAmount(amounts: List[BoardAmount], asset: str, cents: int): List[BoardAmount] =
  if (amounts.some(a => a.asset == asset)) amounts.listMap(a => if (a.asset == asset) { ...a, cents: a.cents + cents } else a)
  else amounts.append({ asset: asset, cents: cents })
pure def addKey(seen: List[str], key: str): List[str] = if (seen.includes(key)) seen else seen.append(key)
pure def receiptTotals(published: List[BoardReceipt]): List[BoardAmount] =
  published.foldl(List(), (totals, r) => addAmount(totals, r.asset, r.totalCents))
pure def recipientKeys(published: List[BoardReceipt]): List[str] =
  published.foldl(List(), (seen, r) => r.recipients.foldl(seen, (ks, p) => addKey(ks, p.key)))
pure def boardMonths(published: List[BoardReceipt]): List[str] = published.foldl(List(), (months, r) => addKey(months, r.month))
```

### A member's row shows their name only when they chose to be named, and every other row is unnamed and still counted

A recipient is keyed by their immutable GitHub account ID when the receipt
publishes it. Older rows can use their recorded login to group amounts, but
only the immutable account ID matches consent. Rows without either identifier
have their own key. A named row uses the account's current login. Each row
adds what it received in every receipt of the month, per asset.

```quint
type BoardMember = { key: str, name: str, amounts: List[BoardAmount] }
pure def memberLogin(published: List[BoardReceipt], key: str): str =
  published.foldl("", (found, r) => r.recipients.foldl(found, (f, p) => if (f == "" and p.key == key) p.login else f))
pure def memberAmounts(published: List[BoardReceipt], key: str): List[BoardAmount] =
  published.foldl(List(), (amounts, r) => r.recipients.foldl(amounts, (a, p) => if (p.key == key) addAmount(a, r.asset, p.cents) else a))
pure def boardMember(published: List[BoardReceipt], key: str, named: Set[str]): BoardMember =
  { key: key, name: if (named.contains(key)) memberLogin(published, key) else "", amounts: memberAmounts(published, key) }
pure def lawUnnamedRowsCarryNoName(published: List[BoardReceipt], key: str, named: Set[str]): bool =
  named.contains(key) or boardMember(published, key, named).name == ""
pure val keyValues = Set("ada", "bo", "unnamed:1")
pure val namedValues = Set(Set(), Set("ada"), Set("ada", "bo"))
pure val publishedValues = Set(List(), List({ projectId: "eliza", project: "Eliza", month: "2026-11", asset: "USDC", totalCents: 300,
  recipients: List({ key: "ada", login: "Ada", cents: 200 }, { key: "bo", login: "bo", cents: 100 }) }))
```

### Each month lists every member and every project with what they were paid

A project's row adds the totals of its receipts for the month, per asset, and
counts its recipients once each.

```quint
type BoardProject = { projectId: str, project: str, people: int, amounts: List[BoardAmount] }
type BoardMonth = { month: str, totals: List[BoardAmount], people: int, members: List[BoardMember], projects: List[BoardProject] }
pure def projectIds(published: List[BoardReceipt]): List[str] = published.foldl(List(), (ids, r) => addKey(ids, r.projectId))
pure def boardProject(published: List[BoardReceipt], projectId: str): BoardProject =
  val own = published.select(r => r.projectId == projectId)
  { projectId: projectId, project: own.foldl("", (name, r) => if (name == "") r.project else name),
    people: recipientKeys(own).length(), amounts: receiptTotals(own) }
pure def boardMonth(published: List[BoardReceipt], month: str, named: Set[str]): BoardMonth =
  val own = published.select(r => r.month == month)
  val paid = recipientKeys(own)
  { month: month, totals: receiptTotals(own), people: paid.length(),
    members: paid.listMap(k => boardMember(own, k, named)), projects: projectIds(own).listMap(id => boardProject(own, id)) }
```
