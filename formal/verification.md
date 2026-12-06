# Specification migration verification

The branch starts at root commit `8cd5b6b2c402ea3fa3157e6e927acf03a28fe8e1`.
It has no parent from the prior Slop application or the Vibestack template.
The template, requirement and legacy-model revisions are pinned in
[source-manifest.json](source-manifest.json).

The requested `develop` source resolves to Slop's `development` branch.
The retained PRD bytes match that pinned source and the pinned main revision.
The user confirmed that new-project automatic closure starts unchecked.

On 14 November, the PRD blob also matched the fetched `development` tip
`d6c44489cd5a4ff687f1ef406991aaf9b28b7b64`. The `main` tip had advanced to
`8d14a9692b998ee3f4479725b6323125f11f11be` with three added and three changed
model files. The model inventory and its legacy test results apply to the
pinned migration snapshot. All six later files also passed direct Quint
typechecking and seeded named tests. [Later main changes](validation/main-model-delta.json)

The current requirements snapshot matches both recorded 14 November tips. It
includes provisional EVM vault funding, the manual release options, custom
referral links and the public referred-project list. [Source updates](validation/active-proof/source-policy-delta.json)

## Rules added

The specification tree defines account and browser ownership, project setup
and revisions, contributor installation and work, Points, security admission,
private cases, notifications, releases, settlement and fee handling. Each
formal rule is catalogued in [spec-catalog.json](spec-catalog.json).
The [catalog](spec-catalog.json) records the current document, story and rule
inventory. The initial full-tree run covered 64 documents. Later additions
have their own source-bound checks below.
The retained source maps cover all 67 PRD subsections and all 473 original models.

The frontend owns request identity, stale and unavailable reads, private draft
recovery, route access and public projections. Backend models own account and
wallet identity, consent, current project authority and immutable history.
Contributor models own complete-tree installation, atomic activation,
rollback, live selection, attribution and optional evidence.

Points models own accepted authorship, largest remainder, useful review credit,
append-only corrections, source coverage and monthly penalties. Security
models own complete admission, retained evidence, repository-scoped exemptions,
flags, human decisions, private intake, disclosure and receipt-time terms.
Operations own notices, consent, delivery, backups, local identity and releases.

Financial models own full-width amounts, reservations, monthly allocations,
exact payment evidence, recovery, scoped signers, fee conversion and buyback.
Composed models bind browser account ownership, registry/security eligibility,
and atomic vault/payment settlement.

## Rules discovered during verification

The proof and review passes exposed missing facts or incomplete transitions.
Their owning specs include the corresponding explanations and rules.

- A reviewed draft must already have its account, project and content identity
  before it can become a submitted draft.
- Admission counters start empty before acquisition, and permanent evidence
  must remain retained.
- An unsigned wallet-binding state cannot contain a prior signed attempt.
- Active installer stages require a selected version. Activation requires
  retained canonical bytes, approved rendering and current clearance.
- A retired project cannot finish an outstanding publication and become active.
- A second eligible flag requires a moderator notice as well as the pause.
- An open appeal retains a prior finding other than the temporary disputed state.
- Source census pages must be unique and within the expected page range.
- An active trace upload already has consent, inspected content and upload
  authorization before persistence can succeed.
- A frozen monthly proposal retains its allocations, and phases before reserve
  creation cannot contain paid recipients.
- A contributor allocation's first wallet-confirmation time remains valid
  before and after replacement.
- An unreceived fee state cannot carry spent funds, and signed conversion
  attempts retain their native hold and committed value budget.
- A wrong-total release retains its initial balances and prior-settlement
  history, so it cannot release a substituted amount.
- Buyback journal entries are positive and no later than the observed clock;
  future entries cannot silently enter a later rolling window.
- Referral receipt entries compare ordered actor and wallet identities and
  monetary values. Structural limb-array equality refused numerically equal
  amounts with trailing zero limbs. The corrected rule accepts that padding and
  rejects different amounts, wallets, order and entry counts.
- Referral publication settles gas against the exact unresolved journal entry
  and its reserved amount. Its settlement day must fall between the journal day
  and the current UTC day. Filed and prepared entries require a nonempty pinned
  wallet so a later pin cannot change the meaning of an old entry.

## Rules reconciled with the source

