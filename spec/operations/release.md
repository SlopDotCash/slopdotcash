# Environment-scoped source-bound release

PRD sections 11 and 12 and CLAUDE.md "Deployment" require reviewed
development changes, trusted quality checks, source equivalence and
independent deployed-byte verification. Each machine owns one release run
for one environment. Production publishes `main` through the main-only
`slop-production` GitHub environment. Staging publishes `develop` with
independent identity, storage and secrets. The pinned source is
`.github/workflows/deploy.yml`, `scripts/check-staging-order.mjs`,
`scripts/restore-leaderboard-discussions.py` and the legacy `release/*`
models.

The `by` sender is the authenticated run identity GitHub supplies to the
checked-in workflow, or the repository owner changing a release variable. A
`RunRef` is GitHub's own event description of that run. Check receipts are
verified by the workflow before `recordGates`. Deployment listings and
served-byte observations come from the provider read-back. The
[fee-wallet Worker runtime](../fees/runtime.md) is a component of this
machine. The environment's publication lock, its branch head with its
fast-forward lineage and its deployment records are state of this machine:
this run is run 1, other release runs of the same environment (2, 3, …) wait
for, take and release the same lock through the rival transitions, and the
other workflows that share the lock take and release it through the workflow
transitions. That the lock is literally the [publication lock
machine](./publicationLock.md)'s state is a composition obligation (the
current tools cannot hold that machine's run records inside this one).

Exhaustive verification timeouts retain their exact warning under STATE-05;
the [verification ledger](../governance.md) never counts one as a proof.
Pinned publication tooling installs without lifecycle scripts or dependency
cache. The pull request data adapter never substitutes for normal collection
or validated environment-local snapshots. The
[mainnet escrow qualification ledger](./escrowQualification.md) governs
Base, Solana and Robinhood qualification and the recorded Ethereum waiver.

## Story: Admit only a trusted run of the exact environment branch

### A release starts from a push or manual dispatch of the environment's branch in the canonical repository

A package script, local working tree, pull request, feature branch, fork head
or tag never publishes. Pull request runs never see publication credentials.
Production runs in the `slop-production` GitHub environment, which allows
only `main`, and staging runs `develop` in the `slop-staging` GitHub
environment; a run in any other GitHub environment is refused.
A production source whose history lacks development's last legacy commit
`cc7cc3200e802917b92ca2e32682e2ef2f59aed6`, which the shell reads from git
when the run is configured, is refused before any write. This is the
architecture's decision O6, not development's behaviour: development is that
history and checks nothing.

```quint
import releaseCoverage as Coverage from "./releaseCoverage"
import runtime as F from "../fees/runtime"
type Environment = Production | Staging
type RefKind = BranchPush | WorkflowDispatch | PullRequestRef | ForkHead | TagRef | LocalTree | ScheduledRef
type Actor = TrustedWorkflow | HealthJob | Contributor | Owner
type RunRef = { kind: RefKind, branch: str, repository: str, githubEnvironment: str }
type ReleasePhase = Candidate | Built | Checked | Publishing | PublicationUncertain | Published | Verified
  | Superseded | Refused | PartiallyPublished
type DataKind = NoData | FreshCollection | ResumedCollection | RetainedSnapshot
type QualityGate = Types | Models | Proofs | ModelInventory | ProofInventory | Unit | Browser | BrowserSmoke | Isolation | Identity
type Service = FeeConverter | Notify | VettingBackup | VettingRetention | Slopbot | PaymentAttesters | IdentityWorker
  | VettingSandbox | Referral | RepositoryAccess | SubmissionFee | CardService
type ServiceVariables = { notify: bool, vettingBackup: bool, vettingRetention: bool, slopbot: bool, cards: bool }
type Workflow = NoWorkflow | ReleaseWorkflow | OctoberRewardsWorkflow | HistoricalPointsWorkflow | PayoutPacketWorkflow
  | CorrectionsWorkflow | SandboxQualificationWorkflow
type PublicationLock = { holder: Workflow, holderRun: int, waiting: List[int], nextRival: int, rivalsPublished: int,
  otherHolds: int, head: int, lineage: List[int], roots: List[int], nextHead: int, attempted: List[int], ignored: List[int], deployed: int }
type ServicePhase = ServiceSkipped | ServicePending | ServiceBound | ServiceFailed
type ServiceRow = { service: Service, enabled: bool, phase: ServicePhase }
type GateReceipt = { gate: QualityGate, source: int, artifact: int }
type Release = { phase: ReleasePhase, configured: bool, environment: Environment, ref: RunRef, source: int,
  checkedSource: int, artifactDigest: int, servedDigest: int, passed: List[GateReceipt],
  dataKind: DataKind, registryDigest: int, githubDigest: int, snapshotDigest: int, dataEnvironment: Environment, dataRecordedAt: int,
  checkpointRun: int, reusedPending: int, revalidated: int, deadlineReached: bool,
  manualRun: bool, skipProofs: bool, skipBrowserTests: bool, skipTests: bool, bootstrapData: bool, services: List[ServiceRow],
  deployment: int, attempt: int, lock: PublicationLock, fee: F::Runtime, variables: ServiceVariables, anchored: bool,
  feeRotation: int, restoredFrom: int }
pure val noRef: RunRef = { kind: LocalTree, branch: "", repository: "", githubEnvironment: "" }
pure val canonicalRepository = "SlopDotCash/slopdotcash"
pure val legacyAnchor = "cc7cc3200e802917b92ca2e32682e2ef2f59aed6"
pure val freeLock: PublicationLock = { holder: NoWorkflow, holderRun: 0, waiting: List(), nextRival: 2, rivalsPublished: 0,
  otherHolds: 0, head: 1, lineage: List(1), roots: List(1), nextHead: 2, attempted: List(), ignored: List(), deployed: 0 }
pure val initial: Release = { phase: Candidate, configured: false, environment: Production, ref: noRef, source: 0,
  checkedSource: 0, artifactDigest: 0, servedDigest: 0, passed: List(), dataKind: NoData, registryDigest: 0,
  githubDigest: 0, snapshotDigest: 0, dataEnvironment: Production, dataRecordedAt: 0,
  checkpointRun: 0, reusedPending: 0, revalidated: 0, deadlineReached: false, manualRun: false, skipProofs: false,
  skipBrowserTests: false, skipTests: false, bootstrapData: false, services: List(), deployment: 0, attempt: 0,
  lock: freeLock, fee: F::initial, variables: { notify: false, vettingBackup: false, vettingRetention: false, slopbot: false, cards: false },
  anchored: false, feeRotation: 0, restoredFrom: 0 }
pure val selfRun = 1
pure def liveHead(r: Release): int = r.lock.head
pure def lockHeld(r: Release): bool = r.configured and r.lock.holder == ReleaseWorkflow and r.lock.holderRun == selfRun
pure def headAhead(r: Release): bool = not(r.configured) or r.lock.lineage.includes(r.source)
pure def requiredBranch(environment: Environment): str = if (environment == Production) "main" else "develop"
pure def requiredGithubEnvironment(environment: Environment): str = if (environment == Production) "slop-production" else "slop-staging"
pure def admissibleRef(environment: Environment, ref: RunRef): bool =
  (ref.kind == BranchPush or ref.kind == WorkflowDispatch) and ref.repository == canonicalRepository
    and ref.branch == requiredBranch(environment) and ref.githubEnvironment == requiredGithubEnvironment(environment)
pure def canConfigure(r: Release, environment: Environment, ref: RunRef, by: Actor): bool =
  r.phase == Candidate and not(r.configured) and by == TrustedWorkflow and admissibleRef(environment, ref)
pure def configure(r: Release, environment: Environment, ref: RunRef, anchored: bool, by: Actor): Release =
  { ...r, configured: true, environment: environment, ref: ref, manualRun: ref.kind == WorkflowDispatch,
    source: r.lock.head, anchored: anchored, phase: if (anchored or environment == Staging) r.phase else Refused,
    fee: if (environment == Production) r.fee else if (F::canChooseEnvironment(r.fee, F::Staging)) F::chooseEnvironment(r.fee, F::Staging) else r.fee }
pure def canSetVariable(r: Release, service: Service, value: bool, by: Actor): bool = by == Owner
  and (service == FeeConverter implies F::canSetReleaseVariable(r.fee, value, F::Owner))
  and (service == Notify or service == VettingBackup or service == VettingRetention or service == Slopbot or service == FeeConverter
    or service == CardService)
pure def setVariable(r: Release, service: Service, value: bool, by: Actor): Release =
  if (service == FeeConverter) { ...r, fee: F::setReleaseVariable(r.fee, value, F::Owner) }
  else if (service == Notify) { ...r, variables: { ...r.variables, notify: value } }
  else if (service == VettingBackup) { ...r, variables: { ...r.variables, vettingBackup: value } }
  else if (service == VettingRetention) { ...r, variables: { ...r.variables, vettingRetention: value } }
  else if (service == CardService) { ...r, variables: { ...r.variables, cards: value } }
  else { ...r, variables: { ...r.variables, slopbot: value } }
pure def alwaysAdmittedRef(r: Release): bool = (r.configured or r.phase != Candidate) implies admissibleRef(r.environment, r.ref)
pure def alwaysConfiguredBeforeProgress(r: Release): bool = (r.phase != Candidate implies r.configured)
  and ((r.phase != Candidate and r.phase != Refused) implies r.artifactDigest > 0)
  and (r.configured implies r.source > 0 and r.source <= r.lock.head)
  and (not(r.configured) implies r.lock == freeLock)
pure def lawPullRequestsNeverPublish(environment: Environment, ref: RunRef, by: Actor): bool =
  (ref.kind == PullRequestRef or ref.kind == ForkHead or ref.kind == TagRef or ref.kind == LocalTree or ref.kind == ScheduledRef)
    implies not(canConfigure(initial, environment, ref, by))
pure def canSelectManualCoverage(r: Release, skipProofs: bool, skipBrowserTests: bool, skipTests: bool, by: Actor): bool =
  r.phase == Candidate and r.configured and r.manualRun and by == TrustedWorkflow and r.passed.length() == 0
    and not(r.skipProofs or r.skipBrowserTests or r.skipTests)
pure def selectManualCoverage(r: Release, skipProofs: bool, skipBrowserTests: bool, skipTests: bool, by: Actor): Release =
  { ...r, skipProofs: skipProofs, skipBrowserTests: skipBrowserTests, skipTests: skipTests }
pure def coverageRequest(r: Release): Coverage::Requests = {
  kind: if (r.manualRun) Coverage::ManualDispatch else Coverage::DeployingPush,
  target: if (r.environment == Production) Coverage::Main else Coverage::Development,
  skipProofs: r.skipProofs, skipBrowserTests: r.skipBrowserTests, skipTests: r.skipTests,
  resumeDiscussions: r.checkpointRun > 0, usePublishedData: r.dataKind == RetainedSnapshot, dataFromRun: r.restoredFrom > 0 }
pure def alwaysOptionsOnlyManual(r: Release): bool = (r.skipProofs or r.skipBrowserTests or r.skipTests) implies r.manualRun
pure def alwaysPublicationAnchored(r: Release): bool =
  (r.configured and r.environment == Production) implies (r.anchored or r.phase == Refused)
pure def sometimesUnanchoredRefused(r: Release): bool =
  r.phase == Refused and r.configured and r.environment == Production and not(r.anchored)
```

