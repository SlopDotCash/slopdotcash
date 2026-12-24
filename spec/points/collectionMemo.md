# Incremental collection memo

PRD section 9, operator decision 19 November 2026: a trusted main collection
keeps a memo of what it read, so the next one reaches the same collection
with fewer GitHub reads (`scripts/collection-memo.ts`,
`scripts/attribution-memo.ts`, the commit attribution loop of
`scripts/value-ingestion.ts` and `collectionMemoFromEnv` of
`scripts/generate-leaderboard.ts`; main 2c23afd1e and 1dfaaf8d4, development
7f71c6ce9; the legacy `incremental_collection` model). This machine is one
collection's memo session, from opening the previous memo to writing the
next. The memo only saves reads: every reused answer is the answer a full
collection would compute from the same inputs, and failing to keep the memo
never fails the release. A session that ends before its snapshot keeps a
partial memo of what it answered (operator decision, 29 November 2026).

The memo (`slop-collection-memo-v3`, with `slop-collection-memo-v2` accepted
on read as recording no changeable read and `slop-collection-memo-v1` as rules
version 1 dated at `lastFullAt`) holds `producedAt`,
`cutoffAt`, `lastFullAt`, the attribution code digest, the semantic
`attributionRulesVersion`, immutable commit line statistics and fenced commit
attributions with per-answer `computedAt` timestamps. The shell parses it
strictly (exact keys, at most 512 MiB, 2,000,000 commit lines and 200,000
attributions, no commit or outcome twice, `lastFullAt` and every `computedAt`
at or before `producedAt`, a 64-hex digest, a positive integer rules version);
a missing or unparseable memo is not usable and the collection runs in full.
The shell keeps the commit line statistics, which the model abstracts away: a
complete memo holds every row answered or read in its pass, and no other.
Each attribution records its fence (pull request number, URL, head commit,
merge and update times, repository node, eligible commit list and, from
`slop-collection-memo-v3`, the project's registered repository record: its
id, project, integration branch, pinned node and aliases, which full evidence
reads; an entry first recorded in an earlier format has none and matches any,
and an entry with recorded reads must carry it) and every
pull, incoming cross-reference list and text reference its answer read, and
every other changeable read it made (at most 8,192: a GET path or a GraphQL
query with its variables) with the SHA-256 of that read's answer; the
model abstracts them into one `version` of the outcome's inputs, which the
shell compares exactly (equal fence, every recorded dependency re-read and
equal: pulls 100 per batch, incoming cross-references 20 per batch and
read on to the last page when there is a next one, references 25 per batch, and, for entries
whose other dependencies are equal, the recorded incoming timelines asked again
20 per batch and each other recorded changeable read asked again eight at a
time; a failed batch or read only makes its own entries not
reusable). Times are integer milliseconds.

## Story: Reach the same collection with fewer reads

> As the operator, I want a trusted main collection to reuse what an
> earlier one read only while every input it was derived from is unchanged,
> so that a release collects faster and never publishes a different answer.

### Only a trusted main collection may use a collection memo, and a memo produced after now fails the collection

In GitHub Actions a memo is used only by a collection of `refs/heads/main`
started by `push`, `workflow_dispatch` or `schedule`; any other run that names
a memo to read or write fails with `Only a trusted main collection may use a
collection memo`. Outside GitHub Actions the check does not apply. Before
it, a `SLOP_COLLECTION_FULL` other than `true` or `false` (unset is `false`)
fails the run with `SLOP_COLLECTION_FULL must be true or false`. A usable
memo whose `producedAt` is after now fails the collection with `Invalid
collection memo: memo was produced in the future`; it is never taken for a
full collection. A run that names no memo has no session.

