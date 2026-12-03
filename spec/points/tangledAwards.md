# Charter awards from Tangled merges

Operator decision, 2 December 2026: a pull request that an outside
contributor gets merged on Charter's Tangled copy
(`https://tangled.org/dpiers1.tngl.sh/charter`, repository identifier
`did:plc:ilzscltxeffh4kiiztapwr2y`) is credited in Charter's monthly pool
through a reviewed [evaluation manifest](./evaluations.md), never through the
daily collector. A command prepares one award file per credited merge; the
owner approves it by merging the pull request that adds it, and refuses it by
closing that pull request. The contributor's Tangled account is linked to
their member account as [Link a Tangled account to a
member](../backend/tangledLink.md) describes.

The command reads Charter's completed tickets and their patches from
`api.tangled.org`, the public list of links and Charter's public project
record from `slop.cash`, each author's handle from `plc.directory`, and the
history of an anonymous `git clone` of the Tangled copy. A read that meets an
outage (a 408, 429 or 5xx answer, no answer, or no complete answer in time)
is read again after 1, 3 and 9 seconds, or on the delays
`SLOP_VALUE_FEED_RETRY_DELAYS_MS` names, before the command fails. Everything it reads is data: it runs no code from a patch or a
page, and it writes nothing but award files.

`tangled prepare <clone> <out> [--skip <ticket numbers>]` prints one line per
completed ticket, `{ ticket, status, reason? }`, with status `prepared`,
`held` or `skipped`. A prepared ticket's file is
`<out>/award-tangled-<ticket>.json`: id `award_tangled_charter_<ticket>`,
project `charter`, repository `drew-dot-com/charter`, 1 point, reviewer
`drew-dot-com`, source `external` on platform `web` with the ticket's
public record
`https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=at:%2F%2Fdid:plc:ilzscltxeffh4kiiztapwr2y%2Forg.tangled.track.ticket%2F<ticket>`,
written in exactly the form the Wayback Machine names its capture by: the
Wayback Machine refuses to capture `tangled.org` pages and does capture this
record (checked 3 December 2026). The record names no author, so the reason
names the author's handle and identifier, the merged head commit and the
pull request page `https://tangled.org/dpiers1.tngl.sh/charter/pulls/<ticket>`.
Its decision is the placeholder
`https://github.com/SlopDotCash/slopdotcash/pull/1` and its review time is
the preparation time, or its capture time if that is later, until
`tangled finalize <file> <pull request> <reviewedAt>` names the award's own pull request.

## Story: Credit a merge on Charter's Tangled copy through a reviewed award

> As an outside contributor whose pull request was merged on Charter's
> Tangled copy, I want my merge prepared as an award for the owner to approve,
> so that it counts in Charter's pool like a merge on GitHub.

### A ticket is prepared only when its head landed, its author is linked, its record was captured and its file was admitted

A ticket counts only when the head commit of its newest patch is an ancestor
of its target branch in the clone: Tangled marks a ticket completed by hand
as well as by a merge, so the completed state alone is no proof. Its author's
account identifier must be in the public list of links; an unlinked merge is
held and found again on every run, and is prepared once the author links.
Then the ticket's public record is captured by the Wayback Machine, and the
file cites that capture of the exact record URL, the sha256 of the captured
bytes and the capture time. The captured bytes are read from the capture
itself: a replay may redirect only to the same capture of the exact record
URL, with or without the `id_` marker, and any other redirect is no evidence.
A failed capture, or a capture older than the merge, holds the ticket and
writes nothing. Last, the ticket's file is admitted on its own as an
evaluation manifest; a refused file holds that ticket alone.
A held ticket's reason is the first check it failed: `not-landed`,
`unlinked`, `month-closed`, `capture`, then `admission`.

```quint
type TicketReason = ReasonOwner | ReasonSkipList | ReasonNotLanded | ReasonUnlinked | ReasonMonthClosed | ReasonCapture | ReasonAdmission | ReasonNone
type TicketStatus = TicketPrepared | TicketHeld | TicketSkipped
pure val charterOwner = "did:plc:h5qxrmh3wwje3lcsyqeo5zm6"
pure def ticketReason(author: str, skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): TicketReason =
  if (author == charterOwner) ReasonOwner
  else if (skipped) ReasonSkipList
  else if (not(landed)) ReasonNotLanded
  else if (not(linked)) ReasonUnlinked
  else if (not(open)) ReasonMonthClosed
  else if (not(captured)) ReasonCapture
  else if (not(admitted)) ReasonAdmission
  else ReasonNone
pure def ticketStatus(author: str, skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): TicketStatus =
  val reason = ticketReason(author, skipped, landed, linked, open, captured, admitted)
  if (reason == ReasonOwner or reason == ReasonSkipList) TicketSkipped
  else if (reason == ReasonNone) TicketPrepared
  else TicketHeld
pure def needsCapture(author: str, skipped: bool, landed: bool, linked: bool, open: bool): bool =
  ticketStatus(author, skipped, landed, linked, open, true, true) == TicketPrepared
pure def lawCreditOnlyLandedHead(author: str, skipped: bool, linked: bool, open: bool, captured: bool, admitted: bool): bool =
  ticketStatus(author, skipped, false, linked, open, captured, admitted) != TicketPrepared
pure def lawUnlinkedHeld(author: str, landed: bool, open: bool, captured: bool, admitted: bool): bool =
  (author != charterOwner and landed) implies ticketStatus(author, false, landed, false, open, captured, admitted) == TicketHeld
pure def lawEvidenceBeforeFile(author: str, skipped: bool, landed: bool, linked: bool, open: bool, admitted: bool): bool =
  ticketStatus(author, skipped, landed, linked, open, false, admitted) != TicketPrepared
pure val authorValues = Set("did:plc:h5qxrmh3wwje3lcsyqeo5zm6", "did:plc:outside")
```

