# Local Git object reads

PRD section 9, operator decision 20 November 2026: a trusted main collection
may answer exact Git tree and commit reads from bare clones of the
repositories it collects, so that immutable objects do not spend the GitHub
allowance (`scripts/local-git-objects.ts`, the local branch of
`githubIngestionReadTransport` in `scripts/github-ingestion-read.ts`; main
0fe8fe7a3, development 7f71c6ce9; the legacy `local_git_objects` model).
The release workflow clones the repository and `vars.LOCAL_GIT_REPOSITORIES`
anonymously into the runner's temporary directory (never into the bundle)
and names them with `SLOP_LOCAL_GIT_DIR` (`<root>/<owner>/<repo>.git`). This
machine is the collector's local reader. Every API read it does not answer
locally is the [ingestion read](./ingestion.md) to GitHub, unchanged.
Operator decision, 29 November 2026: when the runner keeps a folder
(`vars.SLOP_COLLECTOR_HOME`), the clones live in its `local-git` directory,
cover every collected repository and are fetched instead of cloned again. A
clone whose fetch failed still answers the objects it holds, which a commit
id fixes.

## Story: Read immutable Git objects without spending the GitHub allowance

> As the operator, I want the collector to answer a Git tree or commit read
> from a local clone only when the answer is certain to equal GitHub's, so
> that a collection spends fewer GitHub requests and never reads different
> data.

### A Git tree or commit read is answered from a local clone only when the answer is certain to equal GitHub's

Only a GET of `https://api.github.com/repos/<owner>/<repo>/git/trees/<40-hex>`
(with no query, or exactly `?recursive=1`) or `/git/commits/<40-hex>` (with no
query), whose address carries no credentials or fragment, whose `Accept` is
absent or `application/vnd.github+json` and which has no `Range` and no
`If-*` header, is offered to the clones, after the read's deadline check. A
clone answers only an object of the right type that it holds, whose every
served field it is certain of: a tree whose entries all have the modes
`040000`, `100644`, `100755` or `120000`, with UTF-8 names and at most 20,000
entries; a commit in UTF-8 with no carriage
return, one tree, its parents, one author and one committer of the form
`name <email> seconds ±zone`, only signature or merge-tag headers besides,
and no two trailing newlines in its message; and, served, either body is at
most 5 MiB. Anything else (an unknown
repository, a missing object, a submodule, an encoding header, an odd
identity) is declined and the read goes to GitHub. A local answer is a 200
`application/json; charset=utf-8` response that bypasses the immutable and
discussion caches.

Each clone keeps two long-lived `git cat-file` readers, `--batch` for
objects and `--batch-check` for blob sizes, with lazy fetching off; this
machine is one of them. A reader answers pipelined requests in order. If it
dies, every waiting request is declined to GitHub, and the next request
starts a fresh reader. Nothing is
lost or answered twice: every request offered is served locally, declined to
GitHub or still waiting. The shell logs `local git objects: <served> served
from local clones, <declined> read from GitHub instead`, where `declined`
counts only the reads of a cloned repository it could not serve.