```quint
pure val auditOneIn = 50
pure val changedCodeAuditOneIn = 10
pure val fullIntervalMs = 604800000
pure val maxMemoBytes = 536870912
pure val maxCommitLines = 2000000
pure val maxAttributions = 200000
type CollectionMode = FullCollection | IncrementalCollection
type ModeReason = NoPreviousMemo | FullRequested | RulesChanged | CodeChanged | MemoMatches
type MemoPhase = Unopened | Auditing | Answering | SnapshotWritten | MemoWritten | MemoNotWritten | MemoRefused | PartialMemoKept
type MemoRefusal = NotRefused | UntrustedRun | FutureMemo
type RunContext = { actions: bool, gitRef: str, eventName: str }
type PriorAnswer = { outcomeId: int, version: int, result: int, held: bool, expired: bool }
type MemoFile = { usable: bool, producedAt: int, lastFullAt: int, sameRules: bool, sameCode: bool, attributions: List[PriorAnswer] }
type Answer = { outcomeId: int, version: int, result: int, held: bool, reused: bool, audited: bool, recorded: bool }
type MemoRun = { phase: MemoPhase, refusal: MemoRefusal, mode: CollectionMode, reason: ModeReason, now: int,
  lastFullAt: int, auditRate: int, prior: List[PriorAnswer], answers: List[Answer], nextMemo: List[PriorAnswer],
  mismatch: bool, producedAt: int, writtenLastFullAt: int }
pure val initial: MemoRun = { phase: Unopened, refusal: NotRefused, mode: FullCollection, reason: NoPreviousMemo, now: 0,
  lastFullAt: 0, auditRate: auditOneIn, prior: List(), answers: List(), nextMemo: List(), mismatch: false, producedAt: 0,
  writtenLastFullAt: 0 }
pure def trustedMemoUse(context: RunContext): bool =
  not(context.actions) or
    (context.gitRef == "refs/heads/main" and
      (context.eventName == "push" or context.eventName == "workflow_dispatch" or context.eventName == "schedule"))
pure def memoWithinBounds(bytes: int, commitLines: int, attributions: int): bool =
  bytes >= 0 and bytes <= maxMemoBytes and commitLines >= 0 and commitLines <= maxCommitLines and
  attributions >= 0 and attributions <= maxAttributions
pure def memoWellFormed(memo: MemoFile): bool =
  not(memo.usable) or
    (memo.lastFullAt <= memo.producedAt and memo.attributions.length() <= maxAttributions and
      memo.attributions.every(p => p.outcomeId > 0 and p.result >= 0 and
        memo.attributions.select(o => o.outcomeId == p.outcomeId).length() == 1))
pure def lawUntrustedActionsRunNeverUsesMemo(context: RunContext): bool =
  (context.actions and (context.gitRef != "refs/heads/main" or context.eventName == "pull_request")) implies
    not(trustedMemoUse(context))
pure def lawOversizedMemoUnusable(bytes: int): bool = bytes > maxMemoBytes implies not(memoWithinBounds(bytes, 0, 0))
```

### A collection runs in full without a usable memo, when forced or when the attribution rules changed

The mode is decided once, when the memo is opened, from the first reason
that applies, in this order: no usable memo (`no previous memo`), the
`full_collection` input (`SLOP_COLLECTION_FULL=true`, `full collection
requested`), or a different semantic `attributionRulesVersion` (`attribution
rules changed`). Otherwise the collection is incremental: when the code digest
changed since the previous memo without a rules version bump (`code changed
since the previous memo; auditing 1 in 10`), the audit sample grows from 1 in
50 to 1 in 10; when the code digest matches (`previous memo matches`), the
audit sample stays 1 in 50. Answers past their per-outcome refresh age (between
half and all of 604,800,000 ms since `computedAt`) are left out and recomputed
live instead of triggering a weekly full run. The shell logs
`collection mode: <mode> (<reason>)`. A full collection reuses no attribution.
Commit statistics of a usable memo are reused in either mode.

