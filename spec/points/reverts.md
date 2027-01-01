# Reverted and later-fixed merges

Operator decision, 4 December 2026: a merged pull request on any project
loses its merge credit when a later merged pull request of the same
repository reverts it, as long as the revert lands before the pull request's
month freezes. A revert of a revert restores the original. A revert pull
request earns no merge credit itself, effective or not: it adds no new work,
and otherwise "Revert X" pull requests would become a way to earn Points. A
later merged pull request that says it fixes an earlier merged pull request
only flags it; no Points change. A revert seen after the reverted pull
request's month froze rewrites nothing: the pull request is published with a
flag so its project's owner can cut the row.

The scorer reads only what the census already collected for each merged pull
request: its number, merge time, title, body, the time the body was last
edited and the files its commits changed. A revert merged outside the
collected window is not seen. The shell turns the title and body into the
record below. A title is a revert title when, trimmed, its first word is
"Revert" in any case; "Reverted" and "Reverting" are not. HTML comments,
closed or not, fenced code and inline code spans are left out of the body. A body's references are the forms `#N`,
`owner/name#N` and `https://github.com/owner/name/pull/N`; a reference that
names another repository is ignored, so a revert in another repository never
touches this one. `revertsNumber` is the number of a reference that follows
the word "Reverts" (any case) and that the rule on proof below admits, or a
reference to a pull request outside the window, or 0 when there is none.
`fixesNumbers` lists the numbers of every reference that follows a closing
keyword (close, closes, closed, fix, fixes, fixed, resolve, resolves,
resolved, any case, with an optional colon). A fix reference to an issue
never matches, because only merged pull requests are compared.

A reverted pull request is held (`reverted`), as is the revert itself
(`revert`). Neither earns merge or review credit. Both
publish their own value coverage status, `reverted` with `revertedBy` (the
effective revert's number) and `revert`, and the [Points
journal](./journal.md) zeroes credit already recorded for either while its
month is open. A merged pull request that a later merge says it fixes
carries `laterFixedBy`, the numbers of those merges, and keeps its status.

## Story: Take back credit for a merge that a later merge reverts

> As a project owner, I want a merged pull request that a later merge
> reverts to lose its Points, so that a bad merge does not keep paying, and I
> want a merge a later one says it fixes to be marked, so that I can judge it
> myself.

### A revert names an earlier merged pull request of its own repository by its title and a Reverts reference

A merged pull request is a revert when its title is a revert title and its
body has a Reverts reference. It reverts merged pull request T when that
reference is T's number and T merged strictly before it.

```quint
type RevertPull = { number: int, mergedAt: int, revertTitle: bool, revertsNumber: int, fixesNumbers: List[int] }
pure val noFixes: List[int] = List()
pure def isRevert(p: RevertPull): bool = p.revertTitle and p.revertsNumber > 0
pure def reverts(r: RevertPull, t: RevertPull): bool =
  isRevert(r) and r.revertsNumber == t.number and r.number != t.number and t.mergedAt < r.mergedAt
pure def lawRevertNeedsTitle(r: RevertPull, t: RevertPull): bool = not(r.revertTitle) implies not(reverts(r, t))
pure def lawRevertOnlyEarlier(r: RevertPull, t: RevertPull): bool = reverts(r, t) implies t.mergedAt < r.mergedAt
pure val rValues = Set(
  { number: 3, mergedAt: 3, revertTitle: true, revertsNumber: 1, fixesNumbers: noFixes },
  { number: 2, mergedAt: 2, revertTitle: false, revertsNumber: 1, fixesNumbers: List(1) },
  { number: 4, mergedAt: 1, revertTitle: true, revertsNumber: 1, fixesNumbers: noFixes })
pure val tValues = Set(
  { number: 1, mergedAt: 1, revertTitle: false, revertsNumber: 0, fixesNumbers: noFixes },
  { number: 3, mergedAt: 3, revertTitle: true, revertsNumber: 1, fixesNumbers: noFixes })
```

### A claimed revert counts only when its merged changes undo the target and the claim was there at the merge

