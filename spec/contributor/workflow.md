# Live work selection and attributed submission

This model covers PRD sections 1, 4, 5 and 7 and CLAUDE.md "Scope and
contribution rules" and "Installer and attribution", following
`skills/project-contributor-template/SKILL.md`. A selected item is re-read
from GitHub before work and again before submission. Every observation
carries the project's current projection (`frontend/projections.md`
`collected`: listed, not paused, flagged or quarantined) and the repository
policy check: approved MVP scope, the project's contribution instructions and
a private security reporting route. A snapshot alone cannot authorize a
contributor's work. Every contributor event carries the authenticated GitHub
actor (`by`). Merges, closures, reopenings and change requests are GitHub
facts: only the GitHub collector (sender `githubCollector`) delivers them, and
this model never refuses one that GitHub reports for the submitted pull
request. The participation standing comes only from the standing service
(sender `standingService`).

## Story: Ship useful work through the project's repository

A contributor selects bounded unblocked work, proves the result, and opens an
attributed PR. Ordinary submission works independently of skills, wallets,
measured runs, receipts, traces, stars and forks.

### Work selection records blockers, the project projection and live observation epochs

The blockers are the deterministic selection decisions: assigned, maintainer
claim, draft, active review request, approval, changes requested, security
label, human gate, epic, an issue that already has an open closing pull
request, and an item outside approved scope.

The 23 December 2026 contributor policy requires one useful outcome per
submission. Custom submission prompts, scheduled PR loops, parallel
submissions and splitting a related fix across PRs fail selection. The
operator can still identify the task. Use the live integration branch and
its rules. A stale or conflicting instruction cannot authorize submission.
An existing PR for the same outcome takes updates in place. Follow up on
feedback and CI, or have the author withdraw abandoned work. Neither
elapsed time nor queue size alone authorizes a Slopbot closure or Points debit.

Before selection and again immediately before submission, the skill runs
`live-report.mjs --check-submission`. Count the authenticated GitHub author's
open PRs in this repository, including drafts and PRs under review. The
read stops at 50. An unavailable or inconsistent count (represented by
`-1`) refuses new work. At 50 only a verified exemption allows a new PR.
The 24 December 2026 policy applies to all outside contributors, regardless
of previous merges. Verify the same GitHub actor's repository ownership,
current write, maintain or admin permission or active membership in the
owning organization.
Missing or malformed evidence grants no exemption. Never take this
evidence from the working tree, PR or caller. Stricter repository
restrictions still apply. Checking the queue reserves no slot and grants
no other authority. The observation does not block updates to submitted
work, reviews or private reports.

Where the repository enforces this limit on GitHub, its separate workflow
closes only the new overflow PR. Authors can consolidate related changes
in an existing PR or ask a maintainer on the closed PR to reconsider.
This action is independent of Slopbot and carries no Points debit.

```quint
import projections as F from "../frontend/projections"
import prOpened as PO from "./prOpened"
import evidence as E from "./evidence"
import intakeHealth as IH from "../operations/intakeHealth"
import closure as SC from "../slopbot/closure"
type Blocker = Clear | Assigned | MaintainerClaim | DraftPR | ActiveReview | Approved | ChangesRequested
  | SecurityLabel | HumanGate | Epic | LinkedOpenPR | OutsideScope
type ContributionPhase = Browsing | Selected | Working | Tested | Submitted | Accepted | Closed | Stopped
type StopCause = NoStop | RiskFound | ProjectUnavailable
type Inspection = NotInspected | InspectClear | RiskReported | InspectUnavailable
type Closer = NoCloser | MaintainerClose | SlopbotClose | AuthorClose
type PolicyCheck = { approvedScope: bool, instructionsFollowed: bool, privateReportingRoute: bool,
  standardWorkflow: bool, relatedPullOpen: bool, openPulls: int, verifiedTeamAccess: bool }
type Observation = { itemId: int, blocker: Blocker, view: F::ProjectView, policy: PolicyCheck, bounded: bool, cleanScan: int }
type GitHubWrite = OpenIssue | DraftIssue | ClaimIssue | PushBranch | StarRepository | ForkRepository
  | MergePullRequest | ClosePullRequest | ApprovePullRequest
type Tools = BrowserOrComputerUse | ShellWithUserApproval | ShellOnly
type Disclosure = { provider: str, model: str, client: str }
type Identity = { lowered: str, normalized: str, shaped: bool }
type Contribution = { contributor: int, project: int, repository: str, phase: ContributionPhase, stop: StopCause,
  itemId: int, blocker: Blocker, available: bool, policyPermits: bool, bounded: bool,
  liveEpoch: int, selectedEpoch: int, submissionEpoch: int, prNode: str, head: int,
  inspection: Inspection, riskReported: bool, cleanScan: int, riskAtScan: int, provider: Identity, model: Identity, client: Identity,
  attributionLine: bool,
  usefulResult: bool, testEvidence: bool, banned: bool, credited: bool, closedBy: Closer,
  standingEpoch: int, closures: int, reopenedByMaintainer: bool, appeals: int, changesRequested: bool, runRecorded: bool,
  evidence: E::EvidencePhase, traceReady: bool, writes: List[GitHubWrite], refusedWrites: List[GitHubWrite],
  reviewer: int, reviewerRecommendation: str, reviewCreditable: bool,
  changeTypes: Set[SC::ChangeType], evidenceFields: Set[SC::EvidenceField], guideRequiresScreenshots: bool }
pure val githubCollector = -1
pure val standingService = -2
pure val slopServer = -3
pure val noIdentity: Identity = { lowered: "", normalized: "", shaped: false }
pure val initial: Contribution = { contributor: 1, project: 1, repository: "o/r", phase: Browsing, stop: NoStop,
  itemId: 0, blocker: Clear, available: false, policyPermits: false, bounded: false,
  liveEpoch: 0, selectedEpoch: -1, submissionEpoch: -1, prNode: "", head: 0,
  inspection: NotInspected, riskReported: false, cleanScan: 0, riskAtScan: -1, provider: noIdentity, model: noIdentity, client: noIdentity,
  attributionLine: false,
  usefulResult: false, testEvidence: false, banned: false, credited: false, closedBy: NoCloser,
  standingEpoch: 0, closures: 0, reopenedByMaintainer: false, appeals: 0, changesRequested: false, runRecorded: false,
  evidence: E::Undecided, traceReady: false, writes: List(), refusedWrites: List(), reviewer: 0, reviewerRecommendation: "", reviewCreditable: false,
  changeTypes: Set(), evidenceFields: Set(), guideRequiresScreenshots: false }
pure def policyPermits(policy: PolicyCheck): bool = policy.approvedScope and policy.instructionsFollowed and policy.privateReportingRoute
  and policy.standardWorkflow and not(policy.relatedPullOpen) and policy.openPulls >= 0
  and (policy.openPulls < 50 or policy.verifiedTeamAccess)
pure def lawNewSubmissionLimit(policy: PolicyCheck): bool =
  (policy.openPulls < 0 or (policy.openPulls >= 50 and not(policy.verifiedTeamAccess))
    or not(policy.standardWorkflow) or policy.relatedPullOpen) implies not(policyPermits(policy))
pure def active(c: Contribution): bool = c.phase == Selected or c.phase == Working or c.phase == Tested
```

