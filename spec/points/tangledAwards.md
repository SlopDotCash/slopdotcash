# Charter awards from Tangled merges

Operator decision, 2 December 2026: a pull request that an outside
contributor gets merged on a project's Tangled copy is credited in that
project's monthly pool through a reviewed [evaluation manifest](./evaluations.md),
never through the daily collector. A command prepares one award file per
credited merge; the owner approves it by merging the pull request that adds
it, and refuses it by closing that pull request. The contributor's Tangled
account is linked to their member account as [Link a Tangled account to a
member](../backend/tangledLink.md) describes.

Operator decision, 7 December 2026: Charter's Tangled copy moved to a new
repository on knot.slop.cash and Slop's own repository gained a Tangled copy;
both are credited. The command knows exactly these copies, and no other:

| Project | Repository | Tangled copy | Repository identifier | Default branch |
| --- | --- | --- | --- | --- |
| `charter` (Charter) | `drew-dot-com/charter` | `https://tangled.org/dpiers1.tngl.sh/charter` | `did:plc:g4d6talndgqrt5rwhbehx3cs` | `main` |
| `slopdotcash` (Slop) | `SlopDotCash/slopdotcash` | `https://tangled.org/slop.cash/slopdotcash` | `did:plc:zanpqzmsxihrkt4m5cjocoxy` | `develop` |

The command reads one copy's completed tickets and their patches from
`api.tangled.org`, the public list of links and that project's public project
record from `slop.cash`, each author's handle from `plc.directory`, and the
history of an anonymous `git clone` of that Tangled copy. A read that meets an
outage (a 408, 429 or 5xx answer, no answer, or no complete answer in time)
is read again after 1, 3 and 9 seconds, or on the delays
`SLOP_VALUE_FEED_RETRY_DELAYS_MS` names, before the command fails. Everything it reads is data: it runs no code from a patch or a
page, and it writes nothing but award files.

`tangled prepare <project> <clone> <out> [--skip <ticket numbers>]` names one
project of the table, and stops with exit status 1 before reading anything
when the project has no Tangled copy. It prints one line per completed ticket,
`{ ticket, status, reason? }`, with status `prepared`, `held` or `skipped`. A
ticket's target branch is the one its record names, or the copy's default
branch when it names none. A prepared ticket's file is
`<out>/award-tangled-<ticket>.json`: id `award_tangled_<project>_<ticket>`,
the project and repository of its copy, 1 point until it is sized, reviewer `drew-dot-com`,
source `external` on platform `web` with the ticket's public record
`https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=at:%2F%2F<repository identifier>%2Forg.tangled.track.ticket%2F<ticket>`,
written in exactly the form the Wayback Machine names its capture by: the
Wayback Machine refuses to capture `tangled.org` pages and does capture this
record (checked 3 December 2026). The record names no author, so the reason
names the author's handle and identifier, the merged head commit and the
pull request page `<Tangled copy>/pulls/<ticket>`. Its decision is the placeholder
`https://github.com/SlopDotCash/slopdotcash/pull/1` and its review time is
the preparation time, or its capture time if that is later, until
`tangled finalize <file> <pull request> <reviewedAt>` names the award's own
pull request. Beside each award file the command writes
`<out>/change-tangled-<ticket>.json`, the merged change Slopbot sizes, and
`tangled size <award file> <size file>` writes that size into the award. The daily workflow runs the command for each copy in turn and
files each copy's awards under `evaluations/<project>/`.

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
file cites that capture of the exact record URL, the capture time and the
sha256 of the record as `api.tangled.org` serves it. The record is read
immediately before and after the capture is asked for, and a record whose
bytes differ between the two reads is no evidence. The command does not read
the capture back: the Wayback Machine refuses automated reads of its captures
(checked 21 December 2026), so anyone comparing the two opens the cited
capture themselves (operator decision, 21 December 2026).
A failed capture, an unreadable record, or a capture older than the merge,
holds the ticket and writes nothing. Last, the ticket's file is admitted on its own as an
evaluation manifest; a refused file holds that ticket alone.
A held ticket's reason is the first check it failed: `not-landed`,
`unlinked`, `month-closed`, `capture`, then `admission`.

```quint
type TicketReason = ReasonOwner | ReasonSkipList | ReasonNotLanded | ReasonUnlinked | ReasonMonthClosed | ReasonCapture | ReasonAdmission | ReasonNone
type TicketStatus = TicketPrepared | TicketHeld | TicketSkipped
pure val copyOwner = "did:plc:h5qxrmh3wwje3lcsyqeo5zm6"
pure def ticketReason(author: str, skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): TicketReason =
  if (author == copyOwner) ReasonOwner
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
  (author != copyOwner and landed) implies ticketStatus(author, false, landed, false, open, captured, admitted) == TicketHeld
pure def lawEvidenceBeforeFile(author: str, skipped: bool, landed: bool, linked: bool, open: bool, admitted: bool): bool =
  ticketStatus(author, skipped, landed, linked, open, false, admitted) != TicketPrepared
pure val authorValues = Set("did:plc:h5qxrmh3wwje3lcsyqeo5zm6", "did:plc:outside")
```