The author of a merged pull request can edit its title and body for ever, and
commit hashes are public, so neither proves anything. A claim counts for
another pull request's credit only when both hold:

- The body was never edited, or last edited no later than the merge. An edit
  time that is not known does not count. The title needs no such check: the
  claim in the body already stood when a maintainer merged it.
- The merged changes undo the target: at least four fifths of the target's
  changed lines are in files whose changes the revert takes back. A file is
  taken back when the revert adds there as many lines as the target removed
  and removes as many as it added. Where the target has several commits, whose
  counts can include lines it wrote twice, the net change must be the opposite
  and neither count larger than the one it undoes. A renamed file is compared
  under both its names. When one pull request reverts several, a file they
  share is compared with their sum. Other files in the revert do not matter.

Files that were not read, or not read whole, prove nothing, and a commit hash
in the body proves nothing. A claim that does not count leaves the other
merge its credit; the pull request that made it still earns none, and the
project's owner can cut a row by hand (operator decision, 15 December 2026).

```quint
type FileLines = { additions: int, deletions: int }
pure val unknownEdit = -1
pure def claimStood(mergedAt: int, bodyEditedAt: int): bool = bodyEditedAt != unknownEdit and bodyEditedAt <= mergedAt
pure def fileUndone(target: FileLines, taken: FileLines, single: bool): bool =
  target.additions + target.deletions > 0 and
    (if (single) taken.additions == target.deletions and taken.deletions == target.additions
     else taken.additions + taken.deletions > 0 and taken.additions - taken.deletions == target.deletions - target.additions and
       taken.additions <= target.deletions and taken.deletions <= target.additions)
pure def undoes(undoneLines: int, targetLines: int): bool = targetLines > 0 and undoneLines * 5 >= targetLines * 4
pure def revertProven(mergedAt: int, bodyEditedAt: int, filesRead: bool, undoneLines: int, targetLines: int): bool =
  claimStood(mergedAt, bodyEditedAt) and filesRead and undoes(undoneLines, targetLines)
pure def lawLaterEditNeverProves(mergedAt: int, bodyEditedAt: int, filesRead: bool, undoneLines: int, targetLines: int): bool =
  bodyEditedAt > mergedAt implies not(revertProven(mergedAt, bodyEditedAt, filesRead, undoneLines, targetLines))
pure def lawUnreadFilesNeverProve(mergedAt: int, bodyEditedAt: int, undoneLines: int, targetLines: int): bool =
  not(revertProven(mergedAt, bodyEditedAt, false, undoneLines, targetLines))
pure def lawUnrelatedChangesNeverProve(mergedAt: int, bodyEditedAt: int, filesRead: bool, targetLines: int): bool =
  not(revertProven(mergedAt, bodyEditedAt, filesRead, 0, targetLines))
pure def lawExactInverseUndoesAFile(target: FileLines, single: bool): bool =
  (target.additions >= 0 and target.deletions >= 0 and target.additions + target.deletions > 0) implies
    fileUndone(target, { additions: target.deletions, deletions: target.additions }, single)
pure val targetValues = Set({ additions: 0, deletions: 0 }, { additions: 1, deletions: 1 }, { additions: 40, deletions: 2 })
pure val takenValues = targetValues
pure val mergedAtValues = Set(5, 10)
pure val bodyEditedAtValues = Set(0, 5, 11, unknownEdit)
pure val undoneLinesValues = Set(0, 79, 80, 100)
pure val targetLinesValues = Set(0, 100)
```

### A merge that an effective revert reverts is reverted, and a revert of a revert restores it

The merges of one repository are read latest first. A revert is effective
unless a later effective revert reverts it; each effective revert reverts
its target. So a revert of a revert leaves the original standing, and a
third revert in the chain reverts it again.