```quint
pure def modeReason(memo: MemoFile, forced: bool): ModeReason =
  if (not(memo.usable)) NoPreviousMemo
  else if (forced) FullRequested
  else if (not(memo.sameRules)) RulesChanged
  else if (not(memo.sameCode)) CodeChanged
  else MemoMatches
pure def modeFor(reason: ModeReason): CollectionMode =
  if (reason == MemoMatches or reason == CodeChanged) IncrementalCollection else FullCollection
pure def auditRateFor(reason: ModeReason): int =
  if (reason == CodeChanged) changedCodeAuditOneIn else auditOneIn
pure def canOpenMemo(r: MemoRun, memo: MemoFile, context: RunContext, forced: bool, now: int): bool =
  r.phase == Unopened and now >= 0 and memoWellFormed(memo)
pure def openMemo(r: MemoRun, memo: MemoFile, context: RunContext, forced: bool, now: int): MemoRun =
  val reason = modeReason(memo, forced)
  val mode = modeFor(reason)
  if (not(trustedMemoUse(context))) { ...r, phase: MemoRefused, refusal: UntrustedRun }
  else if (memo.usable and memo.producedAt > now) { ...r, phase: MemoRefused, refusal: FutureMemo }
  else { ...r, phase: Auditing, mode: mode, reason: reason, now: now,
    lastFullAt: if (memo.usable) memo.lastFullAt else now,
    auditRate: auditRateFor(reason),
    prior: if (mode == IncrementalCollection) memo.attributions else List() }
pure def lawForcedRunIsFull(memo: MemoFile): bool = modeFor(modeReason(memo, true)) == FullCollection
pure def lawChangedRulesIsFull(memo: MemoFile, forced: bool): bool =
  not(memo.sameRules) implies modeFor(modeReason(memo, forced)) == FullCollection
pure def lawChangedCodeStaysIncremental(memo: MemoFile): bool =
  (memo.usable and memo.sameRules and not(memo.sameCode)) implies
    (modeFor(modeReason(memo, false)) == IncrementalCollection and auditRateFor(modeReason(memo, false)) == changedCodeAuditOneIn)
pure def lawIncrementalNeedsMatchingMemo(memo: MemoFile, forced: bool): bool =
  modeFor(modeReason(memo, forced)) == IncrementalCollection implies
    (memo.usable and not(forced) and memo.sameRules)
pure def alwaysRefusedOnlyWithReason(r: MemoRun): bool = (r.phase == MemoRefused) iff (r.refusal != NotRefused)
pure def alwaysFullNeverReuses(r: MemoRun): bool =
  r.mode == FullCollection implies (r.prior == List() and r.answers.every(a => not(a.reused)))
pure def stepRefusalIsFinal(before: MemoRun, after: MemoRun): bool = before.phase == MemoRefused implies after == before
pure def sometimesRulesChangedFull(r: MemoRun): bool = r.phase == Auditing and r.reason == RulesChanged and r.mode == FullCollection
pure def sometimesChangedCodeIncremental(r: MemoRun): bool =
  r.phase == Auditing and r.reason == CodeChanged and r.mode == IncrementalCollection and r.auditRate == changedCodeAuditOneIn
pure def sometimesFutureMemoFails(r: MemoRun): bool = r.refusal == FutureMemo
pure def sometimesUntrustedRunFails(r: MemoRun): bool = r.refusal == UntrustedRun
```

### Commit statistics are reused only for the same repository node, commit node and object id

A commit's additions and deletions are immutable: the memo answers them only
for a row with the same repository node, commit node and object id; another
object id under the same node is not this commit and is read live.

```quint
type CommitLine = { repositoryNodeId: str, commitNodeId: str, oid: str, additions: int, deletions: int }
pure def commitLineFor(row: CommitLine, repositoryNodeId: str, commitNodeId: str, oid: str): bool =
  row.repositoryNodeId == repositoryNodeId and row.commitNodeId == commitNodeId and row.oid == oid
pure def lawOtherObjectReadLive(row: CommitLine, repositoryNodeId: str, commitNodeId: str, oid: str): bool =
  row.oid != oid implies not(commitLineFor(row, repositoryNodeId, commitNodeId, oid))
pure val rowValues = Set({ repositoryNodeId: "R", commitNodeId: "C", oid: "a", additions: 3, deletions: 1 },
  { repositoryNodeId: "R", commitNodeId: "C", oid: "b", additions: 3, deletions: 1 })
pure val repositoryNodeIdValues = Set("R", "S")
pure val commitNodeIdValues = Set("C", "D")
pure val oidValues = Set("a", "b")
```