### The project owner is never awarded and a ticket is prepared at most once

Tickets by the operator's Tangled account (`copyOwner`, which holds
Charter's copy) are skipped on both copies: his work already counts on GitHub
and he is out of both pools. A ticket in the skip list, which names every
ticket that already has an award branch, an open award pull request opened by
the workflow from this repository, or an award file on `main`, is skipped. The
owner refuses an award by closing its pull request and leaving the branch, so
it is never opened again; closing the pull request and deleting the branch
makes the next run prepare the ticket again.

```quint
pure def lawOwnerNeverAwarded(skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): bool =
  ticketStatus(copyOwner, skipped, landed, linked, open, captured, admitted) == TicketSkipped
pure def lawOneAwardPerTicket(author: str, landed: bool, linked: bool, open: bool, captured: bool, admitted: bool): bool =
  ticketStatus(author, true, landed, linked, open, captured, admitted) == TicketSkipped
```

### An award carries the size Slopbot gave the merge, from 1 to 8 Points

Operator decision, 21 December 2026: a Tangled merge is credited by its size,
like a merge on GitHub. Slopbot reads the merged change with the same
instructions, size bands and models as a GitHub merge ([Work-unit value
inference](../slopbot/valueInference.md)): the title and description, the
commits, each changed file's patch, and the project's `CONTRIBUTING.md` as it
stood before the change. The change is the difference between the merged head
and the point where it left the target branch; when the target branch was
fast-forwarded only the last commit is certain to be the contributor's own, so
only that commit is sized. Everything in the change is untrusted data.

An award is a whole number of Points from 1 to 8, so `micro` and `small` are 1
Point, `medium` is 3, and `large` and every larger size are 8. A merge Slopbot
could not size, or in which it found no separate retained value, carries the
smallest award and says so, and the owner decides on its pull request. The
award's reason states the size. The owner may refuse the award or change its
Points before merging it.

```quint
type MergeSize = SizeUnknown | SizeNone | SizeMicro | SizeSmall | SizeMedium | SizeLarge | SizeXl | SizeExceptional
pure def awardPoints(mergeSize: MergeSize): int =
  if (mergeSize == SizeMedium) 3
  else if (mergeSize == SizeLarge or mergeSize == SizeXl or mergeSize == SizeExceptional) 8
  else 1
pure def lawAwardPointsAdmitted(mergeSize: MergeSize): bool = awardPoints(mergeSize) >= 1 and awardPoints(mergeSize) <= 8
pure def lawUnsizedIsSmallest(mergeSize: MergeSize): bool = awardPoints(SizeUnknown) <= awardPoints(mergeSize)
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
    and ((author != copyOwner and not(skipped) and landed and linked) implies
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

The command refuses a project that is not in the table of copies with exit
status 1 before reading anything. It then reads the project's public project record and stops with exit
status 1, before reading any ticket or asking for any capture, unless the project
has opted in to external evaluated contributions. Each prepared file is then
admitted on its own, with the manifest checks of [Evaluation
manifests](./evaluations.md), against that record, and only an admitted file
is written; a refused one holds its ticket with reason `admission` and the
other tickets go on. Finalizing sets the review time to the later of the given time and the
capture time, admits the rewritten file again and ends with exit status 1,
rewriting nothing, when it is refused. Once any award file of a project is on
`main`, that project's `reward.externalEvaluations.enabled` must stay on, or every
production release stops at the evaluation check.

```quint
pure def runStarts(optedIn: bool): bool = optedIn
pure val tangledCopyProjects = Set("charter", "slopdotcash")
pure def copyKnown(projectId: str): bool = tangledCopyProjects.contains(projectId)
pure def lawOnlyListedCopies(projectId: str): bool =
  copyKnown(projectId) iff (projectId == "charter" or projectId == "slopdotcash")
pure val projectIdValues = Set("charter", "slopdotcash", "eliza", "")
pure def runExit(optedIn: bool): int = if (runStarts(optedIn)) 0 else 1
pure def lawNothingWrittenUnlessAdmitted(author: str, skipped: bool, landed: bool, linked: bool, open: bool, captured: bool, optedIn: bool): bool =
  ticketStatus(author, skipped, landed, linked, open, captured, false) != TicketPrepared
    and (not(optedIn) implies (not(runStarts(optedIn)) and runExit(optedIn) == 1))
```