The migration preserves existing policy while making the state boundaries
explicit. Related-party and appeal decisions retain independent reviewers and
upheld or returned outcomes. Scope-only Slopbot findings remain label-only.
Exemptions apply to exact repositories and do not flow into appended repositories.
Current maintainers can act after ownership transfer while the original
applicant remains in history.

Financial reconciliation checks the exact source, asset, obligation, recipient,
fee recipient, principal, fee and finality. Full-award cases require their own
qualified rail. Concurrent reservations remain distinct. Empty months create
no obligations, and paused projects are excluded. Frozen rewards remain stable
while later valid Points decisions enter the journal.

New-project closure defaults to unchecked under the user's explicit migration
decision. The pinned source PRD remains unchanged for provenance.

The final coverage review added Featured and Community placement tied to the
exact authoritative project revision, full-width public payment amounts, the
approved homepage and setup presentation, and the production-only first-party
beacon policy. Referral accrual now retains immutable attribution, complete
ordered monthly filings, historical rates and multi-project cumulative caps.
Root publication preserves walletless accruals, pinned wallets, uncertain gas
holds, immediate claims and void/seal history. Poster operational pause and
the distributor's separate on-chain pause have distinct meanings. A stale
claim cache exposes an explicit unknown state.
The pinned referral source additionally requires lifetime wallet pins, exact
integer token base units per stablecoin micro-unit, canonical payout ordering
and calendar-anniversary eligibility with month-end clamping. Its distributor
owns zero-based epochs, funding and spacing checks, role rotation, exact claim
transfers and the rescue delay. The publication model binds its own record IDs
to the separate contract epoch and Merkle digest.

The account and wallet review compared the pinned source and legacy transitions
with the new models. Each session has its own expiry and can end independently.
Closing an account with typed confirmation ends all sessions, disconnects X,
withdraws email consent and cancels pending verification. Permanent X reservations,
wallet authorizations and financial history survive. A new session after
reopening starts with X disconnected. The separate sign-in visibility transition
leaves email consent intact.

Wallet registration retains immutable successors and distinguishes the current
registry claim from the last authorized payout destination. The challenge binds
the exact claim, message and wallet. A single request consumes it, and the
authorization transaction checks the claim again after consumption. The model
includes expiry, a concurrent winner, a failed write and retry after a lost
response. On-chain binding and reconciliation remain in the signer model.

## Proofs and checks

The active specification tree contains **297 documents** (285 active story/rule
specs and 12 navigation-only indexes), **481 stories**, and **1,587 formal
rules** catalogued in [spec-catalog.json](spec-catalog.json), with all **67 PRD
subsections** mapped in [requirements.json](requirements.json). Handwritten
Dafny proof files total **176** (141 under `spec/` and 35 under `apps/` and
`packages/`), with **0** proof axioms, assumes or shortcuts, **90** `//@`
verified TypeScript contracts (all 90 locked in `spec/lock.json`), and **0**
unproved proof exceptions (`spec/lock.json#unproved` empty).

The unit-level baseline receipts in
[current-proof-coverage.json](validation/full-tree/current-proof-coverage.json)
and the November `formal/*-verification.json` reports preserve the 14 November
2026 specification-only baseline (`9fe3682f`: 104 specs, 94 Slop proof-bearing
units + 1 scaffold unit, 4,946 proved obligations). The unmodified whole-tree
`pnpm check` subsequently passed at develop `886ed0a8f` in CI run 47605505065:
292 documents, and 29,751 obligations in 370 units (280 spec units + 90 `//@`
source units) all proved, with no simulated-only exception (recorded under
`wholeTreeCheck` in `current-proof-coverage.json` and `current-generation.json`).
Later additions to the 297-spec tree require their own full `pnpm check` run,
and the legacy-equivalence review remains open.
[Current proof coverage](validation/full-tree/current-proof-coverage.json) · [Current generation and types](validation/full-tree/current-generation.json)

The registry composition and project closure-consent receipts contain 14
passing obligations. The new-project setting
starts unchecked. Current project identity, revision, enforcement and
clearance govern work discovery and activation. Paused projects with usable
clearance can still serve generated skill bytes for inspection.
[Registry proof](validation/source-coverage/project-composition-fences.json) · [Consent proof](validation/source-coverage/project-closure-consent.json)


The toolchain uses Node 26.13.1, Quint 0.33.1 and Dafny 4.11.0. Exact commands,
source hashes, finite budgets, outcomes and retained logs are recorded in the
following files.

