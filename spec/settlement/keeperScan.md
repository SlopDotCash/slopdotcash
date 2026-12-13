# Operator keeper reconciliation stages

Source is `operator_keeper_diagnostics.qnt` and `scripts/payment-keeper/keeper.ts`
at Slop main `8d14a9692b998ee3f4479725b6323125f11f11be`. One instance owns the
stage of a reconciliation run for a reviewed deployment. The existing evidence
and financial machines own receipt verification, journals and money.

## Story: Preserve the operation that failed during a keeper run

### A deployment progresses through preflight, authority, gas, scanning and local state checks

Advancing means the current external check completed successfully. The chain
and deployment are verified before work. Current authority and forbidden
signer role checks precede gas reconciliation. Each payment scan invocation ends
before monthly and award state are examined. A scheduled Solana scan may yield
before starting another signature. Its verified prefix is already durable and
the next invocation resumes at the first pending signature. The shell supplies
exact observed facts.
A successful preflight uses the current endpoint and exact network identity
from the [RPC selection model](./keeperRpc.md), plus the reviewed deployment
check. Each run starts with the durable object, journal and selected endpoint
identities from the same immutable configuration.

The operator CLI can select an exact already funded award with
`--award-id <id>` on a configuration for one project and one reviewed ordinary
vault on its network. Scanning and gas reconciliation still run against the
same durable journal. The keeper skips monthly work and attempts only the
selected award after indexing its finalized reservation in that vault. An
operator may supply the original reservation transaction and event index with
`--reservation <transaction:index>` when the journal lacks the event. It goes
through the same exact finalized receipt verifier and leaves the scanner
cursor under the normal scanner. An unknown award fails. An indexed final payment is reported without another
send. Omit `--execute` to check readiness without signing.

```quint
import keeperDiagnostics as D from "./keeperDiagnostics"
import keeperRpc as R from "./keeperRpc"
type ScanPhase = NotRunning | RunningScan | FinishedScan | FailedScan
type KeeperScan = { phase: ScanPhase, stage: D::KeeperStage, identity: R::KeeperIdentity,
  endpoint: int, selection: int, failure: D::DiagnosticResult }
pure val noFailure: D::DiagnosticResult = { operation: D::OtherOp, outcome: D::OtherWork,
  observedStage: D::OtherStage, hasError: false, classifiedError: D::UnrecognizedError }
pure val initial: KeeperScan = { phase: NotRunning, stage: D::Preflight, identity: R::defaultKeeperIdentity,
  endpoint: R::initial.originalEndpoint, selection: 0, failure: noFailure }
pure def canBegin(k: KeeperScan, identity: R::KeeperIdentity, endpoint: int, selection: int): bool =
  k.phase == NotRunning and endpoint > 0 and selection >= 0
pure def begin(k: KeeperScan, identity: R::KeeperIdentity, endpoint: int, selection: int): KeeperScan =
  { ...k, phase: RunningScan, identity: identity, endpoint: endpoint, selection: selection }
pure def canConfirmPreflight(k: KeeperScan, rpc: R::KeeperRpc, deploymentVerified: bool): bool =
  k.phase == RunningScan and k.stage == D::Preflight and deploymentVerified and
  rpc.identity == k.identity and rpc.endpoint == k.endpoint and rpc.selection == k.selection and
  rpc.observed == k.identity.network and R::keeperWorkMayProceed(rpc)
pure def confirmPreflight(k: KeeperScan, rpc: R::KeeperRpc, deploymentVerified: bool): KeeperScan =
  { ...k, stage: D::AuthorityRead }
pure def canAdvance(k: KeeperScan, checkPassed: bool): bool = k.phase == RunningScan and checkPassed and
  k.stage != D::Preflight and k.stage != D::PaymentEvidence and k.stage != D::PaymentIndex and k.stage != D::OtherStage
pure def nextStage(stage: D::KeeperStage): D::KeeperStage =
  if (stage == D::Preflight) D::AuthorityRead
  else if (stage == D::AuthorityRead) D::SignerRole
  else if (stage == D::SignerRole) D::GasReconcile
  else if (stage == D::GasReconcile) D::PaymentScan
  else if (stage == D::PaymentScan) D::MonthlyState
  else if (stage == D::MonthlyState) D::AwardState else D::OtherStage
pure def advance(k: KeeperScan, checkPassed: bool): KeeperScan =
  { ...k, stage: nextStage(k.stage), phase: if (k.stage == D::AwardState) FinishedScan else RunningScan }
```

### Returning to scanning requires successful receipt verification and indexing

