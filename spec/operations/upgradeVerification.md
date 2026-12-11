# EVM upgrade preservation verification

PRD section 11, Activation gates and evidence. The pinned sources are
`scripts/escrow-acceptance/upgrade-verify.ts`, `upgrade-verification.ts`,
`upgrade-payments.ts` and `upgrade-qualification.ts`, and the legacy model
`formal/models/contracts/evm_upgrade_qualification.qnt`. Contract-side
upgrade custody is [the EVM escrow's](../contracts/evmEscrow.md); executing an
upgrade plan is the [qualification ledger's](./escrowQualification.md). This
machine is the read-only verifier that qualifies an already executed upgrade
plan on a public test network: it reads the chain and the stored plan and
writes one new report, and it holds no key. The live vaults have their own
story below, under the same read-only request rule.

The evidence fields are the verdicts of the verifier's own reads, at the
preservation block (the latest finalized block of the plan's successful
steps) and at the current finalized block; none is a caller flag.

## Story: Qualify an executed EVM upgrade from finalized evidence without signing

### An EVM upgrade verification passes only when every preserved slot, award and later payment reconciles, and it never signs

The plan input must be the exact reviewed bytes (its digest and source
commit), and its schema, network, chain, factory and test network must match.
Every planned step needs a successful finalized receipt. At the preservation
block the factory and vault template are the reviewed implementations with
the reviewed code, the factory proxy code, slots other than the template
slot, initializer version and roles (upgrade authority, registrar, identity
authority, fee recipient) are unchanged, every vault of the plan is still in
the finalized creation history, every vault runs the reviewed implementation
with the version 2 monthly reserve, and each planned vault keeps its proxy
code, initializer version, slots and mappings. Later activity on the factory
and the planned vaults may only be new vault creations and payments; each
later payment must pay a frozen, unpaid award of a live binding with the
award's actor, gross and stored fee, the binding's destination and version,
appear once, and move exactly the token balances it claims. At the current
finalized block the same code, slots and roles hold, every preserved vault
is still listed, every listed vault verifies as a deployment with the
version 2 reserve, and each preserved vault equals its preserved state
changed only by those payments. An outsider's factory upgrade, vault upgrade
and factory re-initialization must all revert. The original plan bytes and
the verifier's own source must be unchanged when it finishes. Anything else
refuses the verification and writes no report.

The verifier sends only reads (chain ID, blocks, receipts, transactions,
storage, code, logs and calls, and on Solana the genesis hash, accounts, program
accounts, a recent blockhash and simulations); any other request is refused
before it reaches the network and fails the verification, and nothing it does
can persist a transaction.
The report is a new file, never an overwrite.

```quint
type RpcMethod = ChainIdRead | BlockRead | ReceiptRead | TransactionRead | StorageRead | CodeRead | LogsRead | CallRead
  | GenesisRead | AccountRead | ProgramAccountsRead | BlockhashRead | SimulationRead | SendRawTransaction | SendTransaction | SignTransaction
type LaterActivity = NoLaterActivity | ExactLaterPayments | UnqualifiedActivity
type UpgradeEvidence = { exactPlanBytes: bool, planIdentity: bool, testNetwork: bool, stepsFinalized: bool,
  reviewedImplementations: bool, factoryPreserved: bool, rolesPreserved: bool, inventoryComplete: bool,
  vaultsUpgraded: bool, vaultsPreserved: bool, laterActivity: LaterActivity, laterPaymentsReconciled: bool,
  currentStateReconciled: bool, outsiderRefused: bool, planUnchanged: bool, sourceUnchanged: bool }
type VerifyPhase = Verifying | Verified | VerificationRefused
type UpgradeVerification = { phase: VerifyPhase, forwarded: List[RpcMethod], refusedRequests: int, reports: int }
pure val initial: UpgradeVerification = { phase: Verifying, forwarded: List(), refusedRequests: 0, reports: 0 }
pure def readOnly(method: RpcMethod): bool = method == ChainIdRead or method == BlockRead or method == ReceiptRead
  or method == StorageRead or method == CodeRead or method == LogsRead or method == CallRead or method == TransactionRead
  or method == GenesisRead or method == AccountRead or method == ProgramAccountsRead or method == BlockhashRead
  or method == SimulationRead
pure def upgradePreserved(evidence: UpgradeEvidence): bool = evidence.exactPlanBytes and evidence.planIdentity
  and evidence.testNetwork and evidence.stepsFinalized and evidence.reviewedImplementations
  and evidence.factoryPreserved and evidence.rolesPreserved and evidence.inventoryComplete
  and evidence.vaultsUpgraded and evidence.vaultsPreserved
  and (evidence.laterActivity == NoLaterActivity
    or (evidence.laterActivity == ExactLaterPayments and evidence.laterPaymentsReconciled))
  and evidence.currentStateReconciled and evidence.outsiderRefused and evidence.planUnchanged and evidence.sourceUnchanged
pure def canRequest(v: UpgradeVerification, method: RpcMethod): bool = v.phase == Verifying
pure def request(v: UpgradeVerification, method: RpcMethod): UpgradeVerification =
  if (readOnly(method)) { ...v, forwarded: v.forwarded.append(method) }
  else { ...v, phase: VerificationRefused, refusedRequests: v.refusedRequests + 1 }
pure def canConclude(v: UpgradeVerification, evidence: UpgradeEvidence): bool = v.phase == Verifying
pure def conclude(v: UpgradeVerification, evidence: UpgradeEvidence): UpgradeVerification =
  if (upgradePreserved(evidence)) { ...v, phase: Verified, reports: v.reports + 1 } else { ...v, phase: VerificationRefused }
pure def alwaysOnlyReadsReachTheNetwork(v: UpgradeVerification): bool = v.forwarded.every(m => readOnly(m))
pure def alwaysRefusedRequestFails(v: UpgradeVerification): bool =
  (v.refusedRequests > 0 implies v.phase == VerificationRefused) and v.refusedRequests <= 1
pure def alwaysOneReportOnlyWhenVerified(v: UpgradeVerification): bool =
  (v.phase == Verified iff v.reports == 1) and v.reports >= 0 and v.reports <= 1
pure def lawUnqualifiedActivityNeverPasses(evidence: UpgradeEvidence): bool =
  evidence.laterActivity == UnqualifiedActivity implies not(upgradePreserved(evidence))
pure def lawChangedPlanNeverPasses(evidence: UpgradeEvidence): bool =
  not(evidence.planUnchanged and evidence.exactPlanBytes) implies not(upgradePreserved(evidence))
pure def sometimesVerifiedAfterReads(v: UpgradeVerification): bool = v.phase == Verified and v.forwarded.length() > 0
pure def sometimesSigningRequestRefused(v: UpgradeVerification): bool = v.phase == VerificationRefused and v.refusedRequests == 1
pure def sometimesMismatchRefused(v: UpgradeVerification): bool = v.phase == VerificationRefused and v.refusedRequests == 0
pure val passingEvidence: UpgradeEvidence = { exactPlanBytes: true, planIdentity: true, testNetwork: true, stepsFinalized: true,
  reviewedImplementations: true, factoryPreserved: true, rolesPreserved: true, inventoryComplete: true,
  vaultsUpgraded: true, vaultsPreserved: true, laterActivity: ExactLaterPayments, laterPaymentsReconciled: true,
  currentStateReconciled: true, outsiderRefused: true, planUnchanged: true, sourceUnchanged: true }
pure val evidenceValues = Set(passingEvidence).union(Set({ ...passingEvidence, laterActivity: UnqualifiedActivity }))
  .union(Set({ ...passingEvidence, laterActivity: NoLaterActivity })).union(Set({ ...passingEvidence, planUnchanged: false }))
  .union(Set({ ...passingEvidence, laterPaymentsReconciled: false }))
pure val weight_request = 6
```

## Story: Plan the upgrade of the live vaults for the owner to sign, and verify each vault afterwards

### A vault upgrade step is offered unsigned only when the proxy, its authority and the reviewed code are confirmed and the step would succeed

The operator supplies two files. The target names one network, the reviewed
code every vault must run and the earlier code a vault may still run. Nothing
in it names a fee or a month lock, so any reviewed upgrade uses the same
program. The funding record is the public list of live vaults
(`/api/v1/pool-funding`), so a project registered late is not missed.

All EVM reads are at one finalized block. A vault's proxy must be the reviewed
proxy code, recorded by the reviewed factory, whose upgrade authority is the
reviewed one. The target implementation must already be deployed with the
reviewed digest, and a vault that runs neither it nor a named earlier
implementation refuses the plan. The factory comes first, so that no vault
created later needs an upgrade, then each vault; a step is offered only after
the same call from the authority succeeds as a read. A vault that already runs
the target needs no signature.

On Solana the program comes first, from a buffer that holds the reviewed code
under the upgrade authority, then one layout migration for each project account
of an earlier size. A month account of another size, or an expired month that
still holds funds, refuses the plan until it is reviewed: the new program could
not read or release it. A Solana step expires with its recent blockhash, so the
plan is made again before each signing.

One refusal refuses the whole plan. The plan holds no signature, and the
program holds no key.

```quint
type UpgradeReading = { identity: bool, authority: bool, targetCode: bool, knownCode: bool, onTarget: bool, stepSucceeds: bool }
type UpgradeNeed = AlreadyUpgraded | OwnerSigns | PlanRefused
pure def upgradeNeed(r: UpgradeReading): UpgradeNeed =
  if (not(r.identity and r.authority and r.targetCode)) PlanRefused
  else if (r.onTarget) AlreadyUpgraded
  else if (r.knownCode and r.stepSucceeds) OwnerSigns
  else PlanRefused
pure val rValues = tuples(Set(true, false), Set(true, false), Set(true, false), Set(true, false), Set(true, false), Set(true, false)).map(
  ((identity, authority, targetCode, knownCode, onTarget, stepSucceeds)) =>
    { identity: identity, authority: authority, targetCode: targetCode, knownCode: knownCode, onTarget: onTarget, stepSucceeds: stepSucceeds })
pure def lawOnlyConfirmedStepIsOffered(r: UpgradeReading): bool =
  upgradeNeed(r) == OwnerSigns implies (r.identity and r.authority and r.targetCode and r.knownCode and r.stepSucceeds)
pure def lawUpgradedVaultNeedsNoSignature(r: UpgradeReading): bool = r.onTarget implies upgradeNeed(r) != OwnerSigns
```

### A live vault is verified only when it runs the reviewed code after exactly the planned step, with its storage unchanged and its month pledges readable

Verification reads the plan and the current funding record, and refuses a live
vault the plan does not cover. A vault that still runs the code the plan
recorded waits for its signature. A vault that runs any other code is refused.

On EVM the planned step is the vault's only upgrade to the target since the
plan, sent by the upgrade authority to that vault with the planned data and no
value, in a finalized block; the first 32 storage words differ between that
block and the one before it only where the step writes. The factory is verified
the same way, where the step writes the selected implementation. On Solana the
program must hold exactly the reviewed code, and each project must have the
target size and keep its owner, authority, fee recipient and mint bytes.

The report is written once, when every vault of the plan is verified.

```quint
type RunningCode = PlannedCode | TargetCode | OtherCode
type UpgradeCheck = { code: RunningCode, planned: bool, exactStep: bool, preserved: bool, pledgesReadable: bool }
type VaultVerdict = AwaitingSignature | VaultVerified | VaultRefused
pure def vaultVerdict(c: UpgradeCheck): VaultVerdict =
  if (c.code == PlannedCode and c.planned) AwaitingSignature
  else if (c.code == TargetCode and (not(c.planned) or (c.exactStep and c.preserved)) and c.pledgesReadable) VaultVerified
  else VaultRefused
pure val cValues = tuples(Set(PlannedCode, TargetCode, OtherCode), Set(true, false), Set(true, false), Set(true, false), Set(true, false)).map(
  ((code, planned, exactStep, preserved, pledgesReadable)) =>
    { code: code, planned: planned, exactStep: exactStep, preserved: preserved, pledgesReadable: pledgesReadable })
pure def lawVerifiedVaultRunsTheTarget(c: UpgradeCheck): bool = vaultVerdict(c) == VaultVerified implies c.code == TargetCode
pure def lawPlannedStepIsExact(c: UpgradeCheck): bool =
  (vaultVerdict(c) == VaultVerified and c.planned) implies (c.exactStep and c.preserved)
```