### A collection reuses an earlier answer only while every input it was derived from is unchanged

An earlier answer is a candidate only in incremental mode, only when it is
younger than its refresh age (`not(expired)`), its recorded fence equals the
live census fence and every recorded input re-read is unchanged (the same
`version`). A deterministic sample of the candidates, those whose `sample`
(the first 32 bits, big-endian, of sha256 of `<cutoffAt>` NUL `<outcome id>`)
is a multiple of the session's `auditRate` (50 when code matches, 10 when
code changed without a rules change), is recomputed live while the session
audits, and no answer is reused until the audit ends; one difference in the
answer, a hold compared like any other answer, discards every reuse of the
run. A sampled candidate is never reused. This machine does not know each
earlier answer's sample, so it lets the audit end at any time; auditing
every sampled candidate before the audit ends is an obligation of the shell
(`attributions` in `apps/slopbot/src/value/collect/inputs.vibe`), not a
property this machine proves. A sampled
candidate whose recomputation the collection defers
(`SLOP_DEFER_RETAINED_ATTRIBUTION`) is answered by that deferred hold, is
compared with nothing and is not recorded, so the daily shortcut never reads
as a difference. The shell compares a sampled candidate only while the run is
still auditing and has seen no difference; any other sampled candidate is
computed live with the rest. A
reused hold is a hold again with the same limitations. A reused answer's
authors are read live again, and an author no longer eligible for commit credit
makes the answer live. Every other outcome is computed live.