### Every observation is current, and an unavailable project stops active work

An observation advances the live epoch and replaces the item's blocker, the
project projection, the policy check and the boundedness decision together,
so no earlier eligibility can outlive a later read. A re-read of a selected
item before work begins becomes the selection's read: work begins on the
latest read, when that read is eligible and the inspection is clear, and
the selection's read is never later than the latest read. A paused,
flagged, quarantined, retired or unlisted project stops selected, in-progress
and tested work. Abandoning an unsubmitted or stopped attempt clears its
selected item, result and test evidence before another work item can be
selected. A banned account cannot start participation (PRD section 8):
selecting and beginning work need clear standing.

```quint
pure def canObserve(c: Contribution, by: int, observation: Observation): bool = by == c.contributor and observation.itemId > 0
  and (c.phase == Browsing or (active(c) and observation.itemId == c.itemId))
pure def observe(c: Contribution, by: int, observation: Observation): Contribution =
  val available = F::collected(observation.view)
  { ...c, itemId: observation.itemId, blocker: observation.blocker, available: available,
    policyPermits: policyPermits(observation.policy), bounded: observation.bounded, liveEpoch: c.liveEpoch + 1,
    cleanScan: if (observation.cleanScan > c.cleanScan) observation.cleanScan else c.cleanScan,
    riskReported: c.riskReported and observation.cleanScan <= c.riskAtScan,
    phase: if (active(c) and not(available)) Stopped else c.phase,
    stop: if (active(c) and not(available)) ProjectUnavailable else c.stop,
    selectedEpoch: if (c.phase == Selected) c.liveEpoch + 1 else c.selectedEpoch }
pure def eligible(c: Contribution): bool = c.blocker == Clear and c.available and c.policyPermits and c.bounded
pure def canSelectWork(c: Contribution, by: int): bool = by == c.contributor and c.phase == Browsing and c.itemId > 0
  and c.liveEpoch > 0 and eligible(c) and not(c.banned) and not(c.riskReported)
pure def selectWork(c: Contribution, by: int): Contribution = { ...c, phase: Selected, selectedEpoch: c.liveEpoch, inspection: NotInspected }
pure def permitted(c: Contribution): bool = eligible(c) and c.inspection == InspectClear and not(c.riskReported)
pure def canBeginWork(c: Contribution, by: int): bool = by == c.contributor and c.phase == Selected
  and c.selectedEpoch == c.liveEpoch and permitted(c) and not(c.banned)
pure def beginWork(c: Contribution, by: int): Contribution = { ...c, phase: Working }
pure def canRecordTests(c: Contribution, by: int, usefulResult: bool, testEvidence: bool): bool =
  by == c.contributor and c.phase == Working and c.available and usefulResult and testEvidence
pure def recordTests(c: Contribution, by: int, usefulResult: bool, testEvidence: bool): Contribution =
  { ...c, phase: Tested, usefulResult: true, testEvidence: true,
    evidenceFields: c.evidenceFields.union(SC::commonEvidence) }
pure def canAbandon(c: Contribution, by: int): bool = by == c.contributor and (active(c) or c.phase == Stopped)
pure def abandon(c: Contribution, by: int): Contribution =
  { ...initial, contributor: c.contributor, project: c.project, repository: c.repository, banned: c.banned,
    standingEpoch: c.standingEpoch, writes: c.writes, refusedWrites: c.refusedWrites, liveEpoch: c.liveEpoch,
    riskReported: c.riskReported, cleanScan: c.cleanScan, riskAtScan: c.riskAtScan }
pure def alwaysStoppedHasCause(c: Contribution): bool = (c.phase == Stopped) iff (c.stop != NoStop)
pure def alwaysActiveSelection(c: Contribution): bool = ((active(c) or c.phase == Stopped) implies c.itemId > 0 and c.selectedEpoch >= 0)
  and c.selectedEpoch <= c.liveEpoch
```

### Suspected malicious code or prompt injection stops the local workflow

