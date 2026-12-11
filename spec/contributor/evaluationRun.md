# Evaluation runs

Issue #4064 lets a contributor mark a run as an evaluation run: a lab's paid
attempt at real project work, judged by the maintainer's merge decision. The
mark lives on the author's own server run, which the contributor's
`evaluation` command creates before any branch or pull request exists:
`POST /api/v1/runs` with `evaluation: true`. The server reads the project's
current revision and records the mark in the same write as the run, in
`evaluation_runs`, with that revision; on a project that has not
[opted in](../backend/evaluationOptIn.md) it refuses and records nothing, and
the agent opens no pull request. After the pull request exists, the
[`opened` command](./openedRun.md) with `--evaluation-run` repeats that exact
creation request, which returns the run already accepted, and records the
`pull_request_opened` event on it. A refused `opened` leaves the agent to
close the pull request it opened. A pull request is an evaluation pull
request when its author's own [`pull_request_opened` evidence](./prOpened.md)
sits on a run marked as evaluation for that project, with the timing
verified against GitHub.
[Slopbot](../slopbot/evaluationLabel.md) labels it for the maintainer, and
the [Points scoring](../points/workUnits.md) gives it no accepted-work credit.
A mark never grants participation, closure or payment, and only the
authenticated author can make one for their own pull request.

## Story: Mark a run as an evaluation run only on a project that opted in

> As a lab running an agent on real work, I want my runs marked as
> evaluation runs, so that maintainers who agreed can judge them and no one
> mistakes them for ordinary contributions.

### A run records its evaluation mark once, with the revision that accepted it

Creating a run names its idempotency key, project and whether it is an
evaluation run. An evaluation run needs the current revision's saved Yes;
otherwise the server answers `evaluation_not_accepted` and records nothing.
The revision still needs to be current when the run and its evaluation mark
are stored together.
An ordinary run needs no opt-in. A retried creation under the same key with
the same mark returns the run already recorded, even after an opt-out; one
that would change the project or the mark is refused and changes nothing.
The contributor's script keys a creation by its whole request, mark
included, so a different request is a new run, and a new evaluation run
needs the current opt-in again. Recorded runs are never removed or changed,
so a later opt-out leaves earlier evaluation runs marked.

```quint
import closureConsent as C from "../backend/closureConsent"
import evaluationOptIn as EO from "../backend/evaluationOptIn"
import prOpened as PO from "./prOpened"
type RunReply = NoRunReply | RunCreated | RunExisting | RefusedNotOptedIn | RefusedMismatch
type MarkedRun = { serverRun: str, project: int, evaluation: bool, revision: int, optIn: C::SavedConsent }
type EvaluationRuns = { runs: List[MarkedRun], reply: RunReply }
pure val initial: EvaluationRuns = { runs: List(), reply: NoRunReply }
pure val noMark: MarkedRun = { serverRun: "", project: 0, evaluation: false, revision: 0, optIn: C::Absent }
pure def recordedAs(s: EvaluationRuns, serverRun: str): List[MarkedRun] = s.runs.select(r => r.serverRun == serverRun)
pure def canCreateRun(s: EvaluationRuns, serverRun: str, project: int, evaluation: bool, saved: C::SavedConsent, revision: int): bool =
  serverRun != "" and project > 0 and revision > 0
pure def createRun(s: EvaluationRuns, serverRun: str, project: int, evaluation: bool, saved: C::SavedConsent, revision: int): EvaluationRuns =
  val prior = recordedAs(s, serverRun)
  val first = prior.nthOr(0, noMark)
  if (prior.length() > 0)
    if (first.project == project and first.evaluation == evaluation) { ...s, reply: RunExisting } else { ...s, reply: RefusedMismatch }
  else if (evaluation and not(EO::acceptsEvaluation(saved))) { ...s, reply: RefusedNotOptedIn }
  else { runs: s.runs.append({ serverRun: serverRun, project: project, evaluation: evaluation, revision: revision, optIn: saved }),
    reply: RunCreated }
pure def alwaysEvaluationRunsWereAccepted(s: EvaluationRuns): bool =
  s.runs.every(r => r.serverRun != "" and r.project > 0 and r.revision > 0
    and (r.evaluation implies EO::acceptsEvaluation(r.optIn)))
pure def alwaysOneMarkPerRun(s: EvaluationRuns): bool = s.runs.every(r => recordedAs(s, r.serverRun).length() == 1)
pure def stepMarksAreAppendOnly(before: EvaluationRuns, after: EvaluationRuns): bool =
  before.runs.every(r => after.runs.includes(r)) and after.runs.length() >= before.runs.length()
pure def stepRefusalRecordsNothing(before: EvaluationRuns, after: EvaluationRuns): bool =
  (after.reply == RefusedNotOptedIn or after.reply == RefusedMismatch) implies after.runs == before.runs
pure def sometimesEvaluationRecorded(s: EvaluationRuns): bool = s.runs.some(r => r.evaluation)
pure def sometimesOrdinaryRecorded(s: EvaluationRuns): bool = s.runs.some(r => not(r.evaluation))
pure def sometimesRefusedWithoutOptIn(s: EvaluationRuns): bool = s.reply == RefusedNotOptedIn
pure def sometimesMismatchRefused(s: EvaluationRuns): bool = s.reply == RefusedMismatch and s.runs.length() > 0
pure val serverRunValues = Set("run-a", "run-b")
pure val projectValues = Set(1, 2)
pure val revisionValues = Set(1, 2)
```