The scanner enters payment evidence when its receipt callback starts. Only a
successful verifier moves it to payment indexing. Only a successful index
write returns to scanning. Each callback repeats those states for its own
receipt. A verifier, index or scanner failure remains at that stage. The exact normalized
result from that transition flows into the [summary](./keeperDiagnostics.md),
which groups its projected labels with other failed results.

```quint
pure def canBeginReceipt(k: KeeperScan): bool = k.phase == RunningScan and k.stage == D::PaymentScan
pure def beginReceipt(k: KeeperScan): KeeperScan = { ...k, stage: D::PaymentEvidence }
pure def canVerifyReceipt(k: KeeperScan, verified: bool): bool = k.phase == RunningScan and k.stage == D::PaymentEvidence and verified
pure def verifyReceipt(k: KeeperScan, verified: bool): KeeperScan = { ...k, stage: D::PaymentIndex }
pure def canIndexReceipt(k: KeeperScan, indexed: bool): bool = k.phase == RunningScan and k.stage == D::PaymentIndex and indexed
pure def indexReceipt(k: KeeperScan, indexed: bool): KeeperScan = { ...k, stage: D::PaymentScan }
pure def canRecordFailure(k: KeeperScan): bool = k.phase == RunningScan and k.stage != D::OtherStage
pure def recordFailure(k: KeeperScan, classifiedError: D::ClassifiedError): KeeperScan =
  { ...k, phase: FailedScan, failure: { operation: D::DeploymentOp,
    outcome: D::UnavailableWork, observedStage: k.stage, hasError: true, classifiedError: classifiedError } }
pure def failureResult(k: KeeperScan): List[D::DiagnosticResult] =
  if (k.phase == FailedScan) List(k.failure) else List()
pure def failureKey(k: KeeperScan): D::DiagnosticKey = D::diagnosticKey(k.failure)
pure def alwaysFailureKeepsStage(k: KeeperScan): bool =
  if (k.phase == FailedScan) k.failure.operation == D::DeploymentOp and
    k.failure.outcome == D::UnavailableWork and k.failure.observedStage == k.stage and
    k.failure.hasError and k.stage != D::OtherStage
  else k.failure == noFailure
pure def alwaysOnlyFinishedLeavesStages(k: KeeperScan): bool = (k.phase == FinishedScan) == (k.stage == D::OtherStage)
pure def sometimesEvidenceFailure(k: KeeperScan): bool = k.phase == FailedScan and k.stage == D::PaymentEvidence
pure def sometimesIndexFailure(k: KeeperScan): bool = k.phase == FailedScan and k.stage == D::PaymentIndex
pure def sometimesFinished(k: KeeperScan): bool = k.phase == FinishedScan
pure val checkedRpc = R::preflight(R::resolve(R::initial), 1, 0, R::BaseMainnet, true)
pure val wrongRpc = R::preflight(R::resolve(R::initial), 1, 0, R::BaseSepolia, true)
pure val rotatedRpc = R::preflight(R::resolve(R::chooseOverride(R::initial, R::HttpsOverride, 2, 1)), 2, 1, R::BaseMainnet, true)
pure val rpcValues = Set(R::initial, checkedRpc, wrongRpc, rotatedRpc)
pure val identityValues = Set(R::defaultKeeperIdentity, { ...R::defaultKeeperIdentity, objectId: 9 })
pure val endpointValues = Set(0, 1, 2)
pure val selectionValues = Set(0, 1)
pure val weight_begin = 8
pure val weight_confirmPreflight = 12
pure val weight_advance = 12
pure val weight_beginReceipt = 4
pure val weight_verifyReceipt = 8
pure val weight_indexReceipt = 8
```

## Story: Carry a prize vault from its signed split to payment

> As the operator, I want the keeper to carry a configured prize pot from its
> split signer's published list to paid winners, so contributors are paid
> without anyone sending the calls by hand and without the keeper holding any
> vault key.

### A prize vault is served only while its reviewed factory maps it and is not frozen

Each configured prize vault (network, vault, owner, prize ID) must be on the
keeper's own network, or the configuration is refused. It is verified at the
finalized block against the reviewed prize factory of its network before any
work: the factory must map the owner and prize ID to the vault. A vault that
fails verification is reported unavailable and nothing is sent. A network with
no reviewed prize factory yet, and a frozen factory, each skip the vault with
one log line and the run ends ok. The keeper
refuses a vault whose live identity authority, split signer, owner, registrar
or fee recipient is its own key. On Solana the prize (network, prize account,
owner, prize ID) is verified at the finalized slot against the reviewed
`slop-prize` program, which takes the factory's place: a network with no
reviewed program, and a frozen program Config, each skip it the same way.

