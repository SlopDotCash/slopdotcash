# The slopbot:evaluation label

Issue #4064: a maintainer whose project opted in to evaluation runs must see
which pull requests are evaluation attempts. Slopbot reads the author's own
[evaluation run](../contributor/evaluationRun.md) evidence whenever it handles
a pull request on a repository it reviews for contributors, and adds the
`slopbot:evaluation` label once when that evidence exists and the label is
missing. The label is the maintainer's notice only: it changes no review,
closure, fee or payment decision, and Slopbot never removes it, since an
evaluation mark is never withdrawn. The
[Points scoring](../points/workUnits.md) reads the evaluation mark through
its public feed, never the label, so a label a maintainer adds or removes
changes no Points. A security-only repository gets no
label.

## Story: Show the maintainer which pull requests are evaluation runs

> As a maintainer who opted in, I want every evaluation pull request labelled,
> so that I judge it as an evaluation and know it is not an ordinary
> contribution.

### Slopbot adds the label once, only to an evaluation pull request it reviews for contributors

```quint
import evaluationRun as ER from "../contributor/evaluationRun"
import prOpened as PO from "../contributor/prOpened"
pure val evaluationLabelName = "slopbot:evaluation"
pure def addsEvaluationLabel(runs: ER::EvaluationRuns, opened: PO::OpenedRun, author: int, project: int, repository: str,
  prNode: str, securityOnly: bool, labelled: bool): bool =
  not(securityOnly) and not(labelled) and ER::evaluationPullRequest(runs, opened, author, project, repository, prNode)
pure def lawOrdinaryPullIsNeverLabelled(opened: PO::OpenedRun, author: int, project: int, repository: str, prNode: str,
  securityOnly: bool, labelled: bool): bool =
  not(addsEvaluationLabel(ER::initial, opened, author, project, repository, prNode, securityOnly, labelled))
pure def lawLabelledPullIsNotLabelledAgain(runs: ER::EvaluationRuns, opened: PO::OpenedRun, author: int, project: int,
  repository: str, prNode: str, securityOnly: bool): bool =
  not(addsEvaluationLabel(runs, opened, author, project, repository, prNode, securityOnly, true))
pure def lawSecurityOnlyRepositoryIsNeverLabelled(runs: ER::EvaluationRuns, opened: PO::OpenedRun, author: int, project: int,
  repository: str, prNode: str, labelled: bool): bool =
  not(addsEvaluationLabel(runs, opened, author, project, repository, prNode, true, labelled))
pure val runsValues = Set(ER::initial, ER::markedA)
pure val openedValues = Set(ER::openedA, PO::noOpenedRun)
pure val authorValues = Set(1, 2)
pure val projectValues = Set(1, 2)
pure val repositoryValues = Set("o/r")
pure val prNodeValues = Set("PR_a", "PR_b")
```