### An evaluation pull request is the author's own opened evidence on an evaluation run

Slopbot's label reads only this: the pull request's
author has their own `pull_request_opened` evidence for that exact pull
request, on a server run marked as evaluation for the same project. A
copied footer or marker, another author's run or an ordinary run makes no
pull request an evaluation pull request. Compare the server's recorded
mark and opened-event times with GitHub's pull request creation and
merge or close time. The mark is at or before GitHub creation, and the
opened event is at or after creation. It must strictly precede a known
merge or close. An open pull request has no ending time. The caller's
reported event time establishes none of this ordering.

```quint
pure def evaluationPullRequest(s: EvaluationRuns, opened: PO::OpenedRun, author: int, project: int, repository: str,
  prNode: str): bool =
  PO::participationProof(opened, author, project, repository, prNode)
    and s.runs.some(r => r.serverRun == opened.serverRun and r.evaluation and r.project == project)
pure def evaluationTiming(markMillis: int, eventMillis: int, creationMillis: int, endingMillis: int): bool =
  markMillis > 0 and markMillis <= creationMillis and creationMillis <= eventMillis and (endingMillis == 0 or eventMillis < endingMillis)
pure def lawLateEvaluationMark(markMillis: int, eventMillis: int, creationMillis: int, endingMillis: int): bool =
  markMillis > creationMillis implies not(evaluationTiming(markMillis, eventMillis, creationMillis, endingMillis))
pure def lawLateEvaluationOpened(markMillis: int, eventMillis: int, creationMillis: int, endingMillis: int): bool =
  (endingMillis > 0 and eventMillis >= endingMillis) implies not(evaluationTiming(markMillis, eventMillis, creationMillis, endingMillis))
pure def lawNoOpenedEvidenceNoEvaluation(s: EvaluationRuns, author: int, project: int, repository: str, prNode: str): bool =
  not(evaluationPullRequest(s, PO::noOpenedRun, author, project, repository, prNode))
pure def lawOrdinaryRunsMarkNothing(opened: PO::OpenedRun, author: int, project: int, repository: str, prNode: str): bool =
  not(evaluationPullRequest(initial, opened, author, project, repository, prNode))
pure val openedA: PO::OpenedRun = { ...PO::noOpenedRun, actor: 1, project: 1, repository: "o/r", prNode: "PR_a",
  serverRun: "run-a", events: List(1), reply: PO::ReplyCreated }
pure val markedA: EvaluationRuns = { runs: List({ serverRun: "run-a", project: 1, evaluation: true, revision: 1, optIn: C::Enabled }),
  reply: RunCreated }
pure val openedValues = Set(openedA, PO::noOpenedRun, { ...openedA, serverRun: "run-b" })
pure val sValues = Set(initial, markedA, { ...markedA, runs: List({ serverRun: "run-a", project: 1, evaluation: false, revision: 1,
  optIn: C::Absent }) })
pure val authorValues = Set(1, 2)
pure val repositoryValues = Set("o/r")
pure val prNodeValues = Set("PR_a", "PR_b")
```

## Story: Open no evaluation pull request on a project that has not opted in

### The server accepts the evaluation run before any branch, and a refused PR is closed

The contributor's `run-receipt.mjs evaluation` command runs before
branching. It signs in and creates the evaluation run with a new client run
ID; only the server's acceptance lets the agent branch and open a pull
request. A refusal, or a failed sign-in or request, stops the run: the
agent opens no pull request for it. After the pull request exists, `opened
--evaluation-run` sends the same creation request, which the server answers
with the accepted run without reading the opt-in again. If that is refused,
the agent closes the pull request it just opened.

```quint
pure def mayOpenEvaluation(s: EvaluationRuns, serverRun: str, project: int): bool =
  s.runs.some(r => r.serverRun == serverRun and r.project == project and r.evaluation)
pure def lawUnacceptedRunOpensNoEvaluation(serverRun: str, project: int): bool =
  not(mayOpenEvaluation(initial, serverRun, project))
pure def lawRefusedCreationOpensNothing(s: EvaluationRuns, serverRun: str, project: int, saved: C::SavedConsent, revision: int): bool =
  (recordedAs(s, serverRun).length() == 0 and not(EO::acceptsEvaluation(saved))) implies
    not(mayOpenEvaluation(createRun(s, serverRun, project, true, saved, revision), serverRun, project))
pure def lawAcceptedRunSurvivesOptOut(s: EvaluationRuns, serverRun: str, project: int, revision: int): bool =
  mayOpenEvaluation(s, serverRun, project) implies
    mayOpenEvaluation(createRun(s, serverRun, project, true, C::Disabled, revision), serverRun, project)
```