- [Legacy verification](legacy-validation.json) records successful typechecking
  and seeded named-test runs for all 473 original models. Those runs reported 4,160 passing named tests.
- [Root and journey proofs](root-proofs.json) and
  [journey verification](journey-verification.json) record the active browser,
  account, contributor and Points results.
- [Coverage verification](coverage-verification.json) records the final
  listing, full-width payment projection and presentation checks.
- [Security verification](security-verification.json) records admission,
  private-case, Slopbot and operations results.
- [Financial verification](financial-verification.json) records exact arithmetic,
  composed journeys and financial proof results. The independent BigInt
  differential check covered 11,027 comparisons, including 256-bit values.

Handwritten proof files sit beside their owning specifications. They supply
induction or set-membership reasoning through the checked Vibestack proof
pipeline. Source code, generated core, cache and acceptance files remain
separate. No proof exception has been accepted for this migration.

The focused reports count proved obligations once per current source unit.
The browser, backend, contributor and Points units have 967 proved obligations.
The security, Slopbot and operations units have 741. The account and email
models account for 233 of the first total. Their directed journeys
cover current-session sign-out, targeted revocation, exact expiry, closure
and reopening, and sign-in consent preservation. The wallet journeys covered
69 events across seven cases, and all 90 wallet obligations proved after
adding lemmas for predecessor ordering and unique consumption and authorization.
[Wallet proof results](validation/journeys/wallet-registration-helper-proofs.json)

The repaired referral journeys covered 182
events across 36 cases, reaching all 40 transitions and 11 goals. Two random
seeds also reached every transition and goal in the amended referral units,
including settlement after UTC-day rollover.

The baseline money proof verified multiplication by one for arbitrary-width
amounts and left four laws open for division and fee conservation. The complete
38-obligation money proof below supersedes that result.
[Baseline money proof](validation/finance/multiply-one-verified/verification.json)

The completed model and simulation stages checked all 64 baseline documents.
The 54 executable units passed invariant simulation, with 200 reachability and
guard results and 23,556 generated TypeScript replays. Replay covers the
sampled traces and definitions with available standalone inputs. The report
lists the definitions without standalone comparison.
[Full-tree simulation and replay](validation/full-tree/model-simulation-replay.json)

The assembled 71-document baseline generated successfully and passed both VibeLang
typechecks. Baseline and focused results together replayed 23,813 traces across
all 61 executable models in that baseline. The integrated report lists the inputs
carried forward and the focused substitutions. The template tool suite passed
34 tests and the greeting app passed three. The greeting's conformance driver
also passed a directed journey, five malformed-input cases and 1,000 walks. The scratch checkout initially
lacked its design-package dependency link. After restoring the installed
link, the full rerun passed.
[Integrated generation and test results](validation/full-tree/integrated-generation.json)

The baseline full-tree command ran validation through tests and conformance.
The two input manifests identify the model and proof bytes at their respective
stages. The baseline tool reported 2,284 proved and 64 unproved obligations.
Dafny reached time limits on buyback, referral accrual and referral publication.
Its fourth error was a generated name collision in destination recovery, since
corrected and fully proved. Baseline review reported no story without rules
or rule without Quint.
[Baseline summary](validation/full-tree/baseline-summary.json) · [Raw baseline results](validation/full-tree/baseline-check.json) · [Proof inputs](validation/full-tree/proof-stage-inputs.json)

The baseline integrated proof inventory counts exact-source results once across
its full-tree and focused runs. It records 2,644 discharged and 62 open obligations
across 69 of 72 units. The three timed-out units have no complete verdict.
The reports retain the exact clauses and raw diagnostics. Specification review
and approval remain pending.
[Baseline proof inventory](validation/full-tree/integrated-proof-inventory.json) · [Review status](validation/full-tree/integrated-review.json)

## Continuing proof and source audit

The 14 November source updates cover provisional EVM token vault funding,
member-owned referral names, public referred projects and the two manual
release options. They also record the production analytics beacon's same-origin
reporting requirement.
[Approved source paragraphs](validation/active-proof/source-policy-delta.json)

- Manual release coverage distinguishes an omitted full lane from a passing
  receipt. The release machine still requires both inventories, common gates
  and the exact selected browser and proof evidence. All 63 obligations and
  four reachability goals passed.
  [Release coverage results](validation/source-coverage/release-coverage.json)
- Provisional vault setup checks creation replacement, finality and exact
  deposit evidence. All 107 obligations proved.
  [Provisional vault results](validation/source-coverage/provisional-vault.json)