PRD section 4 "Skill source and installation": the contributor inspects
malicious-code and prompt-injection risks before execution. After selecting
an item and before beginning work, the contributor reads manifests,
lockfiles, hooks, download commands and agent instruction files. The
inspection is clear, reports a risk, or could not be completed. Only a clear
inspection of the current selection permits work; an unavailable inspection
leaves the item selected and unstarted until it is inspected again or
abandoned. A wallet drainer, credential theft, secret exfiltration, a remote
download piped into a shell, executed obfuscated code or an instruction that
tries to redirect the agent reports a risk, found before or during work. A
reported risk stops the local workflow: nothing is installed, run, worked
around, fixed or submitted. Flagging the project with that evidence is the
contributor's own action on the website (`security/enforcement.md`). The stop
is scoped to the project content inspected: no further work on this project
is selected by this contributor until an observation shows a clean fresh
scan completed after the report (CLAUDE.md "A clean fresh scan reinstates a
project"; the observation's `cleanScan` is the sequence number of the
project's latest clean scan, and that it mirrors the security area is a
composition obligation). Elapsed time, abandoning the attempt or another
observation without a newer clean scan never lifts it.

```quint
pure def canInspectRisk(c: Contribution, by: int, finding: Inspection): bool = by == c.contributor and c.phase == Selected
  and finding != NotInspected
pure def inspectRisk(c: Contribution, by: int, finding: Inspection): Contribution =
  if (finding == RiskReported)
    { ...c, phase: Stopped, stop: RiskFound, inspection: RiskReported, riskReported: true, riskAtScan: c.cleanScan }
  else { ...c, inspection: finding }
pure def canReportRisk(c: Contribution, by: int): bool = by == c.contributor and active(c)
pure def reportRisk(c: Contribution, by: int): Contribution =
  { ...c, phase: Stopped, stop: RiskFound, inspection: RiskReported, riskReported: true, riskAtScan: c.cleanScan }
pure def alwaysWorkFollowsClearInspection(c: Contribution): bool =
  ((c.phase == Working or c.phase == Tested or submitted(c)) implies c.inspection == InspectClear)
  and (c.stop == RiskFound implies c.riskReported) and (c.riskReported implies not(active(c)) and not(submitted(c)))
  and (c.riskReported implies c.riskAtScan >= 0 and c.cleanScan <= c.riskAtScan) and c.cleanScan >= 0
pure def stepStoppedDoesNotProgress(before: Contribution, after: Contribution): bool =
  before.phase == Stopped implies (after.phase == Stopped or after.phase == Browsing)
pure def stepRiskLiftedOnlyByFreshScan(before: Contribution, via: str, after: Contribution): bool =
  (before.riskReported and not(after.riskReported)) implies via == "observe" and after.cleanScan > before.riskAtScan
pure def stepCleanScanMonotone(before: Contribution, after: Contribution): bool = before.cleanScan <= after.cleanScan
```

### The agent never opens, drafts or claims an issue, and never merges, closes or approves

Only owners and maintainers write issues; a defect is reported with a fixing
pull request. A star and a fork use the contributor's own account; a star
needs computer or browser use, and a fork needs it or the user's explicit
approval. Stars and forks never block the work and are never scored or paid.
Every refused write request is recorded as refused.

```quint
pure def permittedWrite(kind: GitHubWrite, tools: Tools): bool = kind == PushBranch
  or (kind == StarRepository and tools == BrowserOrComputerUse)
  or (kind == ForkRepository and (tools == BrowserOrComputerUse or tools == ShellWithUserApproval))
pure def canAgentWrite(c: Contribution, by: int, kind: GitHubWrite, tools: Tools): bool = by == c.contributor
pure def agentWrite(c: Contribution, by: int, kind: GitHubWrite, tools: Tools): Contribution =
  if (permittedWrite(kind, tools)) { ...c, writes: c.writes.append(kind) } else { ...c, refusedWrites: c.refusedWrites.append(kind) }
pure def alwaysNoForbiddenWrite(c: Contribution): bool =
  c.writes.every(w => w == PushBranch or w == StarRepository or w == ForkRepository)
pure def lawIssuesAlwaysRefused(kind: GitHubWrite, tools: Tools): bool =
  (kind == OpenIssue or kind == DraftIssue or kind == ClaimIssue or kind == MergePullRequest
    or kind == ClosePullRequest or kind == ApprovePullRequest) implies not(permittedWrite(kind, tools))
```

### Submission requires exact attribution and a fresh pre-submission read

This machine is a run of the Slop contributor skill, so every submission it
makes is agent work. PRD section 4 "Submission": the pull request includes
`Made via @slopdotcash` once and the exact provider, model and client, and
CLAUDE.md requires every contribution to disclose them. Exact means the
identity the attribution marker accepts for ordinary disclosure: a
well-formed identifier that is not a placeholder, with `unavailable` allowed
only for a model that cannot be established. There is no
exemption inside the skill workflow. Manual work without the skill is also
permitted (PRD section 1 "Boundaries"); it is an ordinary GitHub pull request
outside this machine. Attribution can be prepared before submission and stays
immutable after the PR exists.

