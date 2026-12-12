# Wanted items on Slop

Operator decision, 30 November 2026 (Drew): a project's coordination moves to
slop.cash where it can, while the merge on GitHub stays the record of who did
the work. A project owner posts the work they most want done as wanted items
on the project's manage page, without a GitHub issue or label. An item names
one repository the project lists, a title and a description, and gets the
next number of the project. Its public link is
`https://slop.cash/projects/<project>#wanted-<number>`. GitHub issues labelled
`slop-wanted` ([merge activity](./mergeActivity.md)) keep working beside the
items; Slop writes nothing to GitHub for an item.

`GET /api/v1/projects/<project>/wanted` lists a project's open items for
anyone. `POST` on the same path adds an item or finishes one, from a current
owner. A pull request names an item with a line `Slop-Wanted: <link>` in its
description, which the submission fee reads for
[invited work](../slopbot/submissionFeeGate.md). Items never change what a
merged pull request scores.

## Story: Post the work a project wants on Slop

> As a project owner, I want to post the work I most want done on slop.cash,
> so that contributors and their agents find it without my writing GitHub
> issues or labels.

### Only a current owner adds an item, to a repository the project lists, with a title and a description

`owner` is true when the signed-in account may publish owner revisions for
the project, the same current authority the manage page's owner settings use.
A new item needs a repository the project lists, compared lower-cased, a
title of 8 to 120 characters and a description of 1 to 4,000 characters,
both after trimming, and the project below 50 open items. The trimmed title
and description must each show something: text that shows nothing, only white
space, joiners, zero-width spaces, invisible format characters, combining
marks, variation selectors and blank fillers such as the blank Braille
pattern and the Hangul fillers, is blank, and an add with a blank title or
description is refused. It is stored open,
with the next number of the project (1 for the first) and the time it was
added; an item and its number are never deleted.

```quint
pure val titleMin = 8
pure val titleMax = 120
pure val descriptionMax = 4000
pure val openLimit = 50
pure def titleFits(chars: int): bool = chars >= titleMin and chars <= titleMax
pure def descriptionFits(chars: int): bool = chars >= 1 and chars <= descriptionMax
pure def nextNumber(highest: int): int = highest + 1
pure def mayAdd(owner: bool, listed: bool, titleLength: int, descriptionLength: int, open: int, blank: bool): bool =
  owner and listed and titleFits(titleLength) and descriptionFits(descriptionLength) and open < openLimit and not(blank)
pure def lawOnlyAnOwnerAdds(listed: bool, titleLength: int, descriptionLength: int, open: int, blank: bool): bool =
  not(mayAdd(false, listed, titleLength, descriptionLength, open, blank))
pure def lawOnlyAListedRepository(owner: bool, titleLength: int, descriptionLength: int, open: int, blank: bool): bool =
  not(mayAdd(owner, false, titleLength, descriptionLength, open, blank))
pure def lawFiftyOpenFillTheProject(owner: bool, listed: bool, titleLength: int, descriptionLength: int, blank: bool): bool =
  not(mayAdd(owner, listed, titleLength, descriptionLength, openLimit, blank))
pure def lawBlankTextIsNeverAdded(owner: bool, listed: bool, titleLength: int, descriptionLength: int, open: int): bool =
  not(mayAdd(owner, listed, titleLength, descriptionLength, open, true))
pure def lawNumbersOnlyGrow(highest: int): bool = highest >= 0 implies nextNumber(highest) > highest
pure val titleLengthValues = Set(7, 8, 120, 121)
pure val descriptionLengthValues = Set(0, 1, 4000, 4001)
pure val openValues = Set(0, 49, 50)
pure val listedValues = Set(true, false)
pure val blankValues = Set(true, false)
pure val highestValues = Set(0, 1, 9)
```

### An open item is finished once, as done or withdrawn, and then never changes

A current owner marks an open item done or withdrawn; the time is stored.
A done or withdrawn item is never changed again and leaves the public list.

```quint
type ItemState = Open | Done | Withdrawn
type Finish = MarkDone | Withdraw
pure def finished(held: ItemState, owner: bool, choice: Finish): ItemState =
  if (held != Open or not(owner)) held
  else match choice {
    | MarkDone => Done
    | Withdraw => Withdrawn
  }
pure def listedPublicly(held: ItemState): bool = held == Open
pure def lawFinishedNeverChanges(owner: bool, choice: Finish): bool =
  finished(Done, owner, choice) == Done and finished(Withdrawn, owner, choice) == Withdrawn
pure def lawOnlyAnOwnerFinishes(held: ItemState, choice: Finish): bool = finished(held, false, choice) == held
pure def lawFinishedLeavesTheList(owner: bool, choice: Finish): bool =
  owner implies not(listedPublicly(finished(Open, owner, choice)))
pure val heldValues = Set(Open, Done, Withdrawn)
pure val choiceValues = Set(MarkDone, Withdraw)
pure val ownerValues = Set(true, false)
```

