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
no funds committed, nothing owed" because its proposal owed nobody
anything. A cap missing from the file is unknown, never zero. A month whose
pools share one state shows it once.

```quint
type ArchivedCap = CapUnknown | CapZero | CapAbove
type ArchivedPool = { settled: bool, woundUp: bool, transfersRecorded: bool, scheduled: bool, approved: bool,
  cap: ArchivedCap, reviewOpen: bool }
type ArchivedState = ArchivedPaid | ArchivedWoundUp | ArchivedTransfersRecorded | ArchivedScheduled | ArchivedApproved
  | ArchivedInReview | AwaitingOwnerCloseOut | ClosedNothingOwed
pure def archivedState(pool: ArchivedPool): ArchivedState =
  if (pool.settled) ArchivedPaid
  else if (pool.woundUp) ArchivedWoundUp
  else if (pool.transfersRecorded) ArchivedTransfersRecorded
  else if (pool.scheduled) ArchivedScheduled
  else if (pool.approved) ArchivedApproved
  else if (pool.reviewOpen) ArchivedInReview
  else if (pool.cap == CapZero) ClosedNothingOwed
  else AwaitingOwnerCloseOut
pure def lawAnEndedReviewNeverWaits(pool: ArchivedPool): bool =
  not(pool.reviewOpen) implies archivedState(pool) != ArchivedInReview
pure def lawOnlyAnUnapprovedUnpaidPoolAwaitsTheOwner(pool: ArchivedPool): bool =
  archivedState(pool) == AwaitingOwnerCloseOut implies
    not(pool.settled or pool.woundUp or pool.transfersRecorded or pool.scheduled or pool.approved or pool.reviewOpen)
pure def lawNothingOwedOnlyWhenTheCapIsKnownZero(pool: ArchivedPool): bool =
  archivedState(pool) == ClosedNothingOwed implies pool.cap == CapZero
pure val poolValues = Set(
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapAbove, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapZero, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapUnknown, reviewOpen: false },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: false, cap: CapAbove, reviewOpen: true },
  { settled: false, woundUp: false, transfersRecorded: false, scheduled: false, approved: true, cap: CapZero, reviewOpen: false },
  { settled: true, woundUp: false, transfersRecorded: true, scheduled: true, approved: true, cap: CapAbove, reviewOpen: false }
)
```