```quint
pure def audited(sample: int): bool = sample % auditOneIn == 0
pure def auditedAt(sample: int, rate: int): bool = rate > 0 and sample % rate == 0
pure def answered(r: MemoRun, outcomeId: int): bool = r.answers.some(a => a.outcomeId == outcomeId)
pure def candidate(r: MemoRun, outcomeId: int, version: int): bool =
  r.mode == IncrementalCollection and r.prior.some(p => p.outcomeId == outcomeId and p.version == version and not(p.expired))
pure def priorResult(r: MemoRun, outcomeId: int): int =
  r.prior.foldl(-1, (acc, p) => if (p.outcomeId == outcomeId) p.result else acc)
pure def priorHeld(r: MemoRun, outcomeId: int): bool =
  r.prior.foldl(false, (acc, p) => if (p.outcomeId == outcomeId) p.held else acc)
pure def priorOf(a: Answer): PriorAnswer =
  { outcomeId: a.outcomeId, version: a.version, result: a.result, held: a.held, expired: false }
pure def recordedOf(answers: List[Answer]): List[PriorAnswer] = answers.select(a => a.recorded).listMap(a => priorOf(a))
pure def withAnswer(a: Answer, r: MemoRun): MemoRun =
  { ...r, answers: r.answers.append(a), nextMemo: if (a.recorded) r.nextMemo.append(priorOf(a)) else r.nextMemo }
pure def canAudit(r: MemoRun, outcomeId: int, version: int, sample: int, result: int, held: bool, fenced: bool): bool =
  r.phase == Auditing and not(r.mismatch) and auditedAt(sample, r.auditRate) and candidate(r, outcomeId, version) and
  not(answered(r, outcomeId)) and result >= 0
pure def audit(r: MemoRun, outcomeId: int, version: int, sample: int, result: int, held: bool, fenced: bool): MemoRun =
  val differs = held != priorHeld(r, outcomeId) or result != priorResult(r, outcomeId)
  val updated = withAnswer({ outcomeId: outcomeId, version: version, result: result, held: held, reused: false,
    audited: true, recorded: fenced }, r)
  { ...updated, mismatch: r.mismatch or differs }
pure def canFinishAudit(r: MemoRun): bool = r.phase == Auditing
pure def finishAudit(r: MemoRun): MemoRun = { ...r, phase: Answering }
pure def canReuse(r: MemoRun, outcomeId: int, version: int, sample: int): bool =
  r.phase == Answering and not(r.mismatch) and not(auditedAt(sample, r.auditRate)) and candidate(r, outcomeId, version) and
  not(answered(r, outcomeId))
pure def reuse(r: MemoRun, outcomeId: int, version: int, sample: int): MemoRun =
  withAnswer({ outcomeId: outcomeId, version: version, result: priorResult(r, outcomeId), held: priorHeld(r, outcomeId),
    reused: true, audited: false, recorded: true }, r)
pure def alwaysPriorDistinct(r: MemoRun): bool =
  r.prior.every(p => p.outcomeId > 0 and p.result >= 0 and r.prior.select(o => o.outcomeId == p.outcomeId).length() == 1)
pure def alwaysAnswersDistinct(r: MemoRun): bool =
  r.answers.every(a => a.outcomeId > 0 and r.answers.select(o => o.outcomeId == a.outcomeId).length() == 1)
pure def alwaysReuseWithinFence(r: MemoRun): bool =
  r.answers.every(a => a.reused implies r.prior.some(p => p.outcomeId == a.outcomeId and p.version == a.version and
    p.result == a.result and p.held == a.held and not(p.expired)))
pure def alwaysAuditsPrecedeReuse(r: MemoRun): bool =
  (r.phase == Auditing or r.mismatch) implies r.answers.every(a => not(a.reused))
pure def alwaysAuditedIsRecomputed(r: MemoRun): bool = r.answers.every(a => not(a.audited and a.reused))
pure def lawSampledEveryFiftieth(sample: int): bool = (sample >= 0 and sample < auditOneIn) implies (audited(sample) iff sample == 0)
pure def sometimesAuditMismatchDiscardsReuse(r: MemoRun): bool = r.phase == Answering and r.mismatch and r.answers.length() > 1
pure def sometimesReusedAfterCleanAudit(r: MemoRun): bool =
  r.answers.some(a => a.audited) and r.answers.some(a => a.reused)
pure def sometimesHoldReused(r: MemoRun): bool = r.answers.some(a => a.held and a.reused)
pure def sometimesExpiredNotReused(r: MemoRun): bool =
  r.mode == IncrementalCollection and r.prior.some(p => p.expired) and
  r.answers.some(a => not(a.reused) and r.prior.some(p => p.outcomeId == a.outcomeId and p.expired))
```

### The next memo records exactly the live version of every fenced answer and is written only after the snapshot

