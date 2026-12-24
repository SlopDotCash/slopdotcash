# Size a merge from what landed

Operator decision, 23 December 2026: a merge large enough to be a standout is
sized from what it added to its target branch, read from Slop's own copy of
the repository. The size no longer depends on rebuilding the pull request and
everything related to it from GitHub, which left 1,038 large December merges
without a size: GitHub withholds long and binary files, groups stop at 32
pull requests, and a run can end before it records anything. This command
reads and sizes. It publishes nothing and changes no Points.

`size-landed read` writes one change per merge from the local copies and needs
no credential. `size-landed size` sends each change to the [value
models](./valueInference.md) with the same size bands and
appends one line per merge to its results. Everything in a change is untrusted
data, and no code from it runs.

## Story: Size a merge from what landed

> As a contributor whose large pull request was merged, I want it sized from
> what it added, so that a big file, a long history or a crowded month never
> leaves it without an answer.

### The change is what the merge added to its target branch

The change runs from the parent that is not the pull request's head to the
merge. A squash merge has one parent and uses it. A rebase merge also has one:
when its last commits carry the pull request's own commit subjects in order,
the change starts before the first of them. When a merge shows more changed
lines than the pull request holds, because it was made in the other direction,
the pull request's own change from the shared ancestor is used instead, so a
size never exceeds the pull request. When the target branch already holds a
commit whose subject says it merged this same pull request, a maintainer landed
the work by hand first, and the pull request's own change is used, so landing
it twice never leaves the author with nothing.

```quint
pure def countedLines(landed: int, own: int): int = if (landed > own) own else landed
pure def lawNeverMoreThanThePullRequest(landed: int, own: int): bool = countedLines(landed, own) <= own
pure def lawNeverMoreThanLanded(landed: int, own: int): bool = countedLines(landed, own) <= landed
pure val landedValues = Set(0, 1, 299, 300, 5000)
pure val ownValues = Set(0, 1, 299, 300, 5000)
```

### Work an earlier accepted merge already landed is left out

A merge into a feature branch is accepted work of its own, and the later merge
of that branch carries it again. Commits that an earlier accepted merge landed
are taken out. A file only the commits left touched is read as it landed, and a
file an earlier merge also touched is read from those commits alone. A merge with none left, or
one that carries more than 200 earlier merges, is a promotion and keeps the
standard size.

```quint
pure val promotionLimit = 200
type Carried = { earlierMerges: int, ownCommits: int }
pure def promotes(c: Carried): bool = c.earlierMerges > 0 and (c.ownCommits == 0 or c.earlierMerges > promotionLimit)
pure def lawNothingCarriedIsNoPromotion(ownCommits: int): bool = not(promotes({ earlierMerges: 0, ownCommits: ownCommits }))
pure def lawRepeatedWorkIsPromotion(earlierMerges: int): bool =
  earlierMerges > 0 implies promotes({ earlierMerges: earlierMerges, ownCommits: 0 })
pure val earlierMergesValues = Set(0, 1, 200, 201)
pure val ownCommitsValues = Set(0, 1, 40)
```

### Generated, vendored, data and binary files are listed and never read

Lock files, build output, vendored and generated code, data files past 1,000
changed lines and binary files are named with their line counts. They never
stop the source beside them from being sized and never count toward the 300
lines. Reading stops at 6,000 changed lines a file and 20,000 a merge, shortest
files first; a file past that is listed as not read. Notebooks and files in a
folder named build are source, because people write them by hand.

```quint
type FileKind = SourceFile | LockFile | GeneratedFile | DataFile | BinaryFile
pure val dataLineLimit = 1000
pure val fileLineLimit = 6000
pure def countsAsSource(kind: FileKind, changed: int): bool =
  kind == SourceFile or (kind == DataFile and changed <= dataLineLimit)
pure def readsFile(kind: FileKind, changed: int): bool = countsAsSource(kind, changed) and changed <= fileLineLimit
pure def lawOnlySourceIsRead(kind: FileKind, changed: int): bool = readsFile(kind, changed) implies countsAsSource(kind, changed)
pure def lawGeneratedNeverCounts(changed: int): bool =
  not(countsAsSource(LockFile, changed)) and not(countsAsSource(GeneratedFile, changed)) and not(countsAsSource(BinaryFile, changed))
pure val kindValues: Set[FileKind] = Set(SourceFile, LockFile, GeneratedFile, DataFile, BinaryFile)
pure val changedValues = Set(1, 1000, 1001, 6000, 6001)
```