```quint
pure val maxTreeEntries = 20000
pure val maxLocalBytes = 5242880
type ReaderState = ReaderIdle | ReaderRunning | ReaderDead
type GitObjectKind = TreeObject | CommitObject
type GitQuery = NoQuery | RecursiveQuery | OtherQuery
type GitRead = { isGet: bool, apiOrigin: bool, exactAddress: bool, objectPath: bool, kind: GitObjectKind, query: GitQuery,
  plainAccept: bool, rangeOrConditional: bool }
type LocalObject = { held: bool, rightType: bool, certainFields: bool, entries: int, bytes: int }
type LocalReads = { reader: ReaderState, pending: int, localServed: int, declined: int, asked: int }
pure val initial: LocalReads = { reader: ReaderIdle, pending: 0, localServed: 0, declined: 0, asked: 0 }
pure def offeredLocally(q: GitRead): bool =
  q.isGet and q.apiOrigin and q.exactAddress and q.objectPath and q.plainAccept and not(q.rangeOrConditional) and
    (q.query == NoQuery or (q.query == RecursiveQuery and q.kind == TreeObject))
pure def certain(found: LocalObject): bool =
  found.held and found.rightType and found.certainFields and found.entries >= 0 and found.entries <= maxTreeEntries and
    found.bytes >= 0 and found.bytes <= maxLocalBytes
pure def canOffer(s: LocalReads, gitRead: GitRead): bool = offeredLocally(gitRead)
pure def offer(s: LocalReads, gitRead: GitRead): LocalReads =
  { ...s, reader: ReaderRunning, pending: s.pending + 1, asked: s.asked + 1 }
pure def canAnswer(s: LocalReads, found: LocalObject): bool = s.reader == ReaderRunning and s.pending > 0
pure def answer(s: LocalReads, found: LocalObject): LocalReads =
  if (certain(found)) { ...s, pending: s.pending - 1, localServed: s.localServed + 1 }
  else { ...s, pending: s.pending - 1, declined: s.declined + 1 }
pure def canCrash(s: LocalReads): bool = s.reader == ReaderRunning
pure def crash(s: LocalReads): LocalReads = { ...s, reader: ReaderDead, declined: s.declined + s.pending, pending: 0 }
pure def alwaysAccounted(s: LocalReads): bool =
  s.pending >= 0 and s.localServed >= 0 and s.declined >= 0 and s.localServed + s.declined + s.pending == s.asked
pure def alwaysOnlyRunningReaderWaits(s: LocalReads): bool = s.reader != ReaderRunning implies s.pending == 0
pure def stepAnswersNeverWithdrawn(before: LocalReads, after: LocalReads): bool =
  after.localServed >= before.localServed and after.declined >= before.declined and after.asked >= before.asked
pure def lawOnlyExactReadsOffered(q: GitRead): bool =
  (not(q.isGet) or not(q.apiOrigin) or not(q.exactAddress) or q.rangeOrConditional or not(q.plainAccept) or
    q.query == OtherQuery or (q.kind == CommitObject and q.query != NoQuery)) implies not(offeredLocally(q))
pure def lawUncertainObjectDeclined(found: LocalObject): bool =
  (not(found.held) or not(found.rightType) or not(found.certainFields) or found.entries > maxTreeEntries or
    found.bytes > maxLocalBytes) implies not(certain(found))
pure def sometimesServedLocally(s: LocalReads): bool = s.localServed > 0 and s.declined > 0
pure def sometimesCrashDeclinedWaiting(s: LocalReads): bool = s.reader == ReaderDead and s.declined >= 2
pure def sometimesRestartedAfterCrash(s: LocalReads): bool = s.reader == ReaderRunning and s.declined > 0 and s.localServed > 0
```

### A line proof or an implementation digest takes its objects from the local clone first, checked like a GitHub fetch, and asks GitHub only for what the clone cannot give

Operator decision, 18 December 2026. A line proof (the accepted line counts of
a pull request with several commits) and an implementation digest (the raw
change an accepted merge made) read their Git objects from an empty temporary
repository they fetch into. When `SLOP_LOCAL_GIT_DIR` holds a clone of the pull
request's repository, the objects the clone holds in each batch are fetched
from the clone and only the rest from `https://github.com`; a read whose
objects are all in the clone makes no network call. A digest batch that GitHub
refuses is split in half, as before. A fetch from the
clone uses the same depth, the same blob filter and the same object checks
(`fetch.fsckObjects`) as one from GitHub, so both give the same answer. The
clone is only read: nothing is written to it or lazily fetched into it, and
its ownership is trusted for that one read. A clone that is missing, shallow,
unreadable or lacks an object (a blobless clone, or one a fetch has not
finished updating) is not an error: what it cannot give comes from GitHub, and
after a failed or 30-second fetch from it the read asks GitHub for everything
else. An object that GitHub no longer serves but the clone holds still proves,
because its id fixes its content. A line proof that could not be read is
reported apart from one that shows the lines cannot be proved, and a digest
whose objects could not be read is unavailable.

The recovery of file bytes for a retained attribution, when GitHub leaves a
diff out, reads its objects the same way: it fetches only the commits its
requests name, at depth 1 and without blobs, and then only the blobs those
paths hold, so it never downloads the repository's history. The Git version, the object checks, each blob's hash and
the 256 MiB expansion limit are as before, a fetch GitHub refuses is tried
three times, and a recovery that still cannot be made holds the attribution.
A merge reconstruction needs the history and still fetches it from GitHub.