```quint
pure def revertedNumbers(latestFirst: List[RevertPull]): Set[int] =
  latestFirst.foldl(Set(), (reverted, p) =>
    if (isRevert(p) and not(reverted.contains(p.number)) and latestFirst.some(t => reverts(p, t)))
      reverted.union(Set(p.revertsNumber))
    else reverted)
pure val noPulls: List[RevertPull] = List()
pure def revertOf(t: RevertPull): RevertPull =
  { number: t.number + 1, mergedAt: t.mergedAt + 1, revertTitle: true, revertsNumber: t.number, fixesNumbers: noFixes }
pure def lawRevertedByALaterRevert(t: RevertPull): bool =
  t.number > 0 implies revertedNumbers(List(revertOf(t), t)).contains(t.number)
pure def lawRevertOfRevertRestores(t: RevertPull): bool =
  val first = revertOf(t)
  t.number > 0 implies not(revertedNumbers(List(revertOf(first), first, t)).contains(t.number))
pure def lawEarlierMergeRevertsNothingLater(r: RevertPull, t: RevertPull): bool =
  (r.mergedAt <= t.mergedAt and r.number != t.number) implies not(revertedNumbers(List(t, r)).contains(t.number))
pure val latestFirstValues = Set(
  noPulls,
  List({ number: 2, mergedAt: 2, revertTitle: true, revertsNumber: 1, fixesNumbers: noFixes },
    { number: 1, mergedAt: 1, revertTitle: false, revertsNumber: 0, fixesNumbers: noFixes }))
```

### A reverted merge and every revert earn no merge credit

```quint
pure def mergeCredited(p: RevertPull, reverted: Set[int]): bool = not(isRevert(p)) and not(reverted.contains(p.number))
pure def lawRevertNeverCredited(p: RevertPull, reverted: Set[int]): bool = isRevert(p) implies not(mergeCredited(p, reverted))
pure def lawRevertedNeverCredited(p: RevertPull, reverted: Set[int]): bool = reverted.contains(p.number) implies not(mergeCredited(p, reverted))
pure val pValues = Set(
  { number: 1, mergedAt: 1, revertTitle: false, revertsNumber: 0, fixesNumbers: noFixes },
  { number: 2, mergedAt: 2, revertTitle: true, revertsNumber: 1, fixesNumbers: noFixes },
  { number: 3, mergedAt: 3, revertTitle: false, revertsNumber: 0, fixesNumbers: List(1) })
```

### A revert never rewrites a frozen month; it flags the reverted merge for its owner

A reverted merge whose month is still open loses the credit already
recorded for it. When its month froze first nothing is rewritten, and the
merge is reported for owner review with the revert that reverted it.

```quint
type RevertEffect = CreditKept | CreditZeroed | FlaggedAfterFreeze
pure def revertEffect(reverted: bool, frozen: bool): RevertEffect =
  if (not(reverted)) CreditKept else if (frozen) FlaggedAfterFreeze else CreditZeroed
pure def lawFrozenNeverZeroed(reverted: bool): bool = revertEffect(reverted, true) != CreditZeroed
pure def lawOpenRevertZeroes(frozen: bool): bool = revertEffect(true, frozen) == CreditZeroed iff not(frozen)
```

### A later fix only flags the earlier merge and never changes credit

A merged pull request F marks an earlier merged pull request T of the same
repository as later fixed when F's closing references name T's number.

```quint
pure def fixes(f: RevertPull, t: RevertPull): bool =
  f.number != t.number and t.mergedAt < f.mergedAt and f.fixesNumbers.includes(t.number)
pure def laterFixedBy(pulls: List[RevertPull], t: RevertPull): List[int] =
  pulls.foldl(noFixes, (found, f) => if (fixes(f, t)) found.append(f.number) else found)
pure def lawFixNeverChangesCredit(p: RevertPull, reverted: Set[int], fixesNumbers: List[int]): bool =
  mergeCredited({ ...p, fixesNumbers: fixesNumbers }, reverted) == mergeCredited(p, reverted)
pure def lawFixOnlyEarlier(f: RevertPull, t: RevertPull): bool = fixes(f, t) implies t.mergedAt < f.mergedAt
pure val fValues = rValues
pure val pullsValues = latestFirstValues
```