### The project owner is never awarded and a ticket is prepared at most once

Tickets by Charter's owner are skipped: his work already counts on GitHub
and he is out of Charter's pool. A ticket in the skip list, which names every
ticket that already has an award branch, an open award pull request opened by
the workflow from this repository, or an award file on `main`, is skipped. The
owner refuses an award by closing its pull request and leaving the branch, so
it is never opened again; closing the pull request and deleting the branch
makes the next run prepare the ticket again.

```quint
pure def lawOwnerNeverAwarded(skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): bool =
  ticketStatus(charterOwner, skipped, landed, linked, open, captured, admitted) == TicketSkipped
pure def lawOneAwardPerTicket(author: str, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): bool =
  ticketStatus(author, true, landed, linked, open, captured, admitted) == TicketSkipped
```

### A merge whose month is past its cutoff is held

A merge counts in the UTC month of its contribution time, and that month's
pool is decided by its cutoff: the first instant of the next UTC month plus 72
hours. A ticket whose month's cutoff is before the time of the run is held
with reason `month-closed` before any capture is asked for, and stays held:
an award for a closed month could never be paid.

```quint
pure val awardCutoffSeconds = 259200
pure def monthOpen(nextMonthStart: int, now: int): bool = now <= nextMonthStart + awardCutoffSeconds
pure def lawClosedMonthHeld(author: str, skipped: bool, landed: bool, linked: bool, captured: bool, admitted: bool): bool =
  ticketStatus(author, skipped, landed, linked, false, captured, admitted) != TicketPrepared
    and ((author != charterOwner and not(skipped) and landed and linked) implies
      ticketReason(author, skipped, landed, linked, false, captured, admitted) == ReasonMonthClosed)
pure def lawCutoffIsSeventyTwoHoursAfterMonth(nextMonthStart: int): bool =
  monthOpen(nextMonthStart, nextMonthStart + awardCutoffSeconds)
    and not(monthOpen(nextMonthStart, nextMonthStart + awardCutoffSeconds + 1))
pure val nextMonthStartValues = Set(1764547200, 1767225600)
```

### The contribution time is when the head reached the target branch

Tangled records no merge time. The award's `occurredAt` is the committer
time of the first commit on the target branch's first-parent line whose
history holds the head: the commit that holds the head while its first
parent does not. When the merge made a merge commit, that is the merge
commit; on a fast-forward the head itself is on the line, so it is the
head's own time.

```quint
pure def reachedBranchAt(holdsHead: bool, parentHoldsHead: bool): bool = holdsHead and not(parentHoldsHead)
pure def lawOccurredAtIsMergeTime(holdsHead: bool, parentHoldsHead: bool): bool =
  (parentHoldsHead implies not(reachedBranchAt(holdsHead, parentHoldsHead)))
    and (not(holdsHead) implies not(reachedBranchAt(holdsHead, parentHoldsHead)))
    and reachedBranchAt(true, false)
```

### Every award file is admitted as an evaluation manifest before it is written

The command first reads Charter's public project record and stops with exit
status 1, before reading any ticket or asking for any capture, unless Charter
has opted in to external evaluated contributions. Each prepared file is then
admitted on its own, with the manifest checks of [Evaluation
manifests](./evaluations.md), against that record, and only an admitted file
is written; a refused one holds its ticket with reason `admission` and the
other tickets go on. Finalizing sets the review time to the later of the given time and the
capture time, admits the rewritten file again and ends with exit status 1,
rewriting nothing, when it is refused. Once any Charter award file is on
`main`, Charter's `reward.externalEvaluations.enabled` must stay on, or every
production release stops at the evaluation check.

```quint
pure def runStarts(optedIn: bool): bool = optedIn
pure def runExit(optedIn: bool): int = if (runStarts(optedIn)) 0 else 1
pure def lawNothingWrittenUnlessAdmitted(author: str, skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, optedIn: bool): bool =
  ticketStatus(author, skipped, landed, linked, open, captured, false) != TicketPrepared
    and (not(optedIn) implies (not(runStarts(optedIn)) and runExit(optedIn) == 1))
```