```quint
pure def prizeServed(mapped: bool, frozen: bool, signerHoldsRole: bool): bool =
  mapped and not(frozen) and not(signerHoldsRole)
```

### A prize split is proposed only from the next signed round and committed only after its review

On a split vault with no pending proposal, the keeper proposes the published
signed list only when its sequence is the vault's round plus one, the window
has ended and the backstop is more than 72 hours away, and the list recovers
to the vault's live split signer. A pending proposal is committed only once
72 hours of chain time have passed since it was proposed, never after an
objection or a void, at most three chunks a run, each chunk checked against
its root on chain. An objected or voided proposal with no newer signed round
is reported as `split_objected` or `split_voided`. A refused split step is
reported and never stops payment of awards already committed. Award IDs to pay
come only from that vault's `AwardCommitted` events, read in bounded pages from
the window start; only sends count toward the per-run bound, so unbound winners
never hide later ones. A prize award is paid to the vault's payable binding for
its actor, read at the finalized block like the award itself, once its commit
delay has passed. On Solana the keeper writes the next round's signed list
into its own staging account, 15 entries a call, resuming from the staged
count and closing a staging account that is not a prefix of that list, and
proposes it with the Ed25519 attestation only once the staged root, total and
count read at the finalized slot equal the signed ones; a list signed by a key
that is not the live split signer is not proposed. It commits the split once
its review has passed and then each entry of the committed split, or of each
committed picks batch, with its proof, from the published signed list whose
root equals the one on chain. It sends at most the prize per-run bound of
transactions for each prize, and every step resumes from chain state.

```quint
pure val prizeSplitReviewSeconds = 259200
pure val prizeChunksPerRun = 3
pure def proposesRound(round: int, signedSequence: int, pending: bool): bool =
  not(pending) and signedSequence == round + 1
pure def commitsChunk(now: int, proposedAt: int, objected: bool, voided: bool, sentThisRun: int): bool =
  not(objected) and not(voided) and now >= proposedAt + prizeSplitReviewSeconds and sentThisRun < prizeChunksPerRun
```

### Only an expected wait in the split step is waiting; any other fault fails the run

The split step waits, with a result that does not fail the run, only when no
signed list for the next round is published yet, when the published list is
for another round, while the proposal's review is running, or when a proposal
on chain matches no published signed list by its chunk count or chunk roots
(reported `split_unmatched`; anyone may have proposed an old signed round, and
the sponsor's objection or the registrar's void clears it). On Solana it also
waits when the published list declares a signer that is not the live split
signer, since the split signer signs that round again. Anything else, an
attestation that does not recover to the live split signer (on Solana, a list
that declares the live split signer with a signature that does not verify),
an unreadable RPC answer or malformed retained state, is reported
`unavailable` and fails the run, so a persistent fault pages the operator;
payments still go on. Operator decision, 8 December 2026 (Drew). On Solana a
proposal still neither committed, objected nor voided 24 hours after its
review ended is reported `unavailable` with reason `split_uncommitted` once the
run has tried to commit it, and fails the run; other prizes in the run are
still served. On Solana a signed list for the next round that the live split
signer signed and that is still not proposed 24 hours after the window ended,
or 24 hours after the review of an objected or voided proposal ended, is
reported `unavailable` with reason `split_unproposed` once the run has taken
its next step toward proposing it, and fails the run until the proposal is on
chain; a list that can no longer be proposed before the backstop keeps
waiting. Operator decision, 13 December 2026 (Drew).

On Solana the keeper retries a prize transaction that finalized as failed once,
with the same instructions. When that retry also finalizes as failed, the key
is reported `unavailable` with reason `prize_send_failed` and the step it
names, the run fails, and nothing more is sent for that key; a later run sends
again only when chain state changes the message it would send. Other prizes in
the run are still served.

```quint
type SplitFault = NoSignedList | OtherRound | InReview | WrongSigner | OtherDeclaredSigner | NoMatchingList | Unreadable | Uncommitted | Unproposed | SendFailedTwice
pure def splitFaultFails(fault: SplitFault): bool =
  match fault {
    | NoSignedList => false
    | OtherRound => false
    | InReview => false
    | WrongSigner => true
    | OtherDeclaredSigner => false
    | NoMatchingList => false
    | Unreadable => true
    | Uncommitted => true
    | Unproposed => true
    | SendFailedTwice => true
  }
```
