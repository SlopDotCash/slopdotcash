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
request: its number, merge time, title and body. A revert merged outside the
collected window is not seen. The shell turns the title and body into the
record below. A title is a revert title when, trimmed, it starts with
"Revert" in any case. A body's references are the forms `#N`,
`owner/name#N` and `https://github.com/owner/name/pull/N`; a reference that
names another repository is ignored, so a revert in another repository never
touches this one. `revertsNumber` is the number of the first reference that
follows the word "Reverts" (any case), or 0 when there is none.
`fixesNumbers` lists the numbers of every reference that follows a closing
keyword (close, closes, closed, fix, fixes, fixed, resolve, resolves,
resolved, any case, with an optional colon). A fix reference to an issue
never matches, because only merged pull requests are compared.

A reverted pull request is held (`reverted`) and its own and its reviews'
credit is not offered; a revert pull request is held (`revert`). "Merge
credit" in the rule below covers the merge and the reviews on it. Both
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
