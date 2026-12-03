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
record from `slop.cash`, and the history of an anonymous `git clone` of the
Tangled copy. Everything it reads is data: it runs no code from a patch or a
page, and it writes nothing but award files.

`tangled prepare <clone> <out> [--skip <ticket numbers>]` prints one line per
completed ticket, `{ ticket, status, reason? }`, with status `prepared`,
`held` or `skipped`. A prepared ticket's file is
`<out>/award-tangled-<ticket>.json`: id `award_tangled_charter_<ticket>`,
project `charter`, repository `drew-dot-com/charter`, 1 point, reviewer
`drew-dot-com`, source `external` on platform `web` with the stable pull
request page `https://tangled.org/dpiers1.tngl.sh/charter/pulls/<ticket>`.
Its decision is the placeholder
`https://github.com/SlopDotCash/slopdotcash/pull/1` and its review time is
the preparation time, or the latest capture time if that is later, until `tangled finalize <file> <pull request>
<reviewedAt>` names the award's own pull request.

## Story: Credit a merge on Charter's Tangled copy through a reviewed award

> As an outside contributor whose pull request was merged on Charter's
> Tangled copy, I want my merge prepared as an award for the owner to approve,
> so that it counts in Charter's pool like a merge on GitHub.

### A ticket is prepared only when its head landed, its author is linked and its page was captured

A ticket counts only when the head commit of its newest patch is an ancestor
of its target branch in the clone: Tangled marks a ticket completed by hand
as well as by a merge, so the completed state alone is no proof. Its author's
account identifier must be in the public list of links; an unlinked merge is
held and found again on every run, and is prepared once the author links.
Then the pull request page is captured by the Wayback Machine, and the file
cites that capture of the exact page URL, the sha256 of the captured bytes
and the capture time. A failed capture, or a capture older than the merge,
holds the ticket and writes nothing.
A held ticket's reason is the first check it failed: `not-landed`,
`unlinked`, then `capture`.

```quint
type TicketReason = ReasonOwner | ReasonSkipList | ReasonNotLanded | ReasonUnlinked | ReasonCapture | ReasonNone
type TicketStatus = TicketPrepared | TicketHeld | TicketSkipped
pure val charterOwner = "did:plc:h5qxrmh3wwje3lcsyqeo5zm6"
pure def ticketReason(author: str, skipped: bool, landed: bool, linked: bool, captured: bool): TicketReason =
  if (author == charterOwner) ReasonOwner
  else if (skipped) ReasonSkipList
  else if (not(landed)) ReasonNotLanded
  else if (not(linked)) ReasonUnlinked
  else if (not(captured)) ReasonCapture
  else ReasonNone
pure def ticketStatus(author: str, skipped: bool, landed: bool, linked: bool, captured: bool): TicketStatus =
  val reason = ticketReason(author, skipped, landed, linked, captured)
  if (reason == ReasonOwner or reason == ReasonSkipList) TicketSkipped
  else if (reason == ReasonNone) TicketPrepared
  else TicketHeld
pure def needsCapture(author: str, skipped: bool, landed: bool, linked: bool): bool =
  ticketStatus(author, skipped, landed, linked, true) == TicketPrepared
pure def lawCreditOnlyLandedHead(author: str, skipped: bool, linked: bool, captured: bool): bool =
  ticketStatus(author, skipped, false, linked, captured) != TicketPrepared
pure def lawUnlinkedHeld(author: str, landed: bool, captured: bool): bool =
  (author != charterOwner and landed) implies ticketStatus(author, false, landed, false, captured) == TicketHeld
pure def lawEvidenceBeforeFile(author: str, skipped: bool, landed: bool, linked: bool): bool =
  ticketStatus(author, skipped, landed, linked, false) != TicketPrepared
pure val authorValues = Set("did:plc:h5qxrmh3wwje3lcsyqeo5zm6", "did:plc:outside")
```

### The project owner is never awarded and a ticket is prepared at most once

Tickets by Charter's owner are skipped: his work already counts on GitHub
and he is out of Charter's pool. A ticket in the skip list, which names every
ticket that already has an award branch, an open or closed award pull
request, or an award file on `main`, is skipped, so a refused award is never
opened again.

```quint
pure def lawOwnerNeverAwarded(skipped: bool, landed: bool, linked: bool, captured: bool): bool =
  ticketStatus(charterOwner, skipped, landed, linked, captured) == TicketSkipped
pure def lawOneAwardPerTicket(author: str, landed: bool, linked: bool, captured: bool): bool =
  ticketStatus(author, true, landed, linked, captured) == TicketSkipped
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

Before writing anything, the command admits every prepared file, with the
manifest checks of [Evaluation manifests](./evaluations.md), against
Charter's public project record; finalizing admits the rewritten file again.
A refusal, such as a Charter that has not opted in to external evaluated
contributions, writes no file and ends the command with exit status 1.

```quint
pure def awardFilesWritten(admitted: bool, prepared: int): int = if (admitted) prepared else 0
pure def awardExit(admitted: bool): int = if (admitted) 0 else 1
pure def lawNothingWrittenUnlessAdmitted(admitted: bool, prepared: int): bool =
  (not(admitted) implies (awardFilesWritten(admitted, prepared) == 0 and awardExit(admitted) == 1))
    and (admitted implies awardFilesWritten(admitted, prepared) == prepared)
```
