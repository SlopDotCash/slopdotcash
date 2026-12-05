# Public record pages

The public `/record` and `/receipts` pages (main `src/RecordPage.tsx`,
`src/ReceiptsPage.tsx`, `src/RecordLoad.tsx`, `src/lib/record-data.ts` and
`formal/models/ui/ui_record_pages.qnt` at `bd8ab0f67`): both pages read one
same-origin file, `/data/record.json`, through the shared public resource read
and never read GitHub or a chain. A failed read (no file, an HTTP error,
invalid JSON, or a shape without the fields the pages read) shows a
not-available message with Try again, never an empty record or zero amounts. A
ready `/receipts` page shows its published receipts, or the one empty sentence
when there are none. Leaving the page drops any pending answer (`life` counts
mounts).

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
loads. A ready page never retries. Remounting increments `life` (up to three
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
> with a monthly amount first, so that I do not mistake the registry for an
> empty market. As the owner of a project marked "authority unverified", I
> want to read what it means and the step that resolves it.

### The record lists the open pools with a positive monthly amount first, then every other registered project

`/record` shows the record's registered projects in two tables, each in the
record's order: first "Open, with a monthly amount", the active monthly
pools whose shown monthly amount is positive; then "Paused, or no monthly
amount", every other project: a paused project whatever its amount, a monthly
pool whose amount is zero, and any other reward kind, an external prize share
included. The amount is the record's `capDisplay`, the one the Monthly cap
column shows, and it is positive when its leading number is above zero. Every
registered project is in exactly one table, an empty table is not shown, and
the repository authority never moves a project between them.

```quint
type RegistryRow = { active: bool, monthlyPool: bool, amountPositive: bool, verified: bool }
type RegistrySection = OpenWithAmount | PausedOrNoAmount
pure def registrySection(row: RegistryRow): RegistrySection =
  if (row.active and row.monthlyPool and row.amountPositive) OpenWithAmount else PausedOrNoAmount
pure def lawOpenPoolWithAmountComesFirst(row: RegistryRow): bool =
  (row.active and row.monthlyPool and row.amountPositive) implies registrySection(row) == OpenWithAmount
pure def lawPausedProjectComesAfter(row: RegistryRow): bool =
  not(row.active) implies registrySection(row) == PausedOrNoAmount
pure def lawZeroAmountComesAfter(row: RegistryRow): bool =
  not(row.amountPositive) implies registrySection(row) == PausedOrNoAmount
pure def lawOtherRewardComesAfter(row: RegistryRow): bool =
  not(row.monthlyPool) implies registrySection(row) == PausedOrNoAmount
pure def lawAuthorityNeverMovesAProject(row: RegistryRow): bool =
  registrySection(row) == registrySection({ ...row, verified: not(row.verified) })
pure val rowValues = Set(
  { active: true, monthlyPool: true, amountPositive: true, verified: false },
  { active: true, monthlyPool: true, amountPositive: true, verified: true },
  { active: true, monthlyPool: true, amountPositive: false, verified: true },
  { active: false, monthlyPool: true, amountPositive: true, verified: false },
  { active: true, monthlyPool: false, amountPositive: false, verified: true })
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
branch, naming the project, its terms revision, the repository and the
steward, with Slop's own file as the example, and then to ask Slop in a
GitHub issue to record it: the authority is a field only an administrator
revision changes ([projects](../backend/projects.md)).

```quint
pure val verifiedAuthorityLabel = "authority verified"
pure val unverifiedAuthorityLabel = "authority unverified"
pure def authorityExplained(row: RegistryRow): bool = not(row.verified)
pure def authorityLabel(row: RegistryRow): str =
  if (authorityExplained(row)) unverifiedAuthorityLabel else verifiedAuthorityLabel
pure def authorityNoteShown(rows: List[RegistryRow]): bool = rows.some(row => authorityExplained(row))
pure def lawOnlyAnUnverifiedAuthorityLinksToTheNote(row: RegistryRow): bool =
  authorityExplained(row) iff authorityLabel(row) == unverifiedAuthorityLabel
pure def lawTheNoteIsShownOnlyForAnUnverifiedProject(rows: List[RegistryRow]): bool =
  authorityNoteShown(rows) iff rows.some(row => not(row.verified))
pure val rowsValues = Set(List(), List({ active: true, monthlyPool: true, amountPositive: true, verified: true }),
  List({ active: true, monthlyPool: true, amountPositive: true, verified: true }, { active: false, monthlyPool: true, amountPositive: false, verified: false }))
```