### Normal releases need verified registry and GitHub collections for this environment

The storage adapter supplies digests only after validating complete
collection, source counts, immutable identities and source-specific
timestamps. Operator decision, 21 December 2026: a release registry read that
meets a 5xx, a 429, a lost connection or a timeout is made again in place at
most four times, after 2, 10, 30 and 60 seconds, and any other refusal stops the
release at once. The release reads the registry with the operator key, and a
list marked `partial` stops it ([on Slop](../backend/listing.md#story-show-only-projects-that-pay)).
The registry snapshot it builds and scores with holds every project; the
`/data/project-registry.json` it publishes holds the public list and the records
of the rest. An explicit manual release of either environment may instead
retain the last verified snapshot its own environment published, with
original history, timestamps and record counts (`use_published_data`). A snapshot from another environment or
bootstrap data never qualifies. A manual production release with
`use_published_data` may instead name, with `data_from_run`, another run of
the canonical repository whose own fresh collection was superseded: the
producer must be a completed run of `.github/workflows/deploy.yml` on `main`
(head repository the canonical one, started by a push or manual dispatch),
whose commit is an ancestor of this release's, whose exact attempt has
exactly one successful "Prepare checked browser bundle" job with exactly one
successful "Generate live contribution data" step, and whose one unexpired
`slop-source-<head sha>` artifact, at most 2 GiB and at most six days old,
matches its GitHub sha256 digest. Its ledger and profiles retain their
generation time. The [retained-data age
check](../points/retainedFreshness.md) still refuses data older than
production serves. The extraction bounds (`data/leaderboard.json` at most
25 MiB, at most eight `data/leaderboard/<sha256>.part` of at most 8 MiB each,
`data/profiles.json` at most 8 MiB, each a regular non-empty file named once)
are the shell's. A successful fresh collector can preserve the raw leaderboard
SHA-256 as one optional 65-byte regular artifact entry,
`data/leaderboard-fresh.sha256`, for this recovery path. The builder checks
that digest against the exact reconstructed leaderboard before using any
first-time [out-of-window review credits](../points/journal.md). Only a
verified fresh producer receipt establishes that authority after restore.

```quint
pure def canCollectData(r: Release, environment: Environment, registryDigest: int, githubDigest: int, recordedAt: int): bool =
  r.phase == Candidate and r.configured and environment == r.environment and registryDigest > 0 and githubDigest > 0 and recordedAt > 0
    and r.dataKind == NoData and r.reusedPending == 0 and not(r.deadlineReached)
pure def collectData(r: Release, environment: Environment, registryDigest: int, githubDigest: int, recordedAt: int): Release =
  { ...r, dataKind: if (r.checkpointRun > 0) ResumedCollection else FreshCollection, registryDigest: registryDigest,
    githubDigest: githubDigest, dataEnvironment: environment, dataRecordedAt: recordedAt, snapshotDigest: 0, bootstrapData: false }
pure def canRetainSnapshot(r: Release, environment: Environment, digest: int, originalRecordedAt: int, bootstrap: bool): bool =
  r.phase == Candidate and r.configured and environment == r.environment and digest > 0 and originalRecordedAt > 0
    and r.manualRun and not(bootstrap)
    and r.dataKind == NoData and r.checkpointRun == 0 and not(r.deadlineReached)
pure def retainSnapshot(r: Release, environment: Environment, digest: int, originalRecordedAt: int, bootstrap: bool): Release =
  { ...r, dataKind: RetainedSnapshot, snapshotDigest: digest, dataEnvironment: environment, dataRecordedAt: originalRecordedAt,
    bootstrapData: bootstrap, registryDigest: 0, githubDigest: 0 }
import dailyCollection as DC from "./dailyCollection"
type Producer = { runId: int, otherRun: bool, deployRun: DC::FollowedRun, ancestor: bool, collected: bool,
  ageHours: int, digestMatches: bool, digest: int, generatedAt: int }
pure val producerMaxAgeHours = 144
pure def trustedProducer(producer: Producer): bool =
  producer.runId > 0 and producer.otherRun and DC::trustedMainRelease(producer.deployRun, canonicalRepository)
    and producer.deployRun.completed and producer.ancestor and producer.collected
    and producer.ageHours >= 0 and producer.ageHours <= producerMaxAgeHours and producer.digestMatches and producer.digest > 0 and producer.generatedAt > 0
pure def canRestoreCollection(r: Release, producer: Producer, by: Actor): bool =
  r.phase == Candidate and r.configured and by == TrustedWorkflow and r.manualRun and r.environment == Production
    and r.dataKind == NoData and r.checkpointRun == 0 and not(r.deadlineReached) and trustedProducer(producer)
pure def restoreCollection(r: Release, producer: Producer, by: Actor): Release =
  { ...r, dataKind: RetainedSnapshot, snapshotDigest: producer.digest, dataEnvironment: Production,
    dataRecordedAt: producer.generatedAt, bootstrapData: false, registryDigest: 0, githubDigest: 0, restoredFrom: producer.runId }
pure def alwaysRestoredOnlyManualProduction(r: Release): bool =
  r.restoredFrom >= 0 and (r.restoredFrom > 0 implies r.configured and r.manualRun and r.environment == Production
    and r.dataKind == RetainedSnapshot)
pure def sometimesRestoredCollectionPublished(r: Release): bool = published(r) and r.restoredFrom > 0
pure def validData(r: Release): bool = r.dataEnvironment == r.environment and r.dataRecordedAt > 0 and not(r.deadlineReached)
  and (if (r.dataKind == FreshCollection) r.registryDigest > 0 and r.githubDigest > 0 and r.checkpointRun == 0
    else if (r.dataKind == ResumedCollection) r.registryDigest > 0 and r.githubDigest > 0 and r.checkpointRun > 0
      and r.reusedPending == 0 and r.manualRun and r.environment == Production
    else r.dataKind == RetainedSnapshot and r.snapshotDigest > 0 and r.manualRun
      and not(r.bootstrapData) and r.checkpointRun == 0)
pure def stepPreservesDataTimestamps(before: Release, via: str, after: Release): bool =
  (via != "collectData" and via != "retainSnapshot" and via != "restoreCollection") implies before.dataRecordedAt == after.dataRecordedAt
pure def alwaysRetainedOnlyManual(r: Release): bool =
  r.dataKind == RetainedSnapshot implies r.manualRun and r.checkpointRun == 0
```

### A fresh manual main release may resume discussion reads only through live revalidation

The `discussion_resume_run` option loads the public PR discussion checkpoint
of one completed `deploy.yml` attempt on `main`, started by a push or manual
dispatch, at most 48 hours old. Only a manual production run that does not
retain a published snapshot may select it, and selecting it excludes
`use_published_data`. Every reused response is revalidated against live
GitHub before collection completes: a match keeps the response, a mismatch
discards it for a fresh live read. The registry sync, census, scoring inputs
and every release check still run. A collection that stops at its checkpoint
deadline leaves no valid data, so it cannot publish.

```quint
type CheckpointAttempt = { runId: int, branch: str, event: RefKind, workflow: str, completed: bool, ageHours: int, responses: int }
pure val checkpointMaxAgeHours = 48
pure def trustedCheckpoint(attempt: CheckpointAttempt): bool =
  attempt.runId > 0 and attempt.branch == "main" and (attempt.event == BranchPush or attempt.event == WorkflowDispatch)
    and attempt.workflow == ".github/workflows/deploy.yml" and attempt.completed
    and attempt.ageHours >= 0 and attempt.ageHours <= checkpointMaxAgeHours and attempt.responses >= 0
pure def canResumeDiscussions(r: Release, attempt: CheckpointAttempt, by: Actor): bool =
  r.phase == Candidate and r.configured and by == TrustedWorkflow and r.manualRun and r.environment == Production
    and r.dataKind == NoData and r.checkpointRun == 0 and not(r.deadlineReached) and trustedCheckpoint(attempt)
pure def resumeDiscussions(r: Release, attempt: CheckpointAttempt, by: Actor): Release =
  { ...r, checkpointRun: attempt.runId, reusedPending: attempt.responses }
pure def canRevalidate(r: Release, matchesLive: bool, by: Actor): bool =
  r.phase == Candidate and by == TrustedWorkflow and r.checkpointRun > 0 and r.reusedPending > 0 and not(r.deadlineReached)
pure def revalidate(r: Release, matchesLive: bool, by: Actor): Release =
  { ...r, reusedPending: r.reusedPending - 1, revalidated: if (matchesLive) r.revalidated + 1 else r.revalidated }
pure def canReachDeadline(r: Release, by: Actor): bool =
  r.phase == Candidate and r.configured and by == TrustedWorkflow and r.dataKind == NoData and not(r.deadlineReached)
pure def reachDeadline(r: Release, by: Actor): Release = { ...r, deadlineReached: true }
pure def alwaysResumeOnlyManualProduction(r: Release): bool =
  r.checkpointRun > 0 implies r.manualRun and r.environment == Production and r.dataKind != RetainedSnapshot
pure def alwaysUnrevalidatedNeverCollected(r: Release): bool =
  (r.dataKind != NoData implies r.reusedPending == 0) and r.reusedPending >= 0 and r.revalidated >= 0
    and (r.checkpointRun == 0 implies r.reusedPending == 0 and r.revalidated == 0)
pure def alwaysDeadlineNeverPublishes(r: Release): bool =
  r.deadlineReached implies r.dataKind == NoData and not(validData(r))
    and (r.phase == Candidate or r.phase == Built or r.phase == Refused)
pure def published(r: Release): bool = r.phase == PublicationUncertain or r.phase == Published or r.phase == Verified
pure def sometimesResumedPublished(r: Release): bool = published(r) and r.dataKind == ResumedCollection
pure def sometimesRevalidatedReuse(r: Release): bool = r.dataKind == ResumedCollection and r.revalidated > 0
pure def sometimesDeadlineStopped(r: Release): bool = r.deadlineReached and r.phase == Built
```

### Every required check binds the same source and built artifact

The artifact is built from the run's source before any gate is recorded, and
each gate receipt names that source and artifact. The workflow records the
verified receipts of one quality job together. Passed quality cannot be
inferred from a deployment, a prior revision or an absent result. A receipt
is recorded only for a lane the run's [coverage](./releaseCoverage.md)
selects, so a run never holds a receipt for a lane it omitted. A proof
omission records no model or proof result. Browser smoke records no full
browser pass, and a full browser run no smoke pass. A manual release that
omits its tests (operator decision, 29 November 2026) records no type, unit,
isolation, identity or browser result. Both inventory receipts are always
required.

If `pnpm audit --prod` fails during preparation, a fresh `main` collection
or a `main` data-only run may still collect or publish data. The job warns
and sets `advisories` to `known`, which prevents the production deploy job
from running. A retained-data code release and a `develop` preparation
still stop on failure (operator decision, 1 December 2026). A profiles-only
refresh skips preparation and its audit. The production deploy job has 60
minutes (90 for a Solana RPC rotation), the data-only publish job 75 and
the profiles-only refresh job 90 (operator decision, 2 December 2026).

```quint
pure def canBuild(r: Release, artifactDigest: int): bool = r.phase == Candidate and r.configured and artifactDigest > 0
pure def build(r: Release, artifactDigest: int): Release = { ...r, phase: Built, artifactDigest: artifactDigest }
pure def laneSelected(r: Release, gate: QualityGate): bool =
  val lanes = Coverage::coverage(coverageRequest(r))
  if (gate == Models) lanes.stateModels
  else if (gate == Proofs) lanes.staticProofs
  else if (gate == Browser) lanes.browserComplete
  else if (gate == BrowserSmoke) lanes.browserSmoke
  else if (gate == ModelInventory or gate == ProofInventory) true
  else lanes.codeTests
pure def canRecordGates(r: Release, gates: Set[QualityGate], source: int, artifactDigest: int): bool =
  r.phase == Built and source == r.source and artifactDigest == r.artifactDigest and gates.size() > 0
    and gates.forall(g => laneSelected(r, g))
pure def recordGates(r: Release, gates: Set[QualityGate], source: int, artifactDigest: int): Release =
  { ...r, passed: r.passed.concat(allGates.select(g => gates.contains(g)).listMap(g => { gate: g, source: source, artifact: artifactDigest })) }
pure val allGates: List[QualityGate] = List(Types, Models, Proofs, ModelInventory, ProofInventory, Unit, Browser, BrowserSmoke, Isolation, Identity)
pure def hasGate(r: Release, gate: QualityGate): bool = r.passed.some(p => p.gate == gate and p.source == r.source and p.artifact == r.artifactDigest)
pure def allGatesPassed(r: Release): bool =
  Coverage::releaseReceiptsPass(coverageRequest(r), {
    codeTests: hasGate(r, Types) and hasGate(r, Unit) and hasGate(r, Isolation) and hasGate(r, Identity),
    modelInventory: hasGate(r, ModelInventory), proofInventory: hasGate(r, ProofInventory),
    stateModels: hasGate(r, Models), staticProofs: hasGate(r, Proofs),
    browserSmoke: hasGate(r, BrowserSmoke), browserComplete: hasGate(r, Browser) })
pure def canCheck(r: Release): bool = r.phase == Built and validData(r) and allGatesPassed(r)
pure def check(r: Release): Release = { ...r, phase: Checked, checkedSource: r.source }
pure def alwaysGatesBindArtifact(r: Release): bool = r.passed.every(p => p.source == r.source and p.artifact == r.artifactDigest)
  and (r.phase == Candidate implies r.passed == List() and r.services == List())
pure def alwaysOmittedLaneUnrecorded(r: Release): bool = r.passed.every(p => laneSelected(r, p.gate))
pure def alwaysCheckedComplete(r: Release): bool =
  (r.phase != Candidate and r.phase != Built and r.phase != Refused) implies
    r.checkedSource == r.source and r.artifactDigest > 0 and validData(r) and allGatesPassed(r) and admissibleRef(r.environment, r.ref)
```

## Story: Publish under the shared environment lock only while the tested source may still be deployed

### One holder at a time: a release run or another workflow that writes the environment's data

GitHub's concurrency group is the lock. In production, `slop-production` is
shared by every release run and by the October rewards import, the reviewed
historical Points import, the private payout packet and the implementation
corrections apply job, each of which writes production D1 data. In staging,
`slop-staging` is shared by every release run and by the vetting sandbox
qualification. A run takes the lock only while no workflow holds it, and
every holder releases it in each terminal state, success or failure. The
monthly allocation workflow uses its own `slop-monthly-allocations-<ref>`
group and is outside this lock. The hourly health jobs never take it
([intake health](./intakeHealth.md)).

```quint
pure def lockWorkflow(environment: Environment, workflow: Workflow): bool =
  if (environment == Production) workflow == OctoberRewardsWorkflow or workflow == HistoricalPointsWorkflow
    or workflow == PayoutPacketWorkflow or workflow == CorrectionsWorkflow
  else workflow == SandboxQualificationWorkflow
pure def canWorkflowTakeLock(r: Release, workflow: Workflow, by: Actor): bool =
  r.configured and by == TrustedWorkflow and r.lock.holder == NoWorkflow and lockWorkflow(r.environment, workflow)
pure def workflowTakeLock(r: Release, workflow: Workflow, by: Actor): Release =
  { ...r, lock: { ...r.lock, holder: workflow, holderRun: 0 } }
pure def canWorkflowFinish(r: Release, workflow: Workflow, by: Actor): bool =
  by == TrustedWorkflow and workflow != NoWorkflow and workflow != ReleaseWorkflow and r.lock.holder == workflow
pure def workflowFinish(r: Release, workflow: Workflow, by: Actor): Release =
  { ...r, lock: { ...r.lock, holder: NoWorkflow, otherHolds: r.lock.otherHolds + 1 } }
pure def canRivalStart(r: Release): bool = r.configured
pure def rivalStart(r: Release): Release =
  { ...r, lock: { ...r.lock, waiting: r.lock.waiting.append(r.lock.nextRival), nextRival: r.lock.nextRival + 1 } }
pure def canRivalTakeLock(r: Release, rival: int): bool = r.lock.holder == NoWorkflow and r.lock.waiting.includes(rival)
pure def rivalTakeLock(r: Release, rival: int): Release =
  { ...r, lock: { ...r.lock, holder: ReleaseWorkflow, holderRun: rival, waiting: r.lock.waiting.select(w => w != rival) } }
pure def alwaysOneLockHolder(r: Release): bool =
  ((r.lock.holder == ReleaseWorkflow) iff (r.lock.holderRun > 0)) and r.lock.holderRun < r.lock.nextRival and r.lock.nextRival > selfRun
    and (r.lock.holder != NoWorkflow and r.lock.holder != ReleaseWorkflow implies lockWorkflow(r.environment, r.lock.holder))
    and r.lock.waiting.every(w => w > selfRun and w < r.lock.nextRival and w != r.lock.holderRun)
    and r.lock.otherHolds >= 0 and r.lock.rivalsPublished >= 0
    and (not(r.configured) implies not(r.skipProofs or r.skipBrowserTests or r.skipTests) and not(r.manualRun))
pure def alwaysExclusiveWhilePublishing(r: Release): bool =
  (r.phase == Publishing or r.phase == PublicationUncertain) implies lockHeld(r) and r.services.length() > 0
pure def stepLockTakenOnlyWhenFree(before: Release, after: Release): bool =
  (after.lock.holder != NoWorkflow and (after.lock.holder != before.lock.holder or after.lock.holderRun != before.lock.holderRun))
    implies before.lock.holder == NoWorkflow
pure def sometimesWaitedBehindWorkflow(r: Release): bool = lockHeld(r) and r.lock.otherHolds > 0
pure def sometimesWaitedBehindRival(r: Release): bool = lockHeld(r) and r.lock.rivalsPublished > 0
```

### Production publishes only the current main head; staging publishes a checked ancestor and never rolls back

Under the lock, immediately before publication, the run compares the live
branch head with its tested source through the branch's lineage. Production
keeps main equivalence: a newer fast-forward owns publication, and this run
stops without publishing as superseded. Production checks the live head
again once every enabled Worker and service is published, before the static
site: a changed head there is a partial publication failure, never a
superseded no-op: "Partial publication: Worker/services from <sha> were
published, but main changed to <head>. Pages was not published". Between the
first service and that check production does not stop for a moved head.
Staging may publish a checked
ancestor of a newer `develop` tip, but refuses when any release attempt
recorded in staging's deployment history is not an ancestor of, or equal to,
its source: a newer attempted revision owns publication, and a failed
attempt counts because it may already have changed a Worker or the database.
Deployment records created by the vetting controller and the
qualification workflows, along with retired pre-cutover `development` and
`staging` records, are not release attempts and are ignored. A head
whose lineage no longer contains the tested source fails closed. So a
staging deployment never moves to a revision that is not a descendant of the
one deployed before it.

```quint
pure def ancestorOrEqual(r: Release, earlier: int, later: int): bool =
  earlier > 0 and earlier <= later and not(r.lock.roots.some(x => earlier < x and x <= later))
pure def noRollback(r: Release, revision: int): bool = r.lock.attempted.every(d => ancestorOrEqual(r, d, revision))
pure def mayPublishSource(r: Release): bool =
  if (r.environment == Production) liveHead(r) == r.checkedSource
  else r.lock.lineage.includes(r.checkedSource) and noRollback(r, r.checkedSource)
pure def recordedAttempts(r: Release, revision: int): List[int] =
  if (r.environment == Staging) r.lock.attempted.append(revision) else r.lock.attempted
pure def canRivalFinish(r: Release, rival: int): bool = rival > selfRun and r.lock.holder == ReleaseWorkflow and r.lock.holderRun == rival
pure def rivalFinish(r: Release, rival: int): Release =
  if (r.environment == Production or noRollback(r, r.lock.head))
    { ...r, lock: { ...r.lock, holder: NoWorkflow, holderRun: 0, rivalsPublished: r.lock.rivalsPublished + 1,
      attempted: recordedAttempts(r, r.lock.head), deployed: r.lock.head } }
  else { ...r, lock: { ...r.lock, holder: NoWorkflow, holderRun: 0 } }
pure def canRecordNonReleaseDeployment(r: Release, by: Actor): bool = r.configured and r.environment == Staging and by == TrustedWorkflow
pure def recordNonReleaseDeployment(r: Release, by: Actor): Release = { ...r, lock: { ...r.lock, ignored: r.lock.ignored.append(r.lock.head) } }
pure def canAdvanceBranch(r: Release): bool = r.configured
pure def advanceBranch(r: Release): Release =
  { ...r, lock: { ...r.lock, head: r.lock.nextHead, lineage: r.lock.lineage.append(r.lock.nextHead), nextHead: r.lock.nextHead + 1 } }
pure def canRewriteBranch(r: Release): bool = r.configured
pure def rewriteBranch(r: Release): Release =
  { ...r, lock: { ...r.lock, head: r.lock.nextHead, lineage: List(r.lock.nextHead), roots: r.lock.roots.append(r.lock.nextHead),
    nextHead: r.lock.nextHead + 1 } }
pure def released(r: Release): PublicationLock = if (lockHeld(r)) { ...r.lock, holder: NoWorkflow, holderRun: 0 } else r.lock
pure def canAcquireLock(r: Release): bool = r.phase == Checked and r.configured and r.lock.holder == NoWorkflow
pure def acquireLock(r: Release): Release = { ...r, lock: { ...r.lock, holder: ReleaseWorkflow, holderRun: selfRun } }
pure def noServicePublished(r: Release): bool = r.services.every(s => s.phase != ServiceBound)
pure def canSupersede(r: Release): bool =
  (r.phase == Checked or (r.phase == Publishing and (r.environment == Staging or noServicePublished(r)))) and lockHeld(r)
  and r.lock.lineage.includes(r.checkedSource) and not(mayPublishSource(r))
pure def supersede(r: Release): Release = { ...r, phase: Superseded, lock: released(r) }
pure def canRefuseRewrite(r: Release): bool =
  (r.phase == Checked or r.phase == Built or r.phase == Candidate
    or (r.phase == Publishing and (r.environment == Staging or noServicePublished(r))))
    and r.configured and not(headAhead(r))
pure def canFailMovedHead(r: Release): bool =
  r.phase == Publishing and lockHeld(r) and r.environment == Production and servicesDone(r) and not(mayPublishSource(r))
pure def failMovedHead(r: Release): Release = { ...r, phase: PartiallyPublished, lock: released(r) }
pure def refuseRewrite(r: Release): Release = { ...r, phase: Refused, lock: released(r) }
pure def alwaysLineage(r: Release): bool =
  r.lock.lineage.length() > 0 and r.lock.lineage.nthOr(r.lock.lineage.length() - 1, 0) == r.lock.head
    and r.lock.head < r.lock.nextHead and r.lock.lineage.every(h => h > 0 and h <= r.lock.head)
    and r.lock.roots.every(x => x > 0 and x < r.lock.nextHead)
    and r.lock.attempted.every(d => d > 0 and d < r.lock.nextHead) and r.lock.deployed >= 0 and r.lock.deployed < r.lock.nextHead
    and (r.environment == Production implies r.lock.attempted == List())
    and ((r.environment == Staging and r.lock.deployed > 0) implies r.lock.attempted.includes(r.lock.deployed))
    and ((r.environment == Staging and (r.phase == Publishing or r.phase == PublicationUncertain)) implies
      r.lock.attempted.includes(r.checkedSource) and noRollback(r, r.checkedSource))
pure def stepStagingNeverRollsBack(before: Release, after: Release): bool =
  (after.environment == Staging and after.lock.deployed != before.lock.deployed) implies
    (before.lock.deployed == 0 or ancestorOrEqual(after, before.lock.deployed, after.lock.deployed))
pure def sometimesSuperseded(r: Release): bool = r.phase == Superseded
pure def sometimesRewriteRefused(r: Release): bool = r.phase == Refused
pure def sometimesPartialAfterMovedHead(r: Release): bool =
  r.phase == PartiallyPublished and not(noServicePublished(r)) and r.services.every(s => s.phase != ServiceFailed)
pure def sometimesStagingAncestorPublished(r: Release): bool =
  r.environment == Staging and published(r) and liveHead(r) != r.checkedSource
pure def sometimesStagingRollbackRefused(r: Release): bool =
  r.environment == Staging and r.phase == Superseded and r.lock.deployed > r.checkedSource
pure def sometimesNonReleaseRecordIgnored(r: Release): bool =
  r.environment == Staging and r.lock.ignored.length() > 0 and r.phase == Publishing
```

### Workers publish before the static site, each only when its own release variable is enabled

The owner sets each repository release variable; the run reads them once
when publication begins. A disabled or inapplicable service is skipped and
its deployed version is unchanged. Production publishes the fee converter
only under `SLOP_FEE_CONVERTER_RELEASE`, Slopbot only with the notification
Worker, retention only with backups, and always publishes the vetting
sandbox, the identity Worker, the payment attesters, the referral service
and, after it, the submission-fee Worker, which has no release variable.
Staging always publishes the vetting sandbox, the staging
repository-access Worker, the identity Worker, its test attesters and its
dry-run fee converter, never Slopbot, the referral service or the
submission-fee Worker. Before it publishes, the run creates its
environment's [blog media](../backend/blog.md) bucket (`slop-blog-media`, or
`slop-staging-blog-media` on staging) if the provider has none by that name.
An enabled service uploads a version tagged with the tested source, deploys it to all
traffic and reads back that exact tag; while the provider does not know the
uploaded version yet, the run asks again for up to half a minute; `publishService` records the
read-back of the tested source's tag on the version serving all traffic.
The fee converter is published through the runtime's own guard: its
reviewed configuration passes the preflight, carries the tested source, and
advances the runtime's published source. A failed service publication
leaves the release partially published: earlier services stay published,
nothing is rolled back, the static site is not published, and the lock is
released without a publication. Beginning publication creates the
environment's deployment record of the tested source. That the referral
service keeps its reviewed `Off` mode is the [referral
publication](../settlement/referralPublication.md) machine's rule.
The [card service](../cards/charges.md) publishes in production only while its
own release variable and the notice Worker's are enabled. The release first
checks that it has no public address, and never creates it: like any Worker
published by version, it has to exist before the variable is turned on. Both
of its Stripe secrets are optional, so a release succeeds with neither while
its card mode is off. The site's `SLOP_CARDS` binding is added only by a
production release that published the card service in the same run, and a
reviewed Pages configuration that names it is refused, so the site never needs
that Worker to exist.
Production publishes, with the payment attesters, the prize attester and
the prize split signer of each mainnet that has a reviewed configuration for
them. Each takes as pins only the prize vaults that the registry snapshot
records for its network under a reviewed prize factory, or on Solana mainnet
under a reviewed prize program, and runs with no pins, no schedule and
optional secrets until there is one; it is published only once it exists and
is never created by the release. The release refuses a prize vault whose
identity authority is also an escrow identity authority on the same network,
and a split signer that is either identity authority; on Solana it refuses a
reviewed prize program whose identity authority or split signer is also its
registrar or fee recipient. An escrow attester never takes a prize pin, and
the site is bound to the Solana prize attester only once that attester runs
with pins.

The production Solana mainnet escrow attester alone may declare one optional
secret, `SOLANA_RECOVERY_RPC_URL`. It lets the signer check an older signed
request with a second operator. Without it the release can proceed and
those requests stay on hold. The plan still requires every primary RPC and
signing secret. No other escrow attester can declare optional secrets.

```quint
pure def escrowOptionalSecretsAllowed(environment: Environment, network: str, solana: bool, names: List[str]): bool =
  names == List() or (environment == Production and solana and network == "solana-mainnet"
    and names == List("SOLANA_RECOVERY_RPC_URL"))
pure def lawEscrowRecoveryOnlyOnProductionSolana(environment: Environment, network: str, solana: bool, names: List[str]): bool =
  (escrowOptionalSecretsAllowed(environment, network, solana, names) and names.length() > 0)
    implies environment == Production and solana and network == "solana-mainnet"
      and names.length() == 1 and names.includes("SOLANA_RECOVERY_RPC_URL")
pure def feeVariable(r: Release): bool = r.environment == Staging or r.fee.variableEnabled
pure def row(service: Service, on: bool): ServiceRow =
  { service: service, enabled: on, phase: if (on) ServicePending else ServiceSkipped }
pure def serviceRows(r: Release): List[ServiceRow] = List(
  row(FeeConverter, feeVariable(r)),
  row(Notify, r.variables.notify),
  row(VettingBackup, r.variables.vettingBackup),
  row(VettingRetention, r.variables.vettingRetention and r.variables.vettingBackup),
  row(Slopbot, r.environment == Production and r.variables.slopbot and r.variables.notify),
  row(PaymentAttesters, true),
  row(IdentityWorker, true),
  row(VettingSandbox, true),
  row(Referral, r.environment == Production),
  row(RepositoryAccess, r.environment == Staging),
  row(SubmissionFee, r.environment == Production),
  row(CardService, r.environment == Production and r.variables.cards and r.variables.notify))
pure def serviceAt(r: Release, service: Service): ServiceRow =
  r.services.foldl({ service: service, enabled: false, phase: ServiceSkipped }, (found, s) => if (s.service == service) s else found)
pure def setService(r: Release, service: Service, phase: ServicePhase): List[ServiceRow] =
  r.services.listMap(s => if (s.service == service and s.phase == ServicePending) { ...s, phase: phase } else s)
pure def canBeginPublication(r: Release, versions: FeeVersions): bool =
  r.phase == Checked and lockHeld(r) and mayPublishSource(r) and validData(r)
    and ((r.environment == Production and r.fee.variableEnabled) implies inheritsRotation(versions))
pure def beginPublication(r: Release, versions: FeeVersions): Release =
  { ...r, phase: Publishing, services: serviceRows(r), attempt: r.attempt + 1,
    lock: { ...r.lock, attempted: recordedAttempts(r, r.checkedSource) } }
pure def canPublishService(r: Release, service: Service, feeConfig: F::WorkerConfig, taggedSource: int,
  versions: FeeVersions, submissionFeeConfig: SubmissionFeeConfig): bool =
  r.phase == Publishing and lockHeld(r) and serviceAt(r, service).phase == ServicePending and taggedSource == r.source
    and (service == FeeConverter implies F::canPublish(r.fee, feeConfig, F::ReleaseWorkflow) and feeConfig.source == r.source)
    and ((service == FeeConverter and r.environment == Production) implies inheritsRotation(versions))
    and (service == SubmissionFee implies submissionFeePublishable(submissionFeeConfig)
      and (serviceAt(r, Referral).phase == ServiceBound or serviceAt(r, Referral).phase == ServiceSkipped))
pure def publishService(r: Release, service: Service, feeConfig: F::WorkerConfig, taggedSource: int,
  versions: FeeVersions, submissionFeeConfig: SubmissionFeeConfig): Release =
  { ...r, services: setService(r, service, ServiceBound),
    fee: if (service == FeeConverter) F::publish(r.fee, feeConfig, F::ReleaseWorkflow) else r.fee,
    feeRotation: if (service == FeeConverter and r.environment == Production) inheritedRotation(versions) else r.feeRotation }
pure def canFailService(r: Release, service: Service): bool =
  r.phase == Publishing and lockHeld(r) and serviceAt(r, service).phase == ServicePending
pure def failService(r: Release, service: Service): Release =
  { ...r, phase: PartiallyPublished, services: setService(r, service, ServiceFailed), lock: released(r) }
pure def servicesDone(r: Release): bool = r.services.length() > 0
  and r.services.every(s => s.phase == ServiceBound or s.phase == ServiceSkipped)
pure def alwaysSkippedServicesDisabled(r: Release): bool = r.services.every(s => (s.phase == ServiceSkipped) iff not(s.enabled))
pure def alwaysFeeConverterBoundToSource(r: Release): bool =
  (serviceAt(r, FeeConverter).phase == ServiceBound implies r.fee.published and r.fee.source == r.source)
    and (r.fee.published implies r.fee.source <= r.source)
    and F::alwaysPublishedPassedPreflight(r.fee) and F::alwaysStagingNeverSigns(r.fee) and F::alwaysUnpublishedInert(r.fee)
    and (not(r.configured) implies not(r.fee.published) and r.fee.environment == F::Production)
    and (r.configured implies (r.fee.environment == F::Staging iff r.environment == Staging))
pure def alwaysEnvironmentServices(r: Release): bool =
  (r.environment == Staging implies serviceAt(r, Slopbot).phase == ServiceSkipped and serviceAt(r, Referral).phase == ServiceSkipped)
    and (r.environment == Production implies serviceAt(r, RepositoryAccess).phase == ServiceSkipped)
    and (r.environment == Staging implies serviceAt(r, SubmissionFee).phase == ServiceSkipped)
    and (r.environment == Staging implies serviceAt(r, CardService).phase == ServiceSkipped)
pure def sometimesFeeConverterBound(r: Release): bool = serviceAt(r, FeeConverter).phase == ServiceBound and r.environment == Production
pure def sometimesStagingDryRunBound(r: Release): bool = serviceAt(r, FeeConverter).phase == ServiceBound and r.environment == Staging
pure def sometimesFeeConverterSkipped(r: Release): bool = r.phase == Verified and serviceAt(r, FeeConverter).phase == ServiceSkipped
pure def sometimesPartial(r: Release): bool = r.phase == PartiallyPublished
```

### The submission-fee Worker publishes only its reviewed private configuration, and live mode only with every contract and the resolver key

Before its tagged deploy the release reads the reviewed
`workers/submission-fee/wrangler.toml` and refuses unless the Worker is
named `slop-submission-fee`, has no `workers.dev` address, no preview URLs
and no routes, exactly the two crons `*/5 * * * *` (deposits) and
`7 * * * *` (rates), and one D1 binding `SUBMISSION_FEE_DB` to the
production `slop-private` database; no resolver key or keyed endpoint name
(EVM or Solana, including `RPC_URL_SUBMISSION_FEE_SOLANA` and
`SUBMISSION_FEE_SOLANA_RESOLVER_SEED`) may appear among its plain variables.
Its settings must parse completely
(as `dry_run` when the mode is `off`, which reads no chain and loads no key),
and its mode must be `off` or the mode they parse to; anything else, which
`FeeUnknown` stands for, is refused. When the reviewed Slopbot configuration is
checked beside it, Slopbot's `SUBMISSION_FEE_MODE === "live"` must match the
published submission-fee terms' `switchedOn` flag. The Solana ledger has its own
switch (`SUBMISSION_FEE_SOLANA_MODE`): `live` must match the published Solana
switch, and any Solana mode other than `off` requires valid lamport limits, the
published Solana program ID and start slot, and `RPC_URL_SUBMISSION_FEE_SOLANA`
(plus `SUBMISSION_FEE_SOLANA_RESOLVER_SEED` in `live` mode). A release that
fails the Slopbot match, the Solana switch match or any Solana requirement is
also read as `FeeUnknown` and refused, like settings that do not parse. Live mode also
needs a contract address and a start block for every
network of the published terms, and a Worker secret inventory, read by name
only, that holds `SUBMISSION_FEE_RESOLVER_KEY` and nothing beyond it, the
two optional keyed EVM endpoints and the two optional Solana secrets. `dry_run` and `off` need neither key nor
contracts. Binding the optional endpoints from `PAYMENT_RPC_URLS` before the
deploy, the tagged deploy and the active-tag readback are the shell's, as for
every service; a refusal fails the service and leaves the release partially
published.

```quint
type FeeMode = FeeOff | FeeDryRun | FeeLive | FeeUnknown
type SubmissionFeeConfig = { named: bool, workersDev: bool, previewUrls: bool, routes: int, crons: List[str],
  privateDatabase: bool, secretInVars: bool, mode: FeeMode, contractsRecorded: bool, startBlocksRecorded: bool,
  resolverKeyHeld: bool, extraSecrets: bool }
pure val submissionFeeDepositCron = "*/5 * * * *"
pure val submissionFeeRateCron = "7 * * * *"
pure def submissionFeePublishable(c: SubmissionFeeConfig): bool =
  c.named and not(c.workersDev) and not(c.previewUrls) and c.routes == 0
    and c.crons.length() == 2 and c.crons.includes(submissionFeeDepositCron) and c.crons.includes(submissionFeeRateCron)
    and c.privateDatabase and not(c.secretInVars) and c.mode != FeeUnknown
    and (c.mode == FeeLive implies c.contractsRecorded and c.startBlocksRecorded and c.resolverKeyHeld and not(c.extraSecrets))
pure def lawSubmissionFeeLiveNeedsResolverKey(submissionFeeConfig: SubmissionFeeConfig): bool =
  (submissionFeeConfig.mode == FeeLive and not(submissionFeeConfig.resolverKeyHeld))
    implies not(submissionFeePublishable(submissionFeeConfig))
pure def lawSubmissionFeeDryRunNeedsNoKey(submissionFeeConfig: SubmissionFeeConfig): bool =
  val dry = { ...submissionFeeConfig, mode: FeeDryRun }
  submissionFeePublishable(dry) iff submissionFeePublishable({ ...dry, contractsRecorded: false,
    startBlocksRecorded: false, resolverKeyHeld: false, extraSecrets: true })
pure def sometimesSubmissionFeeBound(r: Release): bool =
  serviceAt(r, SubmissionFee).phase == ServiceBound and r.environment == Production
```

### Slopbot, the card service and the site release with one card mode and one list of repositories

Slopbot asks for a card and confirms a rejection, and the
[card service](../cards/charges.md) opens the card page and takes the money.
If one ran ahead of the other, people would be asked for a card that cannot be
saved, or charged for work nobody is reviewing. The site turns the gate on for
a maintainer, so it reads the same two settings. So before it publishes
anything, the release compares `CARD_MODE` and `CARD_PILOT_REPOSITORIES` in the
reviewed production settings of all three. The mode has to be one of `off`,
`record`, `test`, `live` and `paused`, and the same in each, and the lists have
to name the same repositories in any order. An absent mode reads `off` and an
absent list reads empty. Otherwise the release stops with nothing published.

```quint
type CardsRelease = { knownMode: bool, sameMode: bool, sameRepositories: bool }
pure def cardsPublishable(cards: CardsRelease): bool = cards.knownMode and cards.sameMode and cards.sameRepositories
pure def lawCardSettingsNeverDisagree(cards: CardsRelease): bool =
  (not(cards.sameMode) or not(cards.sameRepositories)) implies not(cardsPublishable(cards))
pure val cardsValues = tuples(Set(true, false), Set(true, false), Set(true, false)).map(t =>
  { knownMode: t._1, sameMode: t._2, sameRepositories: t._3 })
```

### Paid human checks publish one mode across Slopbot, the site and the resolver, and only off until the tier's contract is published

PRD section 5, "Paid human checks" (owner decision, 11 December 2026):
`HUMAN_CHECKS_MODE` is `off`, `dry_run` or `live` and is `off` in production,
and on staging unless a Base Sepolia test deployment is recorded. Before
publishing Slopbot, the release reads the mode of the reviewed Slopbot, site
and, where the environment has one, submission-fee configurations; an absent
value reads `off`, any other unknown value is `ChecksUnknown`. It refuses
unless all three agree, so the browser routes, the indexer and the resolver
never disagree. A mode other than `off` needs the environment's published
human-check terms to name a deployed contract (production reads the Base
terms, staging the Base Sepolia terms). The submission-fee Worker in `live`
also needs `HUMAN_CHECK_RESOLVER_KEY` in its secret inventory, read by name
only, and neither that key nor `HUMAN_CHECKS_RPC_URL` may appear among its
plain variables. Whenever the environment's terms name a deployed contract,
whatever the mode, the release reads it at a finalized block through the
release's own `HUMAN_CHECKS_RPC_URL` and refuses unless its `token()`,
`feeWallet()`, `resolver()` and runtime code hash equal the terms (the code
hash is the reviewed deployment record's), its deposits are paused unless
the mode is `live`, and its resolver differs from the `resolver()` of the
submission-fee deposit contract on the same chain where the terms name one,
so one key never holds both resolver powers; the terms already keep the resolver apart from both fee
wallets. An unreadable contract refuses. A refusal fails the service and
leaves the release partially published. The local default is `off`.

```quint
import humanChecks as HC from "../slopbot/humanChecks"
type ChecksMode = ChecksOff | ChecksDryRun | ChecksLive | ChecksUnknown
type HumanChecksRelease = { slopbot: ChecksMode, site: ChecksMode, resolver: ChecksMode, resolverChecked: bool,
  contractPublished: bool, resolverKeyHeld: bool, secretInVars: bool, chainAgrees: bool }
type ChecksChainRead = { read: bool, facts: HC::ContractFacts, submissionResolver: str }
pure def checksTerms(environment: Environment): HC::CheckTerms =
  if (environment == Production) HC::baseMainnetTerms else HC::baseSepoliaTerms
pure def checksContractPublished(environment: Environment): bool = HC::deployedTerms(checksTerms(environment))
pure def checksModeOfRelease(checksMode: ChecksMode): HC::HumanChecksMode =
  if (checksMode == ChecksLive) HC::ModeLive else if (checksMode == ChecksDryRun) HC::ModeDryRun else HC::ModeOff
pure def checksChainAgrees(environment: Environment, checksMode: ChecksMode, chain: ChecksChainRead): bool =
  not(checksContractPublished(environment))
    or (chain.read and checksMode != ChecksUnknown
      and HC::releaseContractAgrees(checksModeOfRelease(checksMode), checksTerms(environment), chain.facts)
      and chain.facts.resolver != chain.submissionResolver)
pure def humanChecksPublishable(h: HumanChecksRelease): bool =
  h.slopbot != ChecksUnknown and h.site == h.slopbot and (h.resolverChecked implies h.resolver == h.slopbot)
    and not(h.secretInVars) and (h.slopbot != ChecksOff implies h.contractPublished)
    and ((h.resolverChecked and h.resolver == ChecksLive) implies h.resolverKeyHeld) and h.chainAgrees
pure def lawHumanChecksModesAgree(h: HumanChecksRelease): bool =
  humanChecksPublishable(h) implies (h.site == h.slopbot and (h.resolverChecked implies h.resolver == h.slopbot))
pure def lawUnpublishedContractKeepsChecksOff(h: HumanChecksRelease): bool =
  (not(h.contractPublished) and humanChecksPublishable(h)) implies h.slopbot == ChecksOff
pure def lawLiveResolverNeedsItsKey(h: HumanChecksRelease): bool =
  (h.resolverChecked and h.resolver == ChecksLive and not(h.resolverKeyHeld)) implies not(humanChecksPublishable(h))
pure def lawContractTheChainContradictsIsRefused(h: HumanChecksRelease): bool =
  not(h.chainAgrees) implies not(humanChecksPublishable(h))
pure def lawUnpausedDepositsOnlyWhileLive(environment: Environment, checksMode: ChecksMode, chain: ChecksChainRead): bool =
  (checksContractPublished(environment) and checksChainAgrees(environment, checksMode, chain)
    and not(chain.facts.depositsPaused)) implies checksMode == ChecksLive
pure def lawOneKeyNeverHoldsBothResolverPowers(environment: Environment, checksMode: ChecksMode, chain: ChecksChainRead): bool =
  (checksContractPublished(environment) and checksChainAgrees(environment, checksMode, chain)) implies
    chain.facts.resolver != chain.submissionResolver
pure val unreadChain: ChecksChainRead = { read: false, facts: { token: "", feeWallet: "", resolver: "", codeHash: "",
  depositsPaused: true }, submissionResolver: "" }
pure val checksModeValues = Set(ChecksOff, ChecksDryRun, ChecksLive, ChecksUnknown)
pure val chainValues = Set(unreadChain, { ...unreadChain, read: true, submissionResolver: "0xs" })
pure val reviewedHumanChecks: HumanChecksRelease = { slopbot: ChecksOff, site: ChecksOff, resolver: ChecksOff,
  resolverChecked: true, contractPublished: false, resolverKeyHeld: false, secretInVars: false, chainAgrees: true }
pure val hValues = Set(reviewedHumanChecks, { ...reviewedHumanChecks, resolverChecked: false },
  { ...reviewedHumanChecks, site: ChecksDryRun },
  { ...reviewedHumanChecks, slopbot: ChecksDryRun, site: ChecksDryRun, resolver: ChecksDryRun },
  { ...reviewedHumanChecks, slopbot: ChecksDryRun, site: ChecksDryRun, resolver: ChecksDryRun, contractPublished: true },
  { ...reviewedHumanChecks, slopbot: ChecksLive, site: ChecksLive, resolver: ChecksLive, contractPublished: true },
  { ...reviewedHumanChecks, slopbot: ChecksLive, site: ChecksLive, resolver: ChecksLive, contractPublished: true,
    resolverKeyHeld: true },
  { ...reviewedHumanChecks, slopbot: ChecksUnknown, site: ChecksUnknown, resolver: ChecksUnknown },
  { ...reviewedHumanChecks, secretInVars: true }, { ...reviewedHumanChecks, chainAgrees: false })
```

### A production fee-converter release keeps the RPC rotation of every active version

Before a production upload of the fee converter outside a rotation run, the
release reads the latest uploaded version and every version the active
deployment serves. Each active version must be the latest upload or carry the
same retained Robinhood and Solana rotation markers (`; Robinhood RPC
rotation from <version>`, `; Solana RPC rotation from <version>`) as the
latest upload, or the run stops with "The latest fee-converter upload has a
different Robinhood RPC rotation. Reconcile it before publishing."; all
active versions must carry one rotation, or it stops with "Active
fee-converter versions have different RPC rotations." The uploaded version's
message is `slop.cash release <source>` followed by those retained markers,
so a normal release never drops an earlier rotation. A rotation lineage of 0
is a version without markers. Staging's dry-run converter carries
`slop.cash staging <source>` and no rotation. The check runs once before
publication begins, when production has `SLOP_FEE_CONVERTER_RELEASE`
enabled and the tested source may still be published, and again at the
upload: a failure of the first publishes nothing and refuses the run; a
failure at the upload leaves the release partially published.

```quint
type FeeVersion = { versionId: int, rotationLineage: int }
type FeeVersions = { latestUpload: FeeVersion, activeVersions: List[FeeVersion] }
pure def inheritedRotation(versions: FeeVersions): int =
  versions.activeVersions.nthOr(0, versions.latestUpload).rotationLineage
pure def inheritsRotation(versions: FeeVersions): bool = versions.activeVersions.length() > 0
  and versions.activeVersions.every(a => a.versionId == versions.latestUpload.versionId
    or a.rotationLineage == versions.latestUpload.rotationLineage)
  and versions.activeVersions.every(a => a.rotationLineage == inheritedRotation(versions))
pure def canRefuseInheritance(r: Release, versions: FeeVersions): bool =
  r.phase == Checked and lockHeld(r) and mayPublishSource(r) and r.environment == Production and r.fee.variableEnabled
    and not(inheritsRotation(versions))
pure def refuseInheritance(r: Release, versions: FeeVersions): Release = { ...r, phase: Refused, lock: released(r) }
pure def alwaysFeeRotationOnlyProduction(r: Release): bool =
  r.feeRotation != 0 implies (r.configured and r.environment == Production)
pure def sometimesFeeRotationInherited(r: Release): bool =
  r.feeRotation > 0 and serviceAt(r, FeeConverter).phase == ServiceBound
pure def sometimesInheritanceRefused(r: Release): bool =
  r.phase == Refused and r.environment == Production and r.anchored and r.artifactDigest > 0 and r.attempt == 0
    and r.lock.lineage.includes(r.checkedSource)
```

### The static site publishes last and a lost response is reconciled from the provider

The site publication itself rereads the live branch head under the lock. A
lost response leaves publication uncertain until a complete provider listing
of the environment's deployments since this attempt either contains the exact
artifact or proves that it does not. Proven non-publication yields the lock
and returns the run to its checked state; it waits for the lock again.

```quint
type ListedDeployment = { deployment: int, digest: int }
type DeploymentListing = { environment: Environment, sinceAttempt: int, entries: List[ListedDeployment] }
pure def deploymentOf(listing: DeploymentListing, digest: int): int =
  listing.entries.foldl(0, (found, e) => if (found == 0 and e.digest == digest) e.deployment else found)
pure def listed(listing: DeploymentListing, digest: int): bool = listing.entries.some(e => e.digest == digest)
pure def canPublishSite(r: Release): bool = r.phase == Publishing and lockHeld(r) and servicesDone(r) and mayPublishSource(r)
pure def publishSite(r: Release): Release = { ...r, phase: PublicationUncertain }
pure def canReconcilePublication(r: Release, listing: DeploymentListing): bool =
  r.phase == PublicationUncertain and lockHeld(r) and listing.environment == r.environment and listing.sinceAttempt == r.attempt
    and deploymentOf(listing, r.artifactDigest) > 0
pure def reconcilePublication(r: Release, listing: DeploymentListing): Release =
  { ...r, phase: Published, deployment: deploymentOf(listing, r.artifactDigest),
    lock: { ...released(r), deployed: r.checkedSource } }
pure def canProveUnpublished(r: Release, listing: DeploymentListing): bool = r.phase == PublicationUncertain and lockHeld(r)
  and listing.environment == r.environment and listing.sinceAttempt == r.attempt
  and not(listed(listing, r.artifactDigest))
pure def proveUnpublished(r: Release, listing: DeploymentListing): Release =
  { ...r, phase: Checked, lock: released(r), services: List() }
pure def alwaysUncertainAfterServices(r: Release): bool = r.phase == PublicationUncertain implies servicesDone(r)
pure def alwaysTerminalReleasedLock(r: Release): bool =
  (r.phase == Published or r.phase == Verified or r.phase == Superseded or r.phase == Refused or r.phase == PartiallyPublished)
    implies not(lockHeld(r))
pure def sometimesUncertain(r: Release): bool = r.phase == PublicationUncertain
pure def sometimesRecoveredUnpublished(r: Release): bool = r.phase == Checked and r.attempt > 0 and not(lockHeld(r))
```

### Served bytes are verified against the deployment's own source

Verification compares the deployment identity and served bytes with the
artifact of this run's checked source, not with a branch head that may have
advanced since. DNS, TLS, redirects and headers are separate provider
observations. A static deployment that serves other bytes is not verified.
Both the deployment's own address and the production domain serve the data
files (`data/*`) from the live data generation
([collected data goes live without a code release](../points/retainedFreshness.md)),
which the data publication verifies when it goes live, so served-bytes
verification compares every other artifact file on both origins (operator
decision, 30 November 2026). A run that stops here names each origin with the
files it served differently and what it served for each, and each DNS, TLS,
header or redirect check that failed.

```quint
type ServedObservation = { deployment: int, digest: int, environment: Environment, dnsTlsHeaders: bool }
pure def canVerifyServed(r: Release, served: ServedObservation): bool = r.phase == Published and served.deployment == r.deployment
  and served.digest == r.artifactDigest and served.environment == r.environment and served.dnsTlsHeaders
pure def verifyServed(r: Release, served: ServedObservation): Release = { ...r, phase: Verified, servedDigest: served.digest }
pure def alwaysPublishedDeployment(r: Release): bool = (r.phase == Published or r.phase == Verified) implies r.deployment > 0 and servicesDone(r)
pure def alwaysVerifiedBytes(r: Release): bool = r.phase == Verified implies r.deployment > 0 and r.servedDigest == r.artifactDigest
pure def stepTerminalPhases(before: Release, after: Release): bool =
  (before.phase == Superseded or before.phase == Refused or before.phase == PartiallyPublished or before.phase == Verified)
    implies after.phase == before.phase
pure def sometimesVerified(r: Release): bool = r.phase == Verified
pure def sometimesStaging(r: Release): bool = r.environment == Staging and r.phase == Verified
pure def sometimesVerifiedAfterAdvance(r: Release): bool = r.phase == Verified and liveHead(r) != r.checkedSource
```

### Simulation samples exercise admitted and refused runs and conflicting evidence

These sets bound simulation only.

```quint
pure val goodRef: RunRef = { kind: BranchPush, branch: "main", repository: canonicalRepository, githubEnvironment: "slop-production" }
pure val refValues = Set(goodRef, { ...goodRef, kind: WorkflowDispatch },
  { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" },
  { kind: WorkflowDispatch, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" },
  { ...goodRef, kind: PullRequestRef }, { ...goodRef, kind: TagRef }, { ...goodRef, branch: "staging" },
  { ...goodRef, repository: "fork/slopdotcash" })
pure val environmentValues = Set(Production, Staging)
pure val byValues = Set(TrustedWorkflow, HealthJob, Owner)
pure val artifactDigestValues = Set(0, 7)
pure val listingValues = Set({ environment: Production, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) },
  { environment: Production, sinceAttempt: 1, entries: List({ deployment: 2, digest: 8 }) },
  { environment: Staging, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) },
  { environment: Production, sinceAttempt: 1, entries: List() },
  { environment: Production, sinceAttempt: 2, entries: List({ deployment: 3, digest: 7 }) })
pure val githubDigestValues = Set(0, 1)
pure val registryDigestValues = Set(0, 1)
pure val digestValues = Set(0, 1)
pure val originalRecordedAtValues = Set(1)
pure val recordedAtValues = Set(1)
pure val sourceValues = Set(1, 2)
pure val taggedSourceValues = Set(1, 2)
pure val versionsValues = Set(
  { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) },
  { latestUpload: { versionId: 2, rotationLineage: 5 }, activeVersions: List({ versionId: 1, rotationLineage: 5 }) },
  { latestUpload: { versionId: 2, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 5 }) },
  { latestUpload: { versionId: 2, rotationLineage: 5 },
    activeVersions: List({ versionId: 1, rotationLineage: 5 }, { versionId: 3, rotationLineage: 0 }) },
  { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List() })
pure val reviewedSubmissionFee: SubmissionFeeConfig = { named: true, workersDev: false, previewUrls: false, routes: 0,
  crons: List(submissionFeeDepositCron, submissionFeeRateCron), privateDatabase: true, secretInVars: false, mode: FeeOff,
  contractsRecorded: false, startBlocksRecorded: false, resolverKeyHeld: false, extraSecrets: false }
pure val submissionFeeConfigValues = Set(reviewedSubmissionFee, { ...reviewedSubmissionFee, mode: FeeDryRun },
  { ...reviewedSubmissionFee, mode: FeeLive },
  { ...reviewedSubmissionFee, mode: FeeLive, contractsRecorded: true, startBlocksRecorded: true, resolverKeyHeld: true },
  { ...reviewedSubmissionFee, routes: 1 }, { ...reviewedSubmissionFee, crons: List(submissionFeeDepositCron) },
  { ...reviewedSubmissionFee, mode: FeeUnknown })
pure val goodProducer: Producer = { runId: 40, otherRun: true, deployRun: DC::trustedRun, ancestor: true,
  collected: true, ageHours: 144, digestMatches: true, digest: 3, generatedAt: 1 }
pure val producerValues = Set(goodProducer, { ...goodProducer, ageHours: 145 }, { ...goodProducer, ancestor: false },
  { ...goodProducer, collected: false }, { ...goodProducer, digestMatches: false }, { ...goodProducer, otherRun: false },
  { ...goodProducer, deployRun: { ...DC::trustedRun, headRepository: "fork/slopdotcash" } },
  { ...goodProducer, deployRun: { ...DC::trustedRun, completed: false } })
pure val rivalValues = Set(1, 2, 3)
pure val valueValues = Set(true, false)
pure val matchesLiveValues = Set(true, false)
pure val trustedAttempt: CheckpointAttempt = { runId: 41, branch: "main", event: WorkflowDispatch,
  workflow: ".github/workflows/deploy.yml", completed: true, ageHours: 47, responses: 1 }
pure val attemptValues = Set(trustedAttempt, { ...trustedAttempt, responses: 0 }, { ...trustedAttempt, ageHours: 49 },
  { ...trustedAttempt, branch: "develop" }, { ...trustedAttempt, event: PullRequestRef }, { ...trustedAttempt, completed: false })
pure val servedValues = Set({ deployment: 1, digest: 7, environment: Production, dnsTlsHeaders: true },
  { deployment: 1, digest: 7, environment: Staging, dnsTlsHeaders: true },
  { deployment: 1, digest: 8, environment: Production, dnsTlsHeaders: true })
pure val feeConfigValues = Set({ ...F::liveAll, buybackMode: F::Off }, { ...F::liveAll, keys: List(F::Base), buybackMode: F::Off },
  { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() })
pure val gatesValues = Set(Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser),
  Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, BrowserSmoke), Set(Types, Unit),
  Set(ModelInventory, ProofInventory))
pure val skipProofsValues = Set(true, false)
pure val skipBrowserTestsValues = Set(true, false)
pure val skipTestsValues = Set(true, false)
pure val weight_configure = 2
pure val weight_build = 2
pure val weight_collectData = 2
pure val weight_recordGates = 2
pure val weight_check = 2
pure val weight_acquireLock = 2
pure val weight_beginPublication = 2
pure val weight_publishService = 3
pure val weight_publishSite = 2
pure val weight_reconcilePublication = 2
pure val weight_verifyServed = 2
pure val eval_witness_sometimesUnanchoredRefused = ("configure", Production, goodRef, false, TrustedWorkflow)
pure val eval_witness_sometimesRestoredCollectionPublished = (
  ("configure", Production, { ...goodRef, kind: WorkflowDispatch }, true, TrustedWorkflow),
  ("restoreCollection", goodProducer, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow))
pure val eval_witness_sometimesResumedPublished = (
  ("configure", Production, { ...goodRef, kind: WorkflowDispatch }, true, TrustedWorkflow),
  ("resumeDiscussions", trustedAttempt, TrustedWorkflow),
  ("revalidate", true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow))
pure val eval_witness_sometimesVerified = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow),
  ("reconcilePublication", { environment: Production, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) }, TrustedWorkflow),
  ("verifyServed", { deployment: 1, digest: 7, environment: Production, dnsTlsHeaders: true }, TrustedWorkflow))
pure val eval_witness_sometimesFeeConverterSkipped = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow),
  ("reconcilePublication", { environment: Production, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) }, TrustedWorkflow),
  ("verifyServed", { deployment: 1, digest: 7, environment: Production, dnsTlsHeaders: true }, TrustedWorkflow))
pure val eval_witness_sometimesVerifiedAfterAdvance = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow),
  ("reconcilePublication", { environment: Production, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) }, TrustedWorkflow),
  ("advanceBranch", TrustedWorkflow),
  ("verifyServed", { deployment: 1, digest: 7, environment: Production, dnsTlsHeaders: true }, TrustedWorkflow))
pure val eval_witness_sometimesPartialAfterMovedHead = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("advanceBranch", TrustedWorkflow),
  ("failMovedHead", TrustedWorkflow))
pure val eval_witness_sometimesRecoveredUnpublished = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow),
  ("proveUnpublished", { environment: Production, sinceAttempt: 1, entries: List() }, TrustedWorkflow))
pure val eval_witness_sometimesStaging = (
  ("configure", Staging, { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" }, true, TrustedWorkflow),
  ("collectData", Staging, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", FeeConverter, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", RepositoryAccess, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow),
  ("reconcilePublication", { environment: Staging, sinceAttempt: 1, entries: List({ deployment: 1, digest: 7 }) }, TrustedWorkflow),
  ("verifyServed", { deployment: 1, digest: 7, environment: Staging, dnsTlsHeaders: true }, TrustedWorkflow))
pure val eval_witness_sometimesStagingAncestorPublished = (
  ("configure", Staging, { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" }, true, TrustedWorkflow),
  ("collectData", Staging, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("advanceBranch", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", FeeConverter, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", RepositoryAccess, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow))
pure val eval_witness_sometimesRevalidatedReuse = (
  ("configure", Production, { ...goodRef, kind: WorkflowDispatch }, true, TrustedWorkflow),
  ("resumeDiscussions", trustedAttempt, TrustedWorkflow),
  ("revalidate", true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow))
pure val eval_witness_sometimesSubmissionFeeBound = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow))
pure val eval_witness_sometimesStagingDryRunBound = (
  ("configure", Staging, { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" }, true, TrustedWorkflow),
  ("collectData", Staging, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", FeeConverter, { ...F::liveAll, converterMode: F::DryRun, buybackMode: F::Off, keys: List() }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow))
pure val eval_witness_sometimesStagingRollbackRefused = (
  ("configure", Staging, { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" }, true, TrustedWorkflow),
  ("collectData", Staging, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("advanceBranch", TrustedWorkflow),
  ("rivalStart", TrustedWorkflow),
  ("rivalTakeLock", 2, TrustedWorkflow),
  ("rivalFinish", 2, TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("supersede", TrustedWorkflow))
pure val eval_witness_sometimesUncertain = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("publishService", PaymentAttesters, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", IdentityWorker, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", VettingSandbox, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", Referral, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishService", SubmissionFee, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, reviewedSubmissionFee, TrustedWorkflow),
  ("publishSite", TrustedWorkflow))
pure val eval_witness_sometimesPartial = (
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow),
  ("failService", PaymentAttesters, TrustedWorkflow))
pure val eval_witness_sometimesFeeConverterBound = (
  ("setVariable", FeeConverter, true, Owner),
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 1 }, activeVersions: List({ versionId: 1, rotationLineage: 1 }) }, TrustedWorkflow),
  ("publishService", FeeConverter, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 1 }, activeVersions: List({ versionId: 1, rotationLineage: 1 }) }, reviewedSubmissionFee, TrustedWorkflow))
pure val eval_witness_sometimesFeeRotationInherited = (
  ("setVariable", FeeConverter, true, Owner),
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 1 }, activeVersions: List({ versionId: 1, rotationLineage: 1 }) }, TrustedWorkflow),
  ("publishService", FeeConverter, { ...F::liveAll, buybackMode: F::Off }, 1, { latestUpload: { versionId: 1, rotationLineage: 1 }, activeVersions: List({ versionId: 1, rotationLineage: 1 }) }, reviewedSubmissionFee, TrustedWorkflow))
pure val eval_witness_sometimesInheritanceRefused = (
  ("setVariable", FeeConverter, true, Owner),
  ("configure", Production, goodRef, true, TrustedWorkflow),
  ("collectData", Production, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("refuseInheritance", { latestUpload: { versionId: 2, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 1 }) }, TrustedWorkflow))
pure val eval_witness_sometimesNonReleaseRecordIgnored = (
  ("configure", Staging, { kind: BranchPush, branch: "develop", repository: canonicalRepository, githubEnvironment: "slop-staging" }, true, TrustedWorkflow),
  ("collectData", Staging, 1, 1, 1, TrustedWorkflow),
  ("build", 7, TrustedWorkflow),
  ("recordGates", Set(Types, Unit, Isolation, Identity, ModelInventory, ProofInventory, Models, Proofs, Browser), 1, 7, TrustedWorkflow),
  ("check", TrustedWorkflow),
  ("recordNonReleaseDeployment", TrustedWorkflow),
  ("acquireLock", TrustedWorkflow),
  ("beginPublication", { latestUpload: { versionId: 1, rotationLineage: 0 }, activeVersions: List({ versionId: 1, rotationLineage: 0 }) }, TrustedWorkflow))
```