The next memo holds, for each outcome answered in this pass, the version it
was answered for: a reused answer as it was recorded, and a live
computation, a hold included, only when every read it made was fenced (pull
objects by node, update time, state and URL; their reviews, comments, files
and commits; exact-commit reads; file reads at a 40-hex ref; public reference
queries; the incoming timeline; and any other JSON read inside the
repository, recorded with the SHA-256 of its canonical answer). Operator
decision, 1 December 2026: the recorded reads let an answer that needed full
evidence be saved, since full evidence reads the incoming timeline again and
asks which pull requests hold a commit. In a recorded answer a pull request
object stands for its node, update time, state and URL, a GraphQL answer
leaves out its rate limit, and a read GitHub answers with not found, with 422
or with a moved or missing repository (301 or 404) is recorded as that
outcome. A file read at a 40-hex ref that answers not found is, like one that
answers, not recorded: the tree of a commit does not change. A read addressed
by a full commit id is never asked again, so what GitHub attaches to a commit
afterwards, the account linked to its author above all, is not re-checked: a
saved answer can be stale on that point until its refresh age (between 3.5
and 7 days) passes or the audit sample recomputes it. The incoming timeline
is the answered pull request's own, read to its last page; a timeline read for
another pull request is a recorded read like any other. A text reference to a number that does not exist in a public
repository, confirmed as the evidence code confirms it, is recorded as a read
of that same question and asked again with it. Evidence collected for an earlier answer of the same collection
carries the reads it was collected with into every later answer that uses it.
The closed originals of one answer are collected three at a time, each with its
own record, and the records join the answer's in the order the references are
listed, so the record is the one a single reader would keep. Past 256 closed
originals, the collection stops at the end of a batch of 32 whose originals
already hold the answer: a limitation of one original, or of its copied edits,
stands whatever the later originals show, so reading them could not release the
hold, and the hold names the limitations found until then.
A hold whose reads were all fenced follows from those reads alone, so it is
recorded with its limitations like any other answer. The deferred retained
attribution follows from the run's settings rather than its reads, and the
shell treats it as unfenced. So is a read outside the repository, a read that
fails any other way, a read of bytes or a status at a path that can change, a
read that answers differently twice within one computation, a text reference to a private, renamed or
unreadable repository, more than 8,192 recorded reads, evidence collected outside a recorded answer, and an
answer whose entry the memo reader would refuse (a path over 2,048
characters, a query over 8,192, a registered record over 4,096), so a
collection never writes a memo the next one cannot read. An
unfenced computation is never recorded, and the shell counts why
(`attributions not recorded for reuse`).
After a full run `lastFullAt` is the memo's `producedAt`; after an
incremental run it is the previous one. The complete memo is written to
`SLOP_COLLECTION_MEMO_OUT` only after the snapshot itself was written, and a
failure to write it is logged (`collection memo not written`) and never fails
the release: the next collection then runs in full.

```quint
pure def canComputeLive(r: MemoRun, outcomeId: int, version: int, result: int, held: bool, fenced: bool): bool =
  r.phase == Answering and outcomeId > 0 and not(answered(r, outcomeId)) and result >= 0
pure def computeLive(r: MemoRun, outcomeId: int, version: int, result: int, held: bool, fenced: bool): MemoRun =
  withAnswer({ outcomeId: outcomeId, version: version, result: result, held: held, reused: false, audited: false,
    recorded: fenced }, r)
pure def canWriteSnapshot(r: MemoRun): bool = r.phase == Answering
pure def writeSnapshot(r: MemoRun): MemoRun = { ...r, phase: SnapshotWritten }
pure def canWriteMemo(r: MemoRun, producedAt: int): bool = r.phase == SnapshotWritten and producedAt >= r.now
pure def writeMemo(r: MemoRun, producedAt: int): MemoRun =
  { ...r, phase: MemoWritten, producedAt: producedAt,
    writtenLastFullAt: if (r.mode == FullCollection) producedAt else r.lastFullAt }
pure def canFailMemoWrite(r: MemoRun): bool = r.phase == SnapshotWritten
pure def failMemoWrite(r: MemoRun): MemoRun = { ...r, phase: MemoNotWritten }
pure def alwaysNextMemoIsRecorded(r: MemoRun): bool = r.nextMemo == recordedOf(r.answers)
pure def alwaysReusedStaysRecorded(r: MemoRun): bool = r.answers.every(a => a.reused implies a.recorded)
pure def alwaysFullRunRestartsWeek(r: MemoRun): bool =
  r.phase == MemoWritten implies
    (r.writtenLastFullAt == (if (r.mode == FullCollection) r.producedAt else r.lastFullAt) and r.writtenLastFullAt <= r.producedAt)
pure def alwaysLastFullNotAfterOpen(r: MemoRun): bool = r.lastFullAt <= r.now
pure def alwaysNothingAnsweredUnopened(r: MemoRun): bool =
  (r.phase == Unopened or r.phase == MemoRefused) implies (r.answers == List() and r.nextMemo == List())
pure def stepMemoOnlyAfterSnapshot(before: MemoRun, after: MemoRun): bool =
  (after.phase == MemoWritten and before.phase != MemoWritten) implies before.phase == SnapshotWritten
pure def sometimesReusedAndWritten(r: MemoRun): bool =
  r.phase == MemoWritten and r.mode == IncrementalCollection and r.answers.some(a => a.reused)
pure def sometimesHoldRecorded(r: MemoRun): bool = r.answers.some(a => a.held and a.recorded) and r.phase == MemoWritten
pure def sometimesUnfencedNotRecorded(r: MemoRun): bool = r.answers.some(a => not(a.recorded)) and r.phase == MemoWritten
pure def sometimesMemoNotWritten(r: MemoRun): bool = r.phase == MemoNotWritten
```