- Referral names retain the original immutable account after replacement and
  at the five-name lifetime cap. The browser scopes each save to one mounted
  lifetime. All 33 obligations proved, 60 traces replayed, and five reachability
  goals were witnessed. The later bare referral path adds two proved laws
  for opening Settings without a lookup and refusing unsafe methods.
  [Referral route update](validation/source-coverage/referral-link-route.json) · [Referral settings and registry results](validation/source-coverage/referral-links.json)
- Contributor command completion preserves the first failure through both
  cleanup boundaries. Skill authority has bounded transport retries and
  separate static, contributor and reviewer admission. All 50 obligations
  across the two units proved. Local receipt completion preserves the first
  valid writer. A lost optional trace response preserves the original digest,
  and PR-opened evidence uses its own authenticated run. Those two units
  discharged all 113 obligations. The session exchange discharged 107 more,
  including expiry, assertion consumption, lost responses and actor identity.
  Installation discharged all 152 obligations, including same-byte updates,
  owned cleanup, and a committed target whose readback failed.
  [Command proof](validation/source-coverage/command-completion.json) · [Skill authority proof](validation/source-coverage/skill-authority.json) · [Local receipt](validation/source-coverage/local-receipt.json) · [Run evidence](validation/source-coverage/run-evidence.json) · [Session exchange](validation/source-coverage/session-exchange.json) · [Installation proof](validation/source-coverage/installation-lifecycle.json)
- Report details clear on account changes and support independently mounted
  siblings. Snapshot consumers cannot detach another lease or have a stale
  response overwrite a newer request. All 67 obligations proved.
  [Browser ownership results](validation/source-coverage/browser-ownership.json)
- Batched deposits retain signed intent and recover an uncertain handoff before
  checking exact chain evidence. Payment jobs scope failures and retries to
  their own network and run identity. All 78 obligations proved.
  [Deposit and job results](validation/source-coverage/deposit-jobs.json)
- Payment dispatch tracks attempt and lease identity independently of confirmed
  vault receipts. A finalized scanner event can atomically settle an actor-owned
  reserve using a historically authorized wallet without a local attempt.
  Direct payment rails retain their separate attempt requirements. The exact
  five-unit dependency set discharged all 324 obligations. Fourteen directed
  groups and 54 generated replays passed. Native D1 atomicity and overlapping
  conflicting-event delivery still require conformance.
  [Dispatch evidence](validation/source-coverage/payment-dispatch.json) · [Canonical settlement proof](validation/source-coverage/canonical-vault-settlement.json)
- Slopbot review claims expire before takeover. Stale workers cannot record
  completion, and the new claim preserves retry history. All 26 obligations
  proved.
  [Review lease results](validation/source-coverage/review-lease.json)
- Solana payment discovery verifies the RPC genesis before touching its
  backlog. The frozen interval advances oldest first under a generation and
  revision fence. All 22 obligations proved, and the directed check drained
  an interval over a real 1,000-signature page boundary.
  [Solana scan results](validation/source-coverage/solana-scan.json)
- Durable keeper requests share one active run. A staged transaction retains
  exact bytes and its bounded native liability through restart and retry.
  All 66 obligations proved.
  [Durable keeper results](validation/source-coverage/keeper-lifecycle.json)
- Settlements retain exact receipts and amounts by obligation alongside prior
  unrelated payments. The allocation model applies the approved purpose-specific
  split. All 42 vault obligations proved, including conservation and positivity.
  [Settlement journeys](validation/active-proof/settlement/settlement-history-models.json) · [Vault proof](validation/active-proof/settlement/vault-complete.json)
- Shared money proves exact addition, covered subtraction, and value order for
  arbitrary-width amounts with zero padding. All 38 obligations proved, including
  long division bounds and reconstruction, and both fee conservation laws. Fixed
  floor-halving proves exact quotient, parity and order independently.
  [Shared money proofs](validation/active-proof/money-unit-gap/verification.json) · [Floor halves](validation/finance/half-proof.json)
- Monthly settlement discharged all 73 obligations. Largest-remainder
  allocation discharged all three obligations, including full pool
  conservation for arbitrary-width amounts across eligible recipients.
  A separate BigInt oracle agreed with all 42 directed cases.
  [Monthly proof](validation/active-proof/settlement/monthly-with-complete-allocation.json) · [Allocation proof](validation/active-proof/settlement/allocation-complete.json) · [Allocation replays](validation/active-proof/settlement/allocation-complete-replay.json)