### A write is a same-origin JSON request from a current owner naming an action

`POST /api/v1/projects/<project>/wanted` takes either
`{ action: "add", repository, title, description }` or
`{ action: "done" | "withdraw", number }`. A write is admitted in this order:
a request whose `Origin` is not the request's own origin or whose content
type is not `application/json` answers 403 `origin_forbidden`; a signed-out
caller 401 `unauthorized`; a project that does not exist 404 `not_found`;
GitHub not answering the authority read 503 `github_unavailable`; a caller
who is not a current owner 403 `owner_required`; a body that is not a JSON
object of at most 8 KiB 400 `invalid_request`; an unknown action, or keys
other than exactly those of its action, 400 `invalid_request`; an add the
rule above refuses 400 `invalid_item`; a number that is not an open item of
the project 404 `not_found`. An admitted add answers 201 with the item; an
admitted finish answers 200 with the item.

```quint
type WriteRequest = { sameOriginJson: bool, signedIn: bool, project: bool, authorityRead: bool, owner: bool,
  jsonObject: bool, exactFields: bool, validItem: bool, openNumber: bool }
type WriteAdmission = WriteAdmitted | WriteOriginForbidden | WriteSignInRequired | WriteNoProject | WriteGithubDown
  | WriteOwnerRequired | WriteBodyNotObject | WriteUnexpectedFields | WriteInvalidItem | WriteNotFound
pure def writeAdmission(request: WriteRequest): WriteAdmission =
  if (not(request.sameOriginJson)) WriteOriginForbidden
  else if (not(request.signedIn)) WriteSignInRequired
  else if (not(request.project)) WriteNoProject
  else if (not(request.authorityRead)) WriteGithubDown
  else if (not(request.owner)) WriteOwnerRequired
  else if (not(request.jsonObject)) WriteBodyNotObject
  else if (not(request.exactFields)) WriteUnexpectedFields
  else if (not(request.validItem)) WriteInvalidItem
  else if (not(request.openNumber)) WriteNotFound
  else WriteAdmitted
pure def lawANonOwnerIsNeverAdmitted(request: WriteRequest): bool =
  not(request.owner) implies writeAdmission(request) != WriteAdmitted
pure def lawCrossOriginIsRefusedFirst(request: WriteRequest): bool =
  not(request.sameOriginJson) implies writeAdmission(request) == WriteOriginForbidden
pure val admittedWrite: WriteRequest = { sameOriginJson: true, signedIn: true, project: true, authorityRead: true, owner: true,
  jsonObject: true, exactFields: true, validItem: true, openNumber: true }
pure val requestValues = Set(admittedWrite, { ...admittedWrite, sameOriginJson: false }, { ...admittedWrite, signedIn: false },
  { ...admittedWrite, project: false }, { ...admittedWrite, authorityRead: false }, { ...admittedWrite, owner: false },
  { ...admittedWrite, jsonObject: false }, { ...admittedWrite, exactFields: false }, { ...admittedWrite, validItem: false },
  { ...admittedWrite, openNumber: false })
```

## Story: Find the wanted work of a project

> As a contributor or an agent, I want one public list of the work a
> project's maintainers want, so that I start where my work is most likely
> to be merged.

### The public list serves a project's open items, newest first, at most 50

`GET /api/v1/projects/<project>/wanted` answers, for anyone, the project's
open items, newest first: number, repository, title, description, link and
the time it was added. A project that does not exist answers 404
`not_found`. The project page lists them first under suggested work, the
contributor skill reads them before the GitHub issues, and agent discovery
names the list for each project. An item was open when a pull request was
opened when it was added at or before that moment and was not finished by
then.

```quint
pure val servedLimit = 50
pure def openAt(addedAt: int, finishedAt: int, opened: int): bool =
  addedAt <= opened and (finishedAt <= 0 or finishedAt > opened)
pure def lawAddedLaterIsNotOpen(addedAt: int, finishedAt: int, opened: int): bool =
  addedAt > opened implies not(openAt(addedAt, finishedAt, opened))
pure def lawFinishedBeforeIsNotOpen(addedAt: int, finishedAt: int, opened: int): bool =
  (finishedAt > 0 and finishedAt <= opened) implies not(openAt(addedAt, finishedAt, opened))
pure val addedAtValues = Set(1, 5, 9)
pure val finishedAtValues = Set(0, 4, 5, 9)
pure val openedValues = Set(5)
```
