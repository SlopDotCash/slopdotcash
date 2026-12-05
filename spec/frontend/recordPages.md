# Public record pages

The public `/record`, `/receipts` and `/earnings-board` pages (main `src/RecordPage.tsx`,
`src/ReceiptsPage.tsx`, `src/RecordLoad.tsx`, `src/lib/record-data.ts` and
`formal/models/ui/ui_record_pages.qnt` at `bd8ab0f67`): both pages read one
same-origin file, `/data/record.json`, through the shared public resource read
and never read GitHub or a chain. A failed read (no file, an HTTP error,
invalid JSON, or a shape without the fields the pages read) shows a
not-available message with Try again, never an empty record or zero amounts. A
ready `/receipts` page shows its published receipts, or the one empty sentence
when there are none. Leaving the page drops any pending answer (`life` counts
mounts). `/earnings-board` also reads the public list of
[members who chose to be named](../settlement/publicRecords.md#story-name-a-paid-member-on-the-earnings-board-only-with-their-consent).

## Story: Read the public record and published payout receipts without mistaking failure for an empty record

> As a visitor, I want `/record` and `/receipts` to load `/data/record.json`,
> offer Try again when the read fails instead of showing zero amounts or an
> empty record, and drop any in-flight answer when I leave the page.

### A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers

Each mount starts a new lifetime (`life`) with a loading read (`pending` true,
`read` `RecordLoading`). A valid answer settles `read` to `RecordReady` with
its non-negative receipt count (`0` shows `ShownEmpty`, positive shows
`ShownReceipts`); an invalid or failed answer settles `read` to `RecordFailed`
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

A recipient is keyed by their login, or, when the receipt names no account,
by a key of their own that no login can match. Their row adds what they
received in every receipt of the month, per asset.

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