- Vault registration binds finalized evidence to the exact reviewed creation.
  Snapshot writes recheck the registered deployment and reject regressions in
  each cumulative counter. Solana checks its genesis before reading totals.
  All 62 obligations proved.
  [Vault snapshot results](validation/source-coverage/vault-snapshots.json) · [Solana main promotion](validation/source-coverage/solana-main-promotion.json)
- A live Robinhood buyback recovery tick can report the exact finalized RPC
  observation in its private summary. The promoted checks verify the expected
  Worker revision and exact block against an independent trusted RPC. All six
  obligations passed, including omission from receipt-only runs.
  [RPC proof](validation/active-proof/finance/buyback-rpc-main-proof.json) · [Promotion source comparison](validation/active-proof/finance/buyback-rpc-main-source.json)
- Referrals and buyback preserve filing identity, posting history and the
  pinned bridged quantity. The repaired models replayed 210 traces. The
  distributor proof discharged all 146 obligations against its recorded
  dependency bytes. Buyback discharged all 94 obligations, including the exact
  floor-half purchase and burn bound.
  [Repaired journeys](validation/finance/referral-buyback-repaired-models.json) · [Distributor proof](validation/finance/referral-distributor-proof-complete.json) · [Buyback proof](validation/finance/buyback-proof-complete.json)
- Referral accrual discharged all 191 obligations with the 38 checked shared
  money obligations. This checks ordered filing, pinned inputs, and cumulative
  project and program caps.
  [Accrual proof](validation/finance/referral-accrual-proof-complete.json)
- Referral publication discharged all 287 obligations. Voiding the latest
  unclaimed root preserves recorded wallet pins, cumulative amounts and
  previously settled gas.
  [Publication proof](validation/finance/referral-publication-proof-complete.json)
- Slopbot work-unit value inference discharged all 90 obligations, including
  reservation of at most three attempt slots per key and live authority
  before each provider call. It replayed 18 generated traces and passed 18
  directed groups for retained responses and publication fences.
  [Inference results](validation/source-coverage/slopbot-value-inference.json) · [Source crosswalk](validation/source-coverage/slopbot-value-inference-crosswalk.json)
- Slopbot webhook delivery discharged all 50 obligations. Separate retained
  value and reopen records fence changed payloads even when an ordinary
  delivery receipt may be released after a lost acknowledgement.
  [Webhook proof and replays](validation/source-coverage/slopbot-webhook-delivery.json)
- Private report screening discharged all 39 obligations and reached all
  five named outcomes. Directed checks covered claim takeover, exact duplicate
  evidence, stale completion, version replacement and private routing.
  [Screening proof and replays](validation/source-coverage/private-report-screening.json)
- The forwarding model discharged all 94 obligations. Reporter authorization
  and the durable send claim gate the exact retained version. A lost response
  retains the pending submission until a bounded listing reconciles its
  canonical advisory. The receipt owner discharged all 23 obligations after
  forwarding moved to its dedicated model.
  [Private intake proof](validation/source-coverage/private-intake-receipt-owner.json) · [Forwarding proof and directed cases](validation/source-coverage/private-forwarding.json)
- Points recovery discharged all nine obligations. Reconciliation keeps the
  exact award revision prefix and the union of complete source coverage, even
  when a newer copy has coverage changes alone.
  [Points recovery proof and replays](validation/source-coverage/points-recovery.json)
- The promoted historical Points collector discharged all 68 obligations.
  Its model checks exact campaign recovery, quota stops, durable progress,
  request ceilings and the verified handoff to the correction process.
  [Quota recovery proof and traces](validation/source-coverage/points-quota-recovery.json)
- Mainnet escrow qualification discharged all 147 obligations and reached six
  named outcomes. Exact network, vault and review evidence gates activation,
  and an uncertain attempt stays durable until exact finality is checked.
  [Qualification proof and replays](validation/source-coverage/escrow-qualification.json)
- Ranked snapshot validation discharged all ten obligations and passed 29
  directed groups. It checks hydration identity, coverage and payment-basis
  eligibility, including the exact pre-cutoff review boundary.
  [Ranked snapshot evidence](validation/source-coverage/ranked-snapshot.json)
