# Project evaluation-run opt-in

Issue #4064 allows one proving-ground pilot, and only on projects whose
maintainers opted in first. An evaluation run is a contributor run that a lab
pays for to have a model attempt real work; Slopbot labels its pull requests
as evaluation to the maintainer. A project owner opts
in with the `slopbot.evaluationRuns` setting, a field of every immutable
revision of the [project registry](./projects.md). It keeps the saved Yes, No
and absent meanings of the [automatic-closure consent](./closureConsent.md):
creation records none, and only an owner revision at the expected revision
under a current authority read, or an administrator exception that replaces
the whole manifest, changes it. The
[evaluation run record](../contributor/evaluationRun.md) reads the value of
the project's current revision when the run is recorded. The public method
page [publishes the result](../contributor/evaluationRun.md) of the pilot. This
unit sets no payment to maintainers.

## Story: A project owner opts in before any evaluation run

> As a maintainer, I want to choose whether my project judges evaluation runs,
> so that no evaluation pull request reaches my repository unless I agreed.

### A project accepts evaluation runs only after its owner saved Yes

A new project starts out: the new-project form has no evaluation control and
creation saves no value. A missing value and a saved No both refuse
evaluation runs.

```quint
import closureConsent as C from "./closureConsent"
pure val newProjectEvaluationRuns: C::SavedConsent = C::Absent
pure def acceptsEvaluation(saved: C::SavedConsent): bool = saved == C::Enabled
pure def lawOnlySavedYesAcceptsEvaluation(saved: C::SavedConsent): bool =
  (acceptsEvaluation(saved) iff saved == C::Enabled) and not(acceptsEvaluation(newProjectEvaluationRuns))
```

### The settings control shows only the saved Yes and saves the owner's choice

The project settings page has one checkbox, checked only when the current
revision saved Yes. Checking it saves Yes; unchecking a saved Yes saves No; an
untouched control leaves the saved meaning as it was, absent included.

```quint
pure def evaluationCheckedOnLoad(saved: C::SavedConsent): bool = C::checkedOnLoad(saved)
pure def evaluationAfterEdit(prior: C::SavedConsent, checked: bool): C::SavedConsent = C::savedEdit(prior, checked)
pure def lawCheckedSaveAcceptsEvaluation(prior: C::SavedConsent, checked: bool): bool =
  acceptsEvaluation(evaluationAfterEdit(prior, checked)) iff checked
pure def lawUntouchedControlKeepsEvaluationMeaning(prior: C::SavedConsent): bool =
  evaluationAfterEdit(prior, evaluationCheckedOnLoad(prior)) == prior
```