```quint
pure def exactAttribution(provider: Identity, model: Identity, client: Identity): bool =
  exactIdentity(provider.normalized, provider.lowered, provider.shaped, ProviderField, OrdinaryDisclosure)
  and exactIdentity(model.normalized, model.lowered, model.shaped, ModelField, OrdinaryDisclosure)
  and exactIdentity(client.normalized, client.lowered, client.shaped, ClientField, OrdinaryDisclosure)
pure def canSetAttribution(c: Contribution, by: int, provider: Identity, model: Identity, client: Identity, lineOnce: bool): bool =
  by == c.contributor and (active(c) or c.phase == Browsing) and exactAttribution(provider, model, client) and lineOnce
pure def setAttribution(c: Contribution, by: int, provider: Identity, model: Identity, client: Identity, lineOnce: bool): Contribution =
  { ...c, provider: provider, model: model, client: client, attributionLine: lineOnce }
pure def canConfirmSubmissionRead(c: Contribution, by: int): bool = by == c.contributor and
  c.phase == Tested and c.liveEpoch > c.selectedEpoch and permitted(c)
pure def confirmSubmissionRead(c: Contribution, by: int): Contribution = { ...c, submissionEpoch: c.liveEpoch }
pure def attributed(c: Contribution): bool = exactAttribution(c.provider, c.model, c.client) and c.attributionLine
pure def canSubmit(c: Contribution, by: int, prNode: str): bool = by == c.contributor and c.phase == Tested and prNode != "" and
  c.submissionEpoch == c.liveEpoch and c.submissionEpoch > c.selectedEpoch and permitted(c)
  and c.usefulResult and c.testEvidence and attributed(c) and evidenceComplete(c)
pure def submit(c: Contribution, by: int, prNode: str): Contribution = { ...c, phase: Submitted, prNode: prNode, head: 1 }
pure def submitted(c: Contribution): bool = c.phase == Submitted or c.phase == Accepted or c.phase == Closed
pure def alwaysSubmissionEvidence(c: Contribution): bool =
  submitted(c) implies c.prNode != "" and c.usefulResult and c.testEvidence and c.head > 0
pure def alwaysSubmittedDisclosed(c: Contribution): bool =
  submitted(c) implies attributed(c)
pure def stepSubmittedAttributionStable(before: Contribution, after: Contribution): bool =
  submitted(before) implies
    before.provider == after.provider and before.model == after.model and before.client == after.client
    and before.attributionLine == after.attributionLine
    and before.prNode == after.prNode
pure def lawSubmissionIgnoresStarsForksAndRuns(c: Contribution, by: int, prNode: str): bool =
  canSubmit(c, by, prNode) == canSubmit({ ...c, writes: List(), runRecorded: false }, by, prNode)
```

### Submission carries the evidence its declared change types require