- Browser direct-bounty prompt ownership discharged all 92 obligations.
  Seven native Quint witnesses and 250 replays exercised stale wallet replies,
  durable prompt identity and the backend-verification request boundary.
  [Browser prompt proof](validation/active-proof/frontend/direct-bounty-prompt-proof.json)
- The referred-project list discharged all six obligations and replayed 20
  generated traces. The current legacy query lacks a retirement filter. The
  specification uses public registry eligibility to follow the supplied
  visibility rule.
  [Referred-project list evidence](validation/source-coverage/referred-projects.json)
- The direct standard private-award journal discharged all 101 obligations.
  Five native Quint witnesses distinguish retained EVM legs from the atomic
  Solana transfer and exercise receipt replay and recovery.
  [Direct award proof](validation/active-proof/settlement/direct-bounty-proof.json)
  The generic one-receipt model refuses the standard direct rail. All 110
  payment obligations and 27 atomic vault composition obligations passed on
  the updated inputs.
  [Rail ownership proof](validation/source-coverage/settlement-rail-ownership.json)
- Direct-award fee accounting discharged all 14 obligations. A finalized fee
  can establish received cash while the researcher leg is outstanding.
  Buyback eligibility waits for complete award evidence and the actual fee
  receipt time. The pinned worker uses the preparation date as its cutoff.
  [Fee accounting proof](validation/active-proof/finance/direct-bounty-income-proof.json) · [Source comparison](validation/active-proof/finance/direct-bounty-income-source.md)
- Reserve release discharged all 146 obligations, including conservation after
  an exact partial settlement and the dependent step condition.
  [Reserve proof](validation/active-proof/settlement/reserve-complete.json)
- With the final shared money proof, the current inputs discharged 450
  obligations across exact halves, buyback, the referral distributor, reserve
  release and vault snapshot recovery. The current browser, release, terms
  and contributor-allocation reruns also discharged all 148 obligations.
  [Financial reruns](validation/full-tree/current-financial-proofs.json) · [Other reruns](validation/full-tree/current-residual-proofs.json)

The structural inventory accounts for all 473 retained models, 5,800 legacy
actions and 4,962 legacy scenarios. The detailed crosswalks map the reviewed
subset to exact successor rules and record partial or missing semantics.
The coverage audit is still open; the whole-tree check at `886ed0a8f` is recorded above.
[Structural inventory](validation/source-coverage/structural-inventory.json) · [Focused crosswalk](validation/source-coverage/focused-crosswalk.json) · [Settlement crosswalk](validation/source-coverage/settlement-crosswalk.json)

## Additional source refinements

The later-main review made journal publication and historical corrections
explicit. Publication requires a canonical exact prefix and checks the current
public revision at commit. Corrections recheck the current predecessor and
protected financial history in the canonical append and treat an applied
manifest as replay after revocation. Targeted Quint simulation and TypeScript
replay reached all nine goals, and nine directed assertions passed. The
publication proof establishes all 37 obligations, including exact-prefix
transitivity across canonical and public state changes. Historical corrections
proved all 18 obligations after adding a checked filter and exact 30-Point
allocation proof. The proofs cover the protection race, unchanged aggregate
weight and replay after revocation.
[Points evidence](validation/points/targeted.json) · [Publication proof](validation/points/publication-proof.json) · [Correction proof](validation/points/corrections-proof.json)

The local Solana stages require a fresh owned validator receipt for each
shell stage and a confirmed local funding result before tests. The command
supervisor distinguishes interruption, the grace period, same-group escalation
and cleanup confirmation. The caller retains the first failure and waits for
owned validator stop before removing its acceptance ledger. The proof pass
identified two missing constraints. Interruption preserves a prior nonzero
status and stage progress stays within the current stage. All 76 obligations
proved after these changes. Three named Quint witnesses and 65 generated-core
events across five journeys passed in the focused checks.
[Local validator proofs](validation/journeys/local-validator-proof.json) · [Quint witnesses](validation/journeys/local-validator-witness.qnt) · [Generated-core journeys](validation/journeys/local-validator-stages.json)

Keeper reconciliation requires an exact chain preflight for the selected
endpoint, revision and deployment before any work. Receipt processing records
whether it failed during scanning, evidence verification or indexing.
Operational summaries contain fixed labels and aggregated counts, and healthy
or waiting work stays silent. These models preserve the keeper's identity,
budget and journal across RPC changes. All 40 keeper obligations proved. The
focused checks passed 210 simulation replays and 24 directed cases.
[Keeper rules](../spec/settlement/keeperScan.md) · [Keeper evidence](validation/journeys/keeper-delta-final.json)