### Every merge ends sized, at the standard size for a stated reason, or waiting for another try

A merge that lands fewer than 300 lines of source, or that is a promotion, has
the standard size without a model. Any other is read whole in one call, or in
parts whose notes one last call judges together. A service that refuses five merges in a row, as it does when an account runs
out of credit, ends the run with that message; the rest wait for the next run.
The answer always names one band: this route offers no unresolved answer,
because acceptance and overlap are settled before the model reads, and doubt
lowers the band. A malformed answer is refused and the next model is asked. A merge no model answered waits and is tried again by the next
run; it is never recorded as sized or standard.

```quint
pure val standardLines = 300
type LandedOutcome = LandedSized | LandedStandard | LandedWaiting
type LandedFacts = { carried: Carried, sourceLines: int, partsAnswered: bool, answered: bool }
pure def keepsStandard(f: LandedFacts): bool = promotes(f.carried) or f.sourceLines < standardLines
pure def outcomeOf(f: LandedFacts): LandedOutcome =
  if (keepsStandard(f)) LandedStandard
  else if (f.partsAnswered and f.answered) LandedSized
  else LandedWaiting
pure def lawFailureIsNeverASize(f: LandedFacts): bool =
  (not(f.answered) or not(f.partsAnswered)) implies outcomeOf(f) != LandedSized
pure def lawFailureIsNeverStandard(f: LandedFacts): bool =
  not(keepsStandard(f)) implies outcomeOf(f) != LandedStandard
pure val fValues: Set[LandedFacts] = Set(
  { carried: { earlierMerges: 0, ownCommits: 3 }, sourceLines: 299, partsAnswered: true, answered: false },
  { carried: { earlierMerges: 0, ownCommits: 3 }, sourceLines: 300, partsAnswered: true, answered: true },
  { carried: { earlierMerges: 0, ownCommits: 3 }, sourceLines: 9000, partsAnswered: false, answered: false },
  { carried: { earlierMerges: 2, ownCommits: 0 }, sourceLines: 9000, partsAnswered: true, answered: true },
  { carried: { earlierMerges: 201, ownCommits: 5 }, sourceLines: 9000, partsAnswered: true, answered: true })
```

### A size is bound to its merge commit and a changed row is refused

A result row names the pull request, its head, its merge commit, the commit
the change starts from and the merge time, with the size, the reason, the
rubric version, the model that answered and when. Its digest is the SHA-256
of those facts. A reader recomputes the digest and refuses a row that does
not match, so a size edited by hand, cut short or copied to another merge is
never used. When several rows of one merge are valid, the last one that is
not waiting counts.

```quint
type SizeRow = { merge: str, digest: str, recomputed: str, waiting: bool }
pure def rowUsable(row: SizeRow, acceptedMerge: str): bool =
  not(row.waiting) and row.digest != "" and row.digest == row.recomputed and row.merge != "" and row.merge == acceptedMerge
pure def lawChangedRowIsRefused(row: SizeRow, acceptedMerge: str): bool =
  row.digest != row.recomputed implies not(rowUsable(row, acceptedMerge))
pure def lawOtherMergeIsRefused(row: SizeRow, acceptedMerge: str): bool =
  row.merge != acceptedMerge implies not(rowUsable(row, acceptedMerge))
pure def lawWaitingRowIsNoSize(row: SizeRow, acceptedMerge: str): bool = row.waiting implies not(rowUsable(row, acceptedMerge))
pure val rowValues: Set[SizeRow] = Set(
  { merge: "m1", digest: "d1", recomputed: "d1", waiting: false },
  { merge: "m1", digest: "d1", recomputed: "d2", waiting: false },
  { merge: "m1", digest: "d1", recomputed: "d1", waiting: true },
  { merge: "", digest: "", recomputed: "", waiting: false })
pure val acceptedMergeValues = Set("m1", "m2", "")
```