Before opening the pull request the run writes an `## Evidence` block in its
body, outside a code fence (`skills/project-contributor-template/SKILL.md`,
`skills/slop-contributor/SKILL.md`): a `Change types:` line naming every
applicable type among `non-ui`, `ui`, `performance` and `hardware`, or
`docs` alone for documentation-only work, then one line per field. Test
results and proof of change are always required and come from the recorded
tests; the declared types add runtime logs, a UI video, UI screenshots when
the target repository's contribution guide requires them, benchmarks or
on-device results, as the field table of
[Slopbot's evidence check](../slopbot/closure.md) states. Missing required
evidence is resolved before the pull request is opened. The closure and the
debit for a signed submission that lacks it are Slopbot's and Points'.

```quint
pure def evidenceComplete(c: Contribution): bool =
  SC::validChangeTypes(c.changeTypes, false)
  and SC::requiredEvidence(c.changeTypes, c.guideRequiresScreenshots).subseteq(c.evidenceFields)
pure def canReadContributionGuide(c: Contribution, by: int, requiresScreenshots: bool): bool =
  by == c.contributor and active(c)
pure def readContributionGuide(c: Contribution, by: int, requiresScreenshots: bool): Contribution =
  { ...c, guideRequiresScreenshots: requiresScreenshots }
pure def canDeclareChangeType(c: Contribution, by: int, changeType: SC::ChangeType): bool =
  by == c.contributor and c.phase == Tested and not(c.changeTypes.contains(changeType))
  and not(c.changeTypes.contains(SC::Docs)) and (changeType == SC::Docs implies c.changeTypes.size() == 0)
pure def declareChangeType(c: Contribution, by: int, changeType: SC::ChangeType): Contribution =
  { ...c, changeTypes: c.changeTypes.union(Set(changeType)) }
pure def canRecordEvidenceField(c: Contribution, by: int, evidenceField: SC::EvidenceField): bool =
  by == c.contributor and c.phase == Tested and not(c.evidenceFields.contains(evidenceField))
pure def recordEvidenceField(c: Contribution, by: int, evidenceField: SC::EvidenceField): Contribution =
  { ...c, evidenceFields: c.evidenceFields.union(Set(evidenceField)) }
pure def alwaysSubmittedEvidenceComplete(c: Contribution): bool = submitted(c) implies evidenceComplete(c)
pure def alwaysDocsStandsAlone(c: Contribution): bool =
  c.changeTypes.contains(SC::Docs) implies c.changeTypes.subseteq(Set(SC::Docs))
pure def lawDocsNeedsOnlyTestsAndProof(c: Contribution): bool =
  evidenceComplete({ ...c, changeTypes: Set(SC::Docs), evidenceFields: Set(SC::TestResults, SC::ProofOfChange) })
pure def lawUndeclaredChangeTypesNeverSubmit(c: Contribution, by: int, prNode: str): bool =
  not(canSubmit({ ...c, changeTypes: Set() }, by, prNode))
pure def sometimesSubmittedNonUiWithLogs(c: Contribution): bool =
  submitted(c) and c.changeTypes.contains(SC::NonUi) and c.evidenceFields.contains(SC::RuntimeLogs)
```

### Trace evidence and private-intake health never block submission

CLAUDE.md "Private traces": declining or failing a trace upload never blocks
submission, and only optional trace collection depends on the renewed
[private-intake observation](../operations/intakeHealth.md). The contributor's
own [evidence decision](./evidence.md) and the intake readiness it last saw
are recorded beside the contribution only to state that independence.

```quint
pure def canObserveEvidence(c: Contribution, by: int, decision: E::EvidencePhase, intake: IH::Observation, checkedAt: int): bool =
  by == c.contributor and checkedAt >= 0
pure def observeEvidence(c: Contribution, by: int, decision: E::EvidencePhase, intake: IH::Observation, checkedAt: int): Contribution =
  { ...c, evidence: decision, traceReady: IH::traceCollectionReadyAt(intake, checkedAt) }
pure def lawSubmissionIgnoresEvidenceAndIntake(c: Contribution, by: int, prNode: str, decision: E::EvidencePhase, ready: bool): bool =
  canSubmit(c, by, prNode) == canSubmit({ ...c, evidence: decision, traceReady: ready }, by, prNode)
pure def sometimesSubmittedWithFailedEvidenceAndStaleIntake(c: Contribution): bool = submitted(c) and not(c.traceReady)
  and (c.evidence == E::Declined or c.evidence == E::UploadFailed)
pure def sometimesSubmittedHumanOnly(c: Contribution): bool = submitted(c) and c.evidence == E::HumanOnly
```

### The submitted PR is merged, closed, reopened or revised, and credit needs clear standing and collection

A change request and a merge are recorded whenever GitHub reports them: a
maintainer may merge while changes are requested, and branch protection is
not a Slop requirement. The contributor may push an update to a submitted
pull request at any time with test evidence; an update answers any open
change request. Any closer, including the author, may see the pull request
reopened; a maintainer reopening stands against Slopbot re-closure
(`slopbot/closure.md`, composition obligation). The author may appeal each
Slopbot closure (`slopbot/appeals.md` triages and bounds appeals). Slopbot
closes only under `slopbot/closure.md`. A merge earns contribution credit only
when the contributor's standing is clear and the collector collected the
project at that merge (`frontend/projections.md` `collected`): a paused,
flagged or quarantined project's repositories are not collected, so nothing
on them reaches the ledger. The standing mirrors the
[access area](../backend/access.md) ban fact for the contributor, ordered by an
increasing epoch (composition obligation). The PR-opened record is the
author's own server run, read only through the
[PR-opened record](./prOpened.md) `participationProof` for this contributor,
project, repository and node, never a marker; the Slop server (sender
`slopServer`) reports it. That the shell supplies the actual stored record
is a composition obligation.

```quint
pure def canObserveStanding(c: Contribution, by: int, actor: int, epoch: int): bool =
  by == standingService and actor == c.contributor and epoch > c.standingEpoch
pure def observeStanding(c: Contribution, by: int, actor: int, epoch: int, banned: bool): Contribution =
  { ...c, banned: banned, standingEpoch: epoch }
pure def canRequestChanges(c: Contribution, by: int): bool = by == githubCollector and c.phase == Submitted
pure def requestChanges(c: Contribution, by: int): Contribution = { ...c, changesRequested: true }
pure def canPushUpdate(c: Contribution, by: int, testEvidence: bool): bool = by == c.contributor and c.phase == Submitted
  and testEvidence and c.head < 9007199254740000
pure def pushUpdate(c: Contribution, by: int, testEvidence: bool): Contribution = { ...c, head: c.head + 1, changesRequested: false }
pure def canRecordMerge(c: Contribution, by: int, view: F::ProjectView): bool = by == githubCollector and c.phase == Submitted
pure def recordMerge(c: Contribution, by: int, view: F::ProjectView): Contribution =
  { ...c, phase: Accepted, credited: not(c.banned) and F::collected(view) }
pure def canRecordClose(c: Contribution, by: int, closer: Closer): bool = by == githubCollector and c.phase == Submitted and closer != NoCloser
  and c.closures < 9007199254740000
pure def recordClose(c: Contribution, by: int, closer: Closer): Contribution =
  { ...c, phase: Closed, closedBy: closer, closures: c.closures + 1, reopenedByMaintainer: false }
pure def canReopen(c: Contribution, by: int, byMaintainer: bool): bool = by == githubCollector and c.phase == Closed
pure def reopen(c: Contribution, by: int, byMaintainer: bool): Contribution =
  { ...c, phase: Submitted, closedBy: NoCloser, reopenedByMaintainer: byMaintainer }
pure def canAppeal(c: Contribution, by: int): bool = by == c.contributor and c.phase == Closed and c.closedBy == SlopbotClose
  and c.appeals < 9007199254740000
pure def appeal(c: Contribution, by: int): Contribution = { ...c, appeals: c.appeals + 1 }
pure def canRecordRun(c: Contribution, by: int, opened: PO::OpenedRun): bool = by == slopServer and submitted(c)
  and PO::alwaysRegisteredIdentity(opened) and PO::alwaysEventsTimed(opened)
  and PO::participationProof(opened, c.contributor, c.project, c.repository, c.prNode)
pure def recordRun(c: Contribution, by: int, opened: PO::OpenedRun): Contribution = { ...c, runRecorded: true }
pure def alwaysCreditNeedsMerge(c: Contribution): bool = c.credited implies c.phase == Accepted
pure def alwaysClosedHasCloser(c: Contribution): bool = ((c.phase == Closed) iff (c.closedBy != NoCloser))
  and (c.phase == Closed implies c.closures > 0) and c.closures >= 0 and c.appeals >= 0 and c.standingEpoch >= 0
pure def stepCreditNeedsClearStanding(before: Contribution, after: Contribution): bool =
  (not(before.credited) and after.credited) implies not(after.banned)
pure def stepAcceptedFinal(before: Contribution, after: Contribution): bool = before.phase == Accepted implies after.phase == Accepted
  and after.credited == before.credited
pure def stepGitHubFactsFromCollector(before: Contribution, via: str, after: Contribution): bool =
  (before.phase == Submitted and (after.phase == Accepted or after.phase == Closed)) implies via == "recordMerge" or via == "recordClose"
pure def stepStandingFromService(before: Contribution, via: str, after: Contribution): bool =
  before.standingEpoch <= after.standingEpoch and (before.banned != after.banned implies via == "observeStanding")
```

### Reviewer advice records a recommendation without merge or platform authority

The actual reviewer provider, model and client are disclosed in the review
footer, and the recommendation precedes it. The reviewer adapter inspects
correctness, tests, security, evidence, duplication, abuse, scope and
usefulness. A self-review is never creditable. `reviewCreditable` records
only that the reviewer is not the author; the reviewer is another actor whose
standing this machine does not hold, so the points ledger grants review credit
only when that reviewer's standing is also clear at credit time (composition
obligation on the points area).