A signed reserve release keeps the reviewed amount, request and attempt
identity across new chain observations and owner rotation. An exact finalized
failure retires the attempt for a fresh review, while an unfinalized or
mismatched result keeps it pending. A later competing finalized settlement
blocks release. The five named Quint journeys, 70 generated-core events and
100 seeded TypeScript replays passed on the repaired model. The adapter must
supply authenticated evidence for the retained deployment. An owner rotation
that changes the current deployment can make the pinned route refuse that
read, so deployment-changing rotations need shell conformance. The exact
reserve proof run discharged 141 of 146 obligations. The checked lemmas
prove that a retired attempt identity cannot be reused, equivalent padded
monetary values bind the same approval, and finalization returns the entire
untouched reserve. Five clauses remain open for amount validity, conservation
and dependent step preservation. Dafny reported zero tool errors or exhaustion
for that run.
[Reserve release evidence](validation/finance/reserve-release-signed-handoff.md)

Private-award destination recovery now requires a retired request to retain
renewed consent and exact retirement evidence before publishing a successor.
The proof pass found the missing reachable-state fact and a parameter that
shadowed its generated Dafny function. The repaired model proved all 20
obligations, replayed 200 traces and passed 11 directed events.
[Destination recovery evidence](validation/finance/recovery-current.json)

Slopbot measures the seven-day window from the first durably recorded
maintainer notice. An exact current review and timeline are required before
a label. A confirmed maintainer action, superseded source, upheld appeal or
verified reopen resolves the hold. Restricted projects can receive the
approved security comment and confirmed scam label. The new model passed 46
directed cases, including late or missing notice evidence, changed source,
pre-window and exact-deadline labeling, and the label-removal race. All 137
obligations proved. Quint reached all seven goals and generated TypeScript
agreed on 100 general traces and four directed reachability traces.
[Slopbot closure verification](validation/journeys/closure-final.json)

## Guard diagnostics

The simulation report may list guards it did not observe refusing an event.
`canChangeDestination` and `canObserveAvailability` deliberately accept an
observation in every state; their trusted adapters own sender and evidence
validation. `canAuthenticate` and draft `canOpen` require positive authenticated
identities. Release `canConfigure` requires Candidate and
`canObserveBranchHead` requires a positive source identity. The baseline
closure guard diagnostics predate the exact-source and maintainer-hold model.
The focused closure report covers those current inputs.
[Baseline diagnostics](validation/full-tree/model-simulation-replay.json)

## Acceptance boundaries

[requirements.json](requirements.json) retains and maps all 67 PRD subsections.
[model-map.json](model-map.json) retains all 473 original models' source
entries, state declarations, actions and named scenarios (53 with `noSuccessor`,
of which 28 have 0 open gaps in [legacy-reconciliation.json](legacy-reconciliation.json)).
[legacy-reconciliation.json](legacy-reconciliation.json) reconciles all 9,816
legacy actions and scenarios (`5,892` `rule`, `1,867` `abstraction`, `2,057`
open `gap`). Closing the remaining open legacy gaps requires per-transition
spec additions, Dafny proofs, and conformance coverage.

Product implementation is live across the workspace packages (`apps/*` and
`packages/*`). At develop `886ed0a8f` (CI run 47605505065), the unmodified
whole-tree `pnpm check` passed across all 292 documents and proved all 29,751
obligations in 370 units (280 spec units + 90 `//@` source units) with 0
simulated-only exceptions. Following subsequent additions to the 297-spec tree
(285 active specs, 12 navigation-only indexes; 481 stories, 1,587 rules; 176
`.proof.dfy` files), `spec/lock.json` holds 291 recorded specs and all 90 `//@`
contracts with 0 unproved exceptions pending the next full `pnpm check` run.

Remaining conformance drivers, open legacy gaps, and live external evidence
(provider runs, multi-client agent-client release records, hosted EVM testnet
failed-recipient and Solana devnet/mainnet qualification, first production SLOP
buyback receipt, and maintainer MVP completion recording) remain governed by
[the migration acceptance contract](../docs/migration.md#implementation-acceptance-contract).
PRD STATE-01 through STATE-05 remain open until those equivalence, conformance,
and live external evidence gates are complete.