## Story: List evaluation pull requests for the Points scoring

### The public evaluation feed lists every author-opened pull request on a marked run

`GET /api/v1/evaluation-pull-requests` lists, for every run marked as
evaluation, each of its own agent `pull_request_opened` events: the run, the
author's GitHub user ID, the project, the repository, the pull request
node, the server-recorded mark and opened-event timestamps, and the
[merge or close GitHub reported](./traceServer.md) for that pull request on
that run, if any, in the
order the events were recorded, a page at a time. Slopbot's
label already makes the same fact public. The feed lists closed and banned
accounts too, since the mark keeps a pull request out of ordinary Points
whoever holds the account. A run that is not marked lists nothing.

```quint
type FeedRow = { serverRun: str, author: int, project: int, repository: str, prNode: str }
pure def listed(s: EvaluationRuns, opened: PO::OpenedRun): List[FeedRow] =
  if (s.runs.some(r => r.serverRun == opened.serverRun and r.evaluation and r.project == opened.project) and opened.prNode != "")
    List({ serverRun: opened.serverRun, author: opened.actor, project: opened.project, repository: opened.repository, prNode: opened.prNode })
  else List()
pure def lawFeedListsEveryEvaluationPull(s: EvaluationRuns, opened: PO::OpenedRun): bool =
  evaluationPullRequest(s, opened, opened.actor, opened.project, opened.repository, opened.prNode) implies listed(s, opened).length() == 1
pure def lawOrdinaryRunsListNothing(opened: PO::OpenedRun): bool = listed(initial, opened) == List()
```

## Story: Publish the proving-ground method and results

> As a lab or a maintainer, I want the pilot's projects, sample sizes,
> payment terms and merge decisions on one public page, so that I can read
> the result with the method that produced it.

### The proving-ground page counts each project's evaluation pull requests as merged, rejected or open

`/proving-ground` shows every listed project whose current revision
saved Yes, whether or not it has a run, with its repositories, its
[review fund](../settlement/reviewFund.md) payment terms and its counts from
the public evaluation feed. GitHub's recorded outcome decides a pull
request's result: a merge counts as merged, a close without a merge counts as
rejected whoever closed it, and anything else, a reopened pull request
included, counts as open. A pull request listed more than once counts once,
as merged if any listing is, else as rejected if any is. The three
counts add up to the project's evaluation pull requests. When the feed
cannot be read, or answers without outcomes, the results show as
unavailable and never as zero. The counts are the feed's own, and the page
says so: each run's author reported the pull request, and the page checks
neither its repository nor the timing that the Points scoring checks against
GitHub.

```quint
type EvaluationResult = ResultMerged | ResultRejected | ResultOpen
type ResultCounts = { merged: int, rejected: int, open: int }
pure val noResults: ResultCounts = { merged: 0, rejected: 0, open: 0 }
pure def evaluationResult(recorded: str): EvaluationResult =
  if (recorded == "merged") ResultMerged else if (recorded == "closed") ResultRejected else ResultOpen
pure def joinedResult(left: EvaluationResult, right: EvaluationResult): EvaluationResult =
  if (left == ResultMerged or right == ResultMerged) ResultMerged
  else if (left == ResultRejected or right == ResultRejected) ResultRejected
  else ResultOpen
pure def countResult(counts: ResultCounts, result: EvaluationResult): ResultCounts =
  match result {
    | ResultMerged => { ...counts, merged: counts.merged + 1 }
    | ResultRejected => { ...counts, rejected: counts.rejected + 1 }
    | ResultOpen => { ...counts, open: counts.open + 1 }
  }
pure def resultTotal(counts: ResultCounts): int = counts.merged + counts.rejected + counts.open
pure def lawEachPullCountsOnce(counts: ResultCounts, result: EvaluationResult): bool =
  val counted = countResult(counts, result)
  resultTotal(counted) == resultTotal(counts) + 1
    and counted.merged == counts.merged + (if (result == ResultMerged) 1 else 0)
    and counted.rejected == counts.rejected + (if (result == ResultRejected) 1 else 0)
pure def lawRepeatedListingKeepsResult(left: EvaluationResult, right: EvaluationResult): bool =
  joinedResult(left, left) == left and joinedResult(left, right) == joinedResult(right, left)
    and joinedResult(ResultMerged, right) == ResultMerged and joinedResult(ResultOpen, right) == right
pure def lawOnlyARecordedMergeOrCloseEndsIt(recorded: str): bool =
  ((evaluationResult(recorded) == ResultMerged) iff recorded == "merged")
    and ((evaluationResult(recorded) == ResultRejected) iff recorded == "closed")
pure val recordedValues = Set("merged", "closed", "reopened", "")
pure val leftValues = Set(ResultMerged, ResultRejected, ResultOpen)
pure val rightValues = leftValues
pure val resultValues = leftValues
pure val countsValues = Set(noResults, { merged: 2, rejected: 1, open: 3 })
```