### A collection that stops before its snapshot keeps the answers it recorded and the earlier answers it did not reach

Operator decision, 29 November 2026. A session that ends after its memo was
opened and before its snapshot was written (the checkpoint deadline, a failed
read, a deferred value feed or a recollection within the same run) keeps a
partial memo once it has recorded at least one answer. The partial memo holds
every answer recorded in this pass and, unless an audit found a difference,
every earlier answer inside its refresh age that this pass did not reach, as
it was recorded with its `computedAt`; after an audit difference, and in a
full collection, it carries no earlier answer. It also holds every commit
statistic the session knows, keeps the session's `lastFullAt`, and is written
to `SLOP_COLLECTION_MEMO_OUT` in the memo's own format. The next session reads it
as it reads a complete memo: the mode, the fence, the re-read inputs, the
refresh age and the audit sample apply unchanged, so a carried or partial
answer is reused only where a complete memo's would be. A complete memo is
still written only after the snapshot. Failing to keep a partial memo is
logged (`partial collection memo not written`) and changes nothing else.

When a collection recollects within the same run, the second attempt opens a
new session on the first attempt's partial memo, when it kept one, instead of
the memo the run restored; a forced full collection stays full. The release
workflow saves the memo file of a failed collection step as it saves a
successful one's, and a retry of the collection step in the same job reads
the partial memo the first attempt kept.

```quint
pure def carriedPrior(r: MemoRun): List[PriorAnswer] =
  if (r.mismatch) List() else r.prior.select(p => not(p.expired) and not(answered(r, p.outcomeId)))
pure def partialMemo(r: MemoRun): List[PriorAnswer] = r.nextMemo.concat(carriedPrior(r))
pure def canKeepPartialMemo(r: MemoRun): bool = (r.phase == Auditing or r.phase == Answering) and r.nextMemo.length() > 0
pure def keepPartialMemo(r: MemoRun): MemoRun = { ...r, phase: PartialMemoKept }
pure def sometimesPartialMemoCarriesEarlierAnswer(r: MemoRun): bool =
  r.phase == PartialMemoKept and carriedPrior(r).length() > 0 and partialMemo(r).length() > carriedPrior(r).length()
pure def sometimesPartialMemoAfterMismatchCarriesNothing(r: MemoRun): bool =
  r.phase == PartialMemoKept and r.mismatch and r.prior.length() > r.answers.length() and carriedPrior(r) == List()
pure def sometimesPartialMemoOfFullCollection(r: MemoRun): bool =
  r.phase == PartialMemoKept and r.mode == FullCollection and partialMemo(r).length() > 0
```

### Simulation samples include a matching, a changed-rules, a changed-code, an expired and a future memo, and a held earlier answer

