# Evaluation runs

Issue #4064 lets a contributor mark a run as an evaluation run: a lab's paid
attempt at real project work, judged by the maintainer's merge decision. The
mark lives on the author's own opened-pull-request server run: the
[`opened` command](./openedRun.md) creates the `pr_opened_<node ID>` run with
`evaluation: true` (`POST /api/v1/runs`), and the server records the mark in
the same write as the run, in `evaluation_runs`, with the project revision it
read. The server refuses an evaluation run on a project whose current
revision has not [opted in](../backend/evaluationOptIn.md) and records
nothing. Before any branch or pull request, the contributor's `evaluation`
command reads the project's current public revision and stops unless it
opted in, so Slop's tooling opens no evaluation pull request on a project
that has not agreed. A pull request is an evaluation pull request when its
author's own [`pull_request_opened` evidence](./prOpened.md) sits on a run
marked as evaluation for that project, and [Slopbot](../slopbot/evaluationLabel.md)
labels it for the maintainer. A mark never grants participation, closure or
payment, and only the authenticated author can make one for their own pull
request.

## Story: Mark a run as an evaluation run only on a project that opted in

> As a lab running an agent on real work, I want my runs marked as
> evaluation runs, so that maintainers who agreed can judge them and no one
> mistakes them for ordinary contributions.

### A run records its evaluation mark once, with the revision that accepted it

Creating a run names its server run, project and whether it is an
evaluation run. An evaluation run needs the current revision's saved Yes;
otherwise the server answers `evaluation_not_accepted` and records nothing.
An ordinary run needs no opt-in. A retried creation with the same mark
returns the run already recorded; one that would change the project or the
mark is refused and changes nothing. Recorded runs are never removed or
changed, so a later opt-out leaves earlier evaluation runs marked.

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
pull request an evaluation pull request.

```quint
pure def evaluationPullRequest(s: EvaluationRuns, opened: PO::OpenedRun, author: int, project: int, repository: str,
  prNode: str): bool =
  PO::participationProof(opened, author, project, repository, prNode)
    and s.runs.some(r => r.serverRun == opened.serverRun and r.evaluation and r.project == project)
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

### The evaluation command stops unless the current public revision saved Yes

The contributor's `run-receipt.mjs evaluation` command runs before branching.
It reads `https://slop.cash/api/v1/projects/<id>` with redirects refused and
proceeds only when that answer names this project and its
`slopbot.evaluationRuns` is `true`. A failed, redirected or mismatched read
stops as a refusal does: the agent opens no pull request for an evaluation
run.

```quint
pure def mayOpenEvaluation(read: bool, sameProject: bool, saved: C::SavedConsent): bool =
  read and sameProject and EO::acceptsEvaluation(saved)
pure def lawUnreadProjectOpensNoEvaluation(sameProject: bool, saved: C::SavedConsent): bool =
  not(mayOpenEvaluation(false, sameProject, saved))
pure def lawOpenedEvaluationMatchesServerAcceptance(saved: C::SavedConsent): bool =
  mayOpenEvaluation(true, true, saved) iff EO::acceptsEvaluation(saved)
```