Operator decision, 19 December 2026: starting a process from a collector that
holds several gigabytes is slow, so the collection program starts one small
helper process and the helper runs each of these Git commands, at most 16 at
once. A command run by the helper has the same arguments, environment, input,
directory, output limit and time limit as one run directly and gives the same
bytes, exit code or refusal. An interrupted command has ended before the
collection goes on, and the helper ends its commands and itself when the
collector is gone. When the helper cannot start, dies or does not answer, the
collector logs one line, ends what the helper left running and runs the
unanswered and all later commands directly; an answer cut short is never used.
The long-lived `git cat-file` readers are started directly, and no other
program uses the helper.

```quint
type ProofObjectSource = FromClone | FromGithub
pure def proofObjectSource(cloneUsable: bool, held: bool, cloneFetched: bool): ProofObjectSource =
  if (cloneUsable and held and cloneFetched) FromClone else FromGithub
pure def lawUnusableCloneAsksGithub(held: bool, cloneFetched: bool): bool =
  proofObjectSource(false, held, cloneFetched) == FromGithub
pure def lawMissingObjectAsksGithub(cloneUsable: bool, cloneFetched: bool): bool =
  proofObjectSource(cloneUsable, false, cloneFetched) == FromGithub
pure def lawFailedCloneFetchAsksGithub(cloneUsable: bool, held: bool): bool =
  proofObjectSource(cloneUsable, held, false) == FromGithub
```

### A commit range GitHub cannot compare is listed from the local clone and every commit is still read from GitHub

Operator decision, 27 December 2026. The commits of a merged pull request with
more than 250 come from GitHub's comparison of its base and head. When GitHub
answers, after the usual attempts, that the diff takes too long to generate, it
refuses every page of that comparison, so the ids are listed from the
repository's clone instead (`git rev-list --reverse <base>..<head>`, the same
commits in the same order) and each commit's message, parents and author are
read from GitHub's commit list, which needs no diff and names the same authors
as the comparison. The list is used only when it holds exactly the number of
commits GitHub reports for the pull request, none twice, the head and every
commit the pull request itself lists. Otherwise (no clone, a shallow one, a
missing object or another count) that one pull request cannot be read whole: a
`full` or `delta` collection leaves it out, names it and puts it on the dirty
list, as the [census](./census.md) does for any such item, and a `strict` one
stops. The historical corrections collection reads the same way: its census
and its accepted sources list a refused range from the clone, and without a
clone that lists exactly those commits the campaign stops rather than
recording incomplete evidence.

```quint
type RangeSource = FromComparison | FromCloneList | RangeUnread
pure def rangeSource(refused: bool, listed: int, distinct: int, reported: int, holdsHead: bool): RangeSource =
  if (not(refused)) FromComparison
  else if (listed == reported and distinct == reported and holdsHead) FromCloneList
  else RangeUnread
pure def lawComparisonIsPreferred(listed: int, distinct: int, reported: int, holdsHead: bool): bool =
  rangeSource(false, listed, distinct, reported, holdsHead) == FromComparison
pure def lawCloneListIsWhole(listed: int, distinct: int, reported: int, holdsHead: bool): bool =
  rangeSource(true, listed, distinct, reported, holdsHead) != FromCloneList or
    (listed == reported and distinct == reported and holdsHead)
```

### Simulation samples include exact, conditional and recursive commit reads and uncertain objects

```quint
pure val treeRead: GitRead = { isGet: true, apiOrigin: true, exactAddress: true, objectPath: true, kind: TreeObject,
  query: RecursiveQuery, plainAccept: true, rangeOrConditional: false }
pure val gitReadValues = Set(treeRead, { ...treeRead, kind: CommitObject, query: NoQuery },
  { ...treeRead, kind: CommitObject }, { ...treeRead, rangeOrConditional: true }, { ...treeRead, exactAddress: false })
pure val qValues = gitReadValues
pure val heldObject: LocalObject = { held: true, rightType: true, certainFields: true, entries: 3, bytes: 900 }
pure val foundValues = Set(heldObject, { ...heldObject, held: false }, { ...heldObject, certainFields: false },
  { ...heldObject, entries: 20001 }, { ...heldObject, bytes: 5242881 })
```