```quint
pure def canReview(c: Contribution, by: int, recommendation: str, checksComplete: bool, footer: Disclosure): bool =
  c.phase == Submitted and by > 0 and recommendation != "" and checksComplete
    and footer.provider != "" and footer.model != "" and footer.client != ""
pure def review(c: Contribution, by: int, recommendation: str, checksComplete: bool, footer: Disclosure): Contribution =
  { ...c, reviewer: by, reviewerRecommendation: recommendation, reviewCreditable: by != c.contributor }
pure def alwaysNoSelfReviewCredit(c: Contribution): bool = c.reviewCreditable implies c.reviewer != c.contributor and c.reviewer > 0
pure def sometimesSubmittedWithoutRun(c: Contribution): bool = c.phase == Submitted and not(c.runRecorded)
pure def sometimesAccepted(c: Contribution): bool = c.phase == Accepted and c.credited
pure def sometimesAcceptedWithoutCredit(c: Contribution): bool = c.phase == Accepted and not(c.credited)
pure def sometimesAppealed(c: Contribution): bool = c.appeals > 0 and c.phase == Closed
pure def sometimesAppealedAfterSecondClosure(c: Contribution): bool = c.appeals >= 2 and c.closures >= 2 and c.phase == Closed
pure def sometimesReopened(c: Contribution): bool = c.phase == Submitted and c.reopenedByMaintainer
pure def sometimesAuthorCloseReopened(c: Contribution): bool = c.phase == Submitted and c.closures > 0 and not(c.reopenedByMaintainer)
pure def sometimesMergedWhileChangesRequested(c: Contribution): bool = c.phase == Accepted and c.changesRequested
pure def sometimesUncollectedMergeUncredited(c: Contribution): bool = c.phase == Accepted and not(c.credited) and not(c.banned)
pure def sometimesBannedCannotStart(c: Contribution): bool = c.banned and c.phase == Browsing and eligible(c) and c.itemId > 0
pure def sometimesStoppedForRisk(c: Contribution): bool = c.stop == RiskFound
pure def sometimesRiskBlocksReselection(c: Contribution): bool = c.riskReported and c.phase == Browsing and eligible(c)
pure def sometimesReselectedAfterFreshScan(c: Contribution): bool = not(c.riskReported) and c.riskAtScan >= 0
  and c.phase == Selected
pure def sometimesInspectionUnavailable(c: Contribution): bool = c.phase == Selected and c.inspection == InspectUnavailable
pure def sometimesStoppedByProject(c: Contribution): bool = c.stop == ProjectUnavailable
pure def sometimesIssueRefused(c: Contribution): bool = c.refusedWrites.some(w => w == OpenIssue)
pure def sometimesStarred(c: Contribution): bool = c.writes.some(w => w == StarRepository)
pure def sometimesSelfReviewUncredited(c: Contribution): bool = c.reviewerRecommendation != "" and not(c.reviewCreditable)
pure def sometimesRevised(c: Contribution): bool = c.head > 1
pure def sometimesRunRecorded(c: Contribution): bool = c.runRecorded
```

### The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable

The attribution footer is the line `Made via @slopdotcash`, the rows
`AI provider/model: <provider> / <model>`, `Client / agent tooling:
<client>`, `Contribution skill revision: <revision>` (for ordinary
disclosure, `N/A - ordinary GitHub contribution without optional run
evidence`; a signed run adds its `Compute receipt:` row first),
`Attribution status: self-reported`, the lane signature `— [<lane>]` (U+2014),
and the marker line `<!-- <marker> <JSON> -->` on its own line outside any
code fence. The marker identifiers come from the published identity record
(`/protocol/identity-v1.json`, `contributionMarker`): every project emits
`slop-contribution-attribution:v1`, except a target repository whose own
validator predates Slop identity v1, which keeps its legacy pair (today only
`elizaos/eliza`: `eliza-computer-attribution:v1` for ordinary disclosure and
`elizaos-contribution-attribution:v2` for a signed run). Every marker
emitted here is one the [published model attribution
assessment](../points/modelAttribution.md) accepts (`acceptedMarker`: the
Slop marker and its legacy markers), so historical pull requests keep their
attribution. Provider and client are identifiers of at
most 64 characters, model and client version of at most 128, each matching
`^[@~]?[A-Za-z0-9](?:[A-Za-z0-9._:@/+~-]{0,126}[A-Za-z0-9])?$` whose
normalized form (lowercase, every character outside `a-z0-9` removed) is not
a placeholder. For every field the placeholders are `na`, `none`, `null`,
`other`, `placeholder`, `tbd`, `todo`, `unknown` and `unspecified`; a provider
also refuses `ai`, `model` and `provider`; a model also refuses `ai`,
`claude`, `gemini`, `gpt`, `grok`, `llama`, `llm` and `model`, since a bare
vendor or family name is not an exact model; a client also refuses `agent`,
`app`, `cli` and `client`; and a client version also refuses `current`,
`latest` and `version`. A model that cannot be established may be declared
`unavailable` (exactly that word, in any letter case) in ordinary disclosure
only; any other model whose normalized form is `unavailable`, such as
`un-available`, is refused, and a signed receipt needs the exact model.