```quint
pure val matchingMemo: MemoFile = { usable: true, producedAt: 1000, lastFullAt: 500, sameRules: true, sameCode: true,
  attributions: List({ outcomeId: 1, version: 0, result: 1, held: false, expired: false },
    { outcomeId: 2, version: 1, result: 11, held: true, expired: false }) }
pure val expiredMemo: MemoFile = { ...matchingMemo,
  attributions: List({ outcomeId: 1, version: 0, result: 1, held: false, expired: true },
    { outcomeId: 2, version: 1, result: 11, held: true, expired: false }) }
pure val trustedRun: RunContext = { actions: true, gitRef: "refs/heads/main", eventName: "push" }
pure val memoValues = Set(matchingMemo, { ...matchingMemo, sameCode: false }, { ...matchingMemo, sameRules: false },
  expiredMemo, { ...matchingMemo, usable: false, attributions: List() }, { ...matchingMemo, producedAt: 2000 })
pure val contextValues = Set(trustedRun, { ...trustedRun, eventName: "pull_request" },
  { ...trustedRun, gitRef: "refs/heads/development", eventName: "schedule" },
  { actions: false, gitRef: "refs/heads/feature", eventName: "pull_request" })
pure val nowValues = Set(1000, 1500, 604801000)
pure val outcomeIdValues = Set(1, 2)
pure val versionValues = Set(0, 1)
pure val sampleValues = Set(0, 10, 50, 7)
pure val resultValues = Set(1, 11, 99)
pure val producedAtValues = Set(1500, 604801000)
pure val bytesValues = Set(0, 536870912, 536870913)
pure val eval_witness_sometimesReusedAndWritten = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit",
  ("reuse", 1, 0, 7), "writeSnapshot", ("writeMemo", 1500))
pure val eval_witness_sometimesReusedAfterCleanAudit = (("openMemo", matchingMemo, trustedRun, false, 1000),
  ("audit", 2, 1, 0, 11, true, true), "finishAudit", ("reuse", 1, 0, 7))
pure val eval_witness_sometimesAuditMismatchDiscardsReuse = (("openMemo", matchingMemo, trustedRun, false, 1000),
  ("audit", 2, 1, 50, 99, false, true), "finishAudit", ("computeLive", 1, 0, 1, false, true))
pure val eval_witness_sometimesFutureMemoFails = ("openMemo", { ...matchingMemo, producedAt: 2000 }, trustedRun, false, 1500)
pure val eval_witness_sometimesRulesChangedFull = ("openMemo", { ...matchingMemo, sameRules: false }, trustedRun, false, 1000)
pure val eval_witness_sometimesChangedCodeIncremental = ("openMemo", { ...matchingMemo, sameCode: false }, trustedRun, false, 1000)
pure val eval_witness_sometimesExpiredNotReused = (("openMemo", expiredMemo, trustedRun, false, 1000), "finishAudit",
  ("computeLive", 1, 0, 1, false, true))
pure val eval_witness_sometimesUntrustedRunFails = ("openMemo", matchingMemo, { ...trustedRun, eventName: "pull_request" }, false, 1000)
pure val eval_witness_sometimesHoldRecorded = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit",
  ("computeLive", 1, 0, 1, true, true), "writeSnapshot", ("writeMemo", 1500))
pure val eval_witness_sometimesUnfencedNotRecorded = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit",
  ("computeLive", 1, 0, 1, true, false), "writeSnapshot", ("writeMemo", 1500))
pure val eval_witness_sometimesHoldReused = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit", ("reuse", 2, 1, 7))
pure val eval_witness_sometimesMemoNotWritten = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit",
  "writeSnapshot", "failMemoWrite")
pure val eval_witness_sometimesPartialMemoCarriesEarlierAnswer = (("openMemo", matchingMemo, trustedRun, false, 1000), "finishAudit",
  ("reuse", 1, 0, 7), "keepPartialMemo")
pure val eval_witness_sometimesPartialMemoAfterMismatchCarriesNothing = (("openMemo", matchingMemo, trustedRun, false, 1000),
  ("audit", 2, 1, 50, 99, false, true), "keepPartialMemo")
pure val eval_witness_sometimesPartialMemoOfFullCollection = (("openMemo", { ...matchingMemo, sameRules: false }, trustedRun, false, 1000),
  "finishAudit", ("computeLive", 1, 0, 1, false, true), "keepPartialMemo")
```