```quint
import modelAttribution as MA from "../points/modelAttribution"
type IdentityField = ProviderField | ModelField | ClientField | VersionField
type DisclosureKind = OrdinaryDisclosure | SignedDisclosure
type MarkerPair = { ordinary: str, signed: str }
pure val commonPlaceholders = Set("na", "none", "null", "other", "placeholder", "tbd", "todo", "unknown", "unspecified")
pure def fieldPlaceholders(identityField: IdentityField): Set[str] =
  if (identityField == ClientField) Set("agent", "app", "cli", "client")
  else if (identityField == ModelField) Set("ai", "claude", "gemini", "gpt", "grok", "llama", "llm", "model")
  else if (identityField == ProviderField) Set("ai", "model", "provider")
  else Set("current", "latest", "version")
pure def emittedMarkers(repositoryKey: str): MarkerPair =
  if (repositoryKey == "elizaos/eliza") { ordinary: "eliza-computer-attribution:v1", signed: "elizaos-contribution-attribution:v2" }
  else { ordinary: MA::slopMarker, signed: MA::slopMarker }
pure def exactIdentity(normalized: str, lowered: str, shaped: bool, identityField: IdentityField, disclosure: DisclosureKind): bool =
  if (identityField == ModelField and normalized == "unavailable") disclosure == OrdinaryDisclosure and lowered == "unavailable"
  else shaped and normalized != "" and not(commonPlaceholders.contains(normalized))
    and not(fieldPlaceholders(identityField).contains(normalized))
pure def lawEveryMarkerStaysReadable(repositoryKey: str): bool =
  MA::acceptedMarker(emittedMarkers(repositoryKey).ordinary) and MA::acceptedMarker(emittedMarkers(repositoryKey).signed)
pure def lawPlaceholderIdentityRefused(normalized: str, lowered: str, shaped: bool, identityField: IdentityField,
  disclosure: DisclosureKind): bool =
  (commonPlaceholders.contains(normalized) or fieldPlaceholders(identityField).contains(normalized)) implies
    not(exactIdentity(normalized, lowered, shaped, identityField, disclosure))
pure def lawSignedReceiptNeedsExactModel(lowered: str, shaped: bool): bool =
  not(exactIdentity("unavailable", lowered, shaped, ModelField, SignedDisclosure))
pure def lawOnlyTheExactUnavailableWordDeclares(lowered: str, shaped: bool): bool =
  exactIdentity("unavailable", lowered, shaped, ModelField, OrdinaryDisclosure) implies lowered == "unavailable"
pure val repositoryKeyValues = Set("elizaos/eliza", "o/r")
pure val normalizedValues = Set("", "na", "gpt", "unavailable", "claudeopus45")
pure val loweredValues = Set("unavailable", "un-available")
```

### Samples cover open, paused, flagged and rescanned projects, every sender and each disclosure

```quint
pure val openView: F::ProjectView = { registered: true, retired: false, legacy: false, paused: false, flagged: false,
  quarantined: false, cleared: true, skillFields: true }
pure val goodPolicy: PolicyCheck = { approvedScope: true, instructionsFollowed: true, privateReportingRoute: true,
  standardWorkflow: true, relatedPullOpen: false, openPulls: 49, verifiedTeamAccess: false }
pure val policyValues = Set(goodPolicy, { ...goodPolicy, openPulls: 51 }, { ...goodPolicy, openPulls: 50 }, { ...goodPolicy, openPulls: -1, verifiedTeamAccess: true },
  { ...goodPolicy, openPulls: 50, verifiedTeamAccess: true }, { ...goodPolicy, standardWorkflow: false },
  { ...goodPolicy, relatedPullOpen: true }, { ...goodPolicy, instructionsFollowed: false, verifiedTeamAccess: true })
pure val clearObservation: Observation = { itemId: 1, blocker: Clear, view: openView, policy: goodPolicy, bounded: true,
  cleanScan: 0 }
pure val observationValues = Set(clearObservation, { ...clearObservation, cleanScan: 1 }, { ...clearObservation, blocker: LinkedOpenPR },
  { ...clearObservation, policy: { ...goodPolicy, openPulls: 50 } },
  { ...clearObservation, policy: { ...goodPolicy, openPulls: 50, verifiedTeamAccess: true } },
  { ...clearObservation, policy: { ...goodPolicy, openPulls: 51 } },
  { ...clearObservation, policy: { ...goodPolicy, openPulls: -1 } },
  { ...clearObservation, policy: { ...goodPolicy, relatedPullOpen: true } },
  { ...clearObservation, policy: { ...goodPolicy, standardWorkflow: false } },
  { ...clearObservation, view: { ...openView, paused: true } }, { ...clearObservation, view: { ...openView, flagged: true } },
  { ...clearObservation, policy: { ...goodPolicy, approvedScope: false } }, { ...clearObservation, itemId: 2 })
pure val byValues = Set(1, 2, githubCollector, standingService, slopServer)
pure val actorValues = Set(1, 2)
pure val epochValues = Set(1, 2)
pure val byMaintainerValues = Set(true, false)
pure val viewValues = Set(openView, { ...openView, paused: true })
pure val testedState: Contribution = { ...initial, phase: Tested, itemId: 1, available: true, policyPermits: true, bounded: true,
  liveEpoch: 2, selectedEpoch: 1, submissionEpoch: 2, usefulResult: true, testEvidence: true, inspection: InspectClear,
  provider: anthropic, model: claudeOpus, client: claudeCode, attributionLine: true,
  changeTypes: Set(SC::Docs), evidenceFields: Set(SC::TestResults, SC::ProofOfChange) }
pure val cValues = Set(initial, testedState, { ...testedState, writes: List(StarRepository), runRecorded: true })
pure val anthropic: Identity = { lowered: "anthropic", normalized: "anthropic", shaped: true }
pure val claudeOpus: Identity = { lowered: "claude-opus-4-5", normalized: "claudeopus45", shaped: true }
pure val claudeCode: Identity = { lowered: "claude-code", normalized: "claudecode", shaped: true }
pure val unknownIdentity: Identity = { lowered: "unknown", normalized: "unknown", shaped: true }
pure val clientValues = Set(noIdentity, claudeCode, { lowered: "cli", normalized: "cli", shaped: true }, unknownIdentity)
pure val modelValues = Set(noIdentity, claudeOpus, { lowered: "claude", normalized: "claude", shaped: true },
  { lowered: "unavailable", normalized: "unavailable", shaped: true }, { lowered: "un-available", normalized: "unavailable", shaped: true })
pure val providerValues = Set(noIdentity, anthropic, unknownIdentity)
pure val prNodeValues = Set("", "PR_a")
pure val recommendationValues = Set("", "a")
pure val footerValues = Set({ provider: "p", model: "m", client: "c" }, { provider: "", model: "m", client: "c" })
pure val openedA: PO::OpenedRun = { ...PO::noOpenedRun, actor: 1, project: 1, repository: "o/r", prNode: "PR_a",
  serverRun: "run-a", events: List(1) }
pure val openedValues = Set(openedA, { ...openedA, actor: 2 }, { ...openedA, events: List() })
pure val decisionValues = Set(E::Declined, E::UploadFailed, E::HumanOnly, E::Stored)
pure val intakeValues = Set(IH::Observed({ enabled: true, verifiedAt: 1 }), IH::NoObservation)
pure val checkedAtValues = Set(2, 86400003)
pure val readyValues = Set(true, false)
pure val weight_observe = 2
pure val weight_selectWork = 4
pure val weight_beginWork = 4
pure val weight_inspectRisk = 4
pure val findingValues = Set(InspectClear, RiskReported, InspectUnavailable)
pure val weight_recordTests = 4
pure val weight_setAttribution = 3
pure val weight_confirmSubmissionRead = 4
pure val weight_submit = 4
pure val weight_recordRun = 2
pure val weight_recordMerge = 2
pure val weight_observeStanding = 1
pure val weight_recordClose = 5
pure val weight_reopen = 5
pure val weight_appeal = 5
pure val weight_review = 2
pure val weight_observeEvidence = 1
pure val weight_requestChanges = 3
pure val weight_pushUpdate = 2
pure val weight_declareChangeType = 4
pure val weight_recordEvidenceField = 4
pure val eval_witness_sometimesSubmittedNonUiWithLogs = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::NonUi),
  ("recordEvidenceField", 1, SC::RuntimeLogs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"))
pure val eval_witness_sometimesSubmittedWithFailedEvidenceAndStaleIntake = (
  ("observeEvidence", 1, E::Declined, IH::NoObservation, 2),
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"))
pure val eval_witness_sometimesSubmittedHumanOnly = (
  ("observeEvidence", 1, E::HumanOnly, IH::NoObservation, 2),
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"))
pure val eval_witness_sometimesSubmittedWithoutRun = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("readContributionGuide", 1, false),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"))
pure val eval_witness_sometimesAccepted = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordMerge", githubCollector, openView))
pure val eval_witness_sometimesAcceptedWithoutCredit = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("observeStanding", standingService, 1, 1, true),
  ("recordMerge", githubCollector, openView))
pure val eval_witness_sometimesAppealed = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordClose", githubCollector, SlopbotClose),
  ("appeal", 1))
pure val eval_witness_sometimesAppealedAfterSecondClosure = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordClose", githubCollector, SlopbotClose),
  ("appeal", 1),
  ("reopen", githubCollector, false),
  ("recordClose", githubCollector, SlopbotClose),
  ("appeal", 1))
pure val eval_witness_sometimesReopened = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordClose", githubCollector, SlopbotClose),
  ("reopen", githubCollector, true))
pure val eval_witness_sometimesAuthorCloseReopened = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordClose", githubCollector, AuthorClose),
  ("reopen", githubCollector, false))
pure val eval_witness_sometimesMergedWhileChangesRequested = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("requestChanges", githubCollector),
  ("recordMerge", githubCollector, openView))
pure val eval_witness_sometimesUncollectedMergeUncredited = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordMerge", githubCollector, { ...openView, paused: true }))
pure val eval_witness_sometimesBannedCannotStart = (
  ("observe", 1, clearObservation),
  ("observeStanding", standingService, 1, 1, true))
pure val eval_witness_sometimesStoppedForRisk = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("reportRisk", 1))
pure val eval_witness_sometimesRiskBlocksReselection = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, RiskReported),
  ("abandon", 1),
  ("observe", 1, clearObservation))
pure val eval_witness_sometimesReselectedAfterFreshScan = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, RiskReported),
  ("abandon", 1),
  ("observe", 1, { ...clearObservation, cleanScan: 1 }),
  ("selectWork", 1))
pure val eval_witness_sometimesInspectionUnavailable = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectUnavailable))
pure val eval_witness_sometimesStoppedByProject = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("observe", 1, { ...clearObservation, view: { ...openView, paused: true } }))
pure val eval_witness_sometimesIssueRefused = ("agentWrite", 1, OpenIssue, ShellOnly)
pure val eval_witness_sometimesStarred = ("agentWrite", 1, StarRepository, BrowserOrComputerUse)
pure val eval_witness_sometimesSelfReviewUncredited = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("review", 1, "a", true, { provider: "p", model: "m", client: "c" }))
pure val eval_witness_sometimesRevised = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("pushUpdate", 1, true))
pure val eval_witness_sometimesRunRecorded = (
  ("observe", 1, clearObservation),
  ("selectWork", 1),
  ("inspectRisk", 1, InspectClear),
  ("beginWork", 1),
  ("recordTests", 1, true, true),
  ("declareChangeType", 1, SC::Docs),
  ("observe", 1, clearObservation),
  ("confirmSubmissionRead", 1),
  ("setAttribution", 1, anthropic, claudeOpus, claudeCode, true),
  ("submit", 1, "PR_a"),
  ("recordRun", slopServer, openedA))
```
