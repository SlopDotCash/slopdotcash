# Slop specification migration

The `develop` branch (originally created as `vibestack`) starts a new Git history from the Slop Vibestack template.
The initial commit carries that template, the pinned Slop requirements, formal
models and migration evidence. Git requires a commit before a branch can be
pushed. The old application remains on its existing branches.

## Sources

The source manifest pins every repository and commit. The requested `develop`
branch resolves to this repository's `development` integration branch. Its PRD
is byte-identical to the PRD at the matching `main` commit. The source manifest
records both current revisions and preserves the original requirements pin.
The PRD snapshot and Slop contribution and agent policies remain under `docs/`.

The user's 13 November 2026 decision overrides one sentence of the source PRD.
New project drafts start with automatic closure unchecked. Missing saved
consent is false. Existing project consent stays as recorded.

The owner's 4 December 2026 decision (#4069) overrides the PRD's "Payouts
links to wallet management when needed" (section 3) and "register a wallet if
needed" (section 4, contributor journey step 7). A member claims a reserved award from Payouts
without setting up a wallet first: the claim registers and confirms a wallet
of the award's family in the same dialog and never replaces a confirmed
address (`spec/frontend/walletConsent.md`, "Story: Claim a reserved award from
one link").

The owner's 6 December 2026 decision overrides the PRD's "The homepage shows
no Points leaderboard" and "Points are not shown as a public score" (section
7). Home shows the top ten contributors while the published standings were
collected within the last 36 hours, and every public ranking leaves out the
owner accounts `shawmakesmagic` and `lalalune` and ranks everyone else among
themselves (`spec/frontend/presentation.md`, "Story: See who is contributing
now on Home"; `spec/frontend/projections.md`, "Story: Read public standings
without the owners' own accounts"). Points, shares, payouts, frozen months and
prize pot standings are unchanged.

The owner's 11 December 2026 decision extends ordinary contributor payouts.
On 12 December the owner required a separate opt-in before Slop publishes
an automatic payout signature on chain. Existing and new signatures start
with reuse off. The contributor can opt in once for the effective claim
on each signed chain without signing again. The attester can then bring
that proof to reviewed ordinary vaults on that chain. Withdrawal or an
authorized replacement stops further reuse. Legacy deployments still
require their original proof. A saved address or a prior transfer confers
no authority. See [wallet registration and consent](../spec/backend/wallets.md),
[the signer rules](../spec/settlement/signer.md) and
[the payout flow](../spec/frontend/walletConsent.md).

Current policy includes November's repository-append flow, line-weighted
implementation Points, the separate contributor allocation, buyback rules,
referral reactivation conditions, custom referral links, public referred
projects, provisional EVM vault funding and manual release coverage options.
Earlier snapshots remain in the original project history.

## Vibestack tooling

`vibestack/`, `SPEC.md`, the agent skills and the root engineering
configuration are vendored from the reviewed `lalalune/vibestack` source
snapshot commit `b7f1827be748d4a97aee094d9961371d553012a7`. The vendor update takes
the delta from `e4e2ab38f761897657c918f073e19114874b37ff` and retains Slop's
product, verification and release configuration. The readiness audit compared Slop `development` at
`87a26cc9844d04709e851686609c86f853e11678`, whose PRD has SHA-256
`8d62e02c652df461631512e39cb00a2079bcadcc19d75f51799fc047e69cbfd5`. The
retained PRD snapshot and source manifest keep their recorded pin until the
requirements catalog is repinned.

These local patches differ from that commit:

| Patch | Files | Reason |
| --- | --- | --- |
| Guide and license | `vibestack/README.md`, `vibestack/LICENSE` | The upstream README with links rebased to `../`; the root README describes Slop |
| Design token export and token-aligned Studio/fixture classes | root `package.json` export `./design/tokens`, `vibestack/design/test/design.test.ts`, `vibestack/studio/src/page/*.tsx` | `@repo/ui` tests its colors with the upstream-exported `contrast` function from `vibestack/design/tokens`; `design.test.ts` adapts `shadow-sm`/`shadow-lg` in the empty-scale lint fixture, and Studio's page maps 18 Tailwind utility classes (`z-30`/`z-40`, `leading-normal`/`leading-relaxed`, `font-normal`, `shadow-sm`/`shadow-lg`) to Slop's `tokens.json` scales |
| Workspace packages | `pnpm-workspace.yaml`, `eslint.config.js`, `knip.config.js` | The catalog adds the component, icon and font dependencies of `packages/ui` and `packages/design-system`. `packages/contracts` is a workspace package with native Foundry and Rust tasks |
| Lint policy | `eslint.config.js`, `AGENTS.md`, `CONTRIBUTING.md` | Slop keeps signer custody, frozen-source exclusions, package exports and UI-driver rules, enforces `packages/frontend/**/*.{ts,tsx}` under the `tsx` rules, and holds zero comment or effect ratchets (`commented = {}`, `scheduled = {}`) |
| Task graph | `turbo.json` | `@repo/ui#gen` waits for the root `gen` that writes the request states its stories read, which a fresh install otherwise races; `@repo/contracts` tasks; `//#formal:check` |
| Native setup | `.github/actions/setup/action.yml`, `.github/workflows/ci.yml` | Keep the reviewed validator image; install libcurl headers and the SHA-pinned Agave program builder without shadowing that validator |
| Branches and package links | `.github/workflows/ci.yml`, `.github/workflows/fuzz.yml`, `package.json` | CI runs on `develop`, `development` and `main`, and the nightly fuzz run targets the default branch (`develop`); the root package keeps the name `vibestack`, which the tools and workspace packages import, and drops upstream's repository, homepage and bug links |

`AGENTS.md` includes the Slop specification migration section, which names
`lucide-react` as the single icon library and keeps pull-request narratives
true to their diff. `.github/workflows/release.yml` is not vendored.

## Ownership

| Area | Specification | Eventual shell boundary |
| --- | --- | --- |
| Browser | `spec/frontend/` | React, routes, accessible controls, account-owned requests and session storage |
| Accounts and registry | `spec/backend/` | GitHub authentication, D1 transactions, immutable identity, wallet signatures |
| Contribution | `spec/contributor/` | Canonical template rendering, filesystem installation, agent-client workflow, optional upload |
| Slopbot | `spec/slopbot/` | GitHub webhooks, provider calls, sandbox execution, labels and qualified closure |
| Points | `spec/points/` | GitHub collection, immutable source evidence, journal and projection publication |
| Security | `spec/security/` | Repository acquisition, private R2, D1 case transactions, current role checks |
| Settlement | `spec/settlement/` | Owner wallets, chain RPC, exact finalized evidence, scheduled reconciliation |
| Received fees | `spec/fees/` | Narrow fee-wallet signer, quote inspection, journal, bridge and swap reconciliation |
| Operations | `spec/operations/` | Inbox, delivery provider, backups, release and environment isolation |
| Composition | `spec/frontend/composition.md` | Account changes across browser children |

All product specs live in the single root tree. These areas are domain
ownership boundaries of the application packages `apps/backend`,
`apps/operations`, `apps/security`, `apps/contributor`, `apps/points`,
`apps/slopbot`, `apps/settlement` and `apps/fees`, beside the route shell
`apps/app`, the page package `packages/frontend`, which owns `spec/frontend/`
and gives the shell its pages, reads and actions, and the shared packages
`packages/platform`, `packages/ports`, `packages/contracts`, `packages/ui` and
`packages/design-system`. When
implementation starts, a matching `apps/<name>` or `packages/<name>` owns that
area under Vibestack's normal generation rules. Cross-area rules use imports
and composed machines, and the generated core owns product state.

```mermaid
flowchart LR
  GitHub[GitHub identity and accepted work] --> Backend[Accounts and registry]
  Backend --> Contributor[Contributor workflow]
  Contributor --> Slopbot[Review and appeals]
  Slopbot --> Points[Points and source journal]
  Points --> Monthly[Monthly allocation]
  Security[Admission and private reports] --> Backend
  Security --> Award[Human award decision]
  Monthly --> Settlement[Vault and payment composition]
  Award --> Settlement
  Settlement --> Fees[Received fees and buyback]
  Backend --> Frontend[Account-owned browser views]
  Settlement --> Frontend
  Security --> Frontend
  Operations[Notices, recovery and release] --> Frontend
```

Product implementation is live across the workspace packages (`apps/app`,
`apps/backend`, `apps/contributor`, `apps/fees`, `apps/operations`,
`apps/points`, `apps/security`, `apps/settlement`, `apps/slopbot`, and shared
`packages/*`) against the 292-document specification tree (280 active specs, 12
navigation-only indexes; 466 stories, 1,537 formal rules), backed by 174 Dafny
proof files (139 under `spec/`, 35 under `apps/` and `packages/`), 90 `//@`
verified TypeScript contracts, and the carried migrations, skills and assets
pinned in `frozen.json`.

## Frontend parity

Each route on `develop` (`packages/frontend/src/app/registered.tsx` and
`packages/frontend/src/app/extraRoutes.tsx`), its `main-old` counterpart
(`bd8ab0f67`), its Vibestack spec and its page in `packages/frontend`.

| Address | Legacy screen | Spec (`spec/`) | `packages/frontend` | Gap |
| --- | --- | --- | --- | --- |
| `/` | `HomePage` in `App.tsx`, `SecurityOffer` | `app`, `frontend/presentation`, `poolListing`, `views` | `screens/home` | None (home Points leaderboard removed, non-Points rewards listed) |
| `/how-it-works` | `PublicPages`, `PointsRules` | `frontend/projections`, `vaultLocks`, `points/scoringPolicy`, `slopbot/categories` | `screens/public` | None |
| `/sponsors` | `SponsorsPage` | `frontend/poolListing`, `projections`, `views` | `screens/public` | None |
| `/cycles`, `/cycles/:project/:cycle` | `CyclePages`, `ProjectLeaderboard`, `VaultPaymentHistory` | `frontend/views`, `projections`, `rankedSnapshot`, `paymentHistory`, `snapshotCache` | `screens/cycles` | None |
| `/points` | `PointsPage` in `Points.tsx` | `frontend/projections`, `rankedSnapshot`, `requests`, `routes` | `screens/points` | None (titled "Contributors", Points hidden) |
| `/account`, `/wallet`, `/points?x` | `AccountPage`, `InboxEmail`, `ReferralCode`, `TraceCollection` | `frontend/presentation`, `walletConsent`, `referralSettings`, `backend/email`, `xConnection` | `screens/account`, `referrals` | None |
| `/login` | `LoginPage` in `Points.tsx` | `backend/accounts`, `frontend/composition` | `screens/account` | None (browser-bound sign-in ported) |
| `/earnings` | `Earnings`, `PayoutRows`, `PayoutConsent`, `ContributorAllocation`, `ReferralClaims` | `frontend/projections`, `walletConsent`, `referralSettings`, `settlement/publicRecords` | `screens/payouts` | None (`ContributorAllocationRow` rendered on `/earnings`) |
| `/inbox` | `Inbox`, `InboxEmailAction`, `IncompleteAssessments`, `PointsDisputes`, `PrivateReportSummary` | `frontend/navigation`, `emailAction`, `reportDetails`, `operations/notifications`, `slopbot/assessmentInbox`, `points/disputes` | `screens/inbox` | None |
| `/admin` | `Admin`, `AdminProjectEnforcement`, `AdminVetting`, `GeneratedSkillPreview` | `frontend/navigation`, `backend/projects`, `security/enforcement`, `admission`, `fees/feeReport` | `screens/admin` | None |
| `/projects/new` | `ProjectProposalPage`, `ProjectSetupStatus`, `PendingProjectApplications`, field components | `frontend/presentation`, `projectDrafts`, `backend/projects`, `closureConsent`, `referralCodes` | `screens/setup` | None |
| `/vetting-evidence` | `VettingEvidence` | `frontend/navigation`, `security/evidence`, `privacy` | `screens/admin` | None |
| `/security` | `SecurityBounty`, `DirectBountyPayment`, `SolanaBountyPayment`, `SolanaBountyRecovery`, `BountySubmittedPayments` | `security/cases`, `privacy`, `frontend/directBountyPrompt`, `solanaBountyPrompt`, `walletAttempt` | `screens/security` | None (owner spam mark ported) |
| `/projects/:project` | `ProjectPage`, `ProjectWork`, `EscrowFunding`, `PublicVaultFunding`, `OwnerAwards`, `OwnerCommitment`, `OwnerReserveRelease`; bounty-only `ProjectBountyFunding` | `frontend/projections`, `poolListing`, `views`, `projectLinks`, `rankedSnapshot`, `ownerMonthly`, `paymentHistory`, `vaultLocks` | `screens/projects`, `screens/funding` | None (wanted issues first ported; `ProjectRiskFlag` stays unmounted as on `main-old`) |
| `/projects/:project/manage` | `ProjectUpdatePage`, `OwnerVaultSetup`, `VaultActions`, `VaultMonthLock`, `AutomaticMonthlyPayment` | `frontend/projectDrafts`, `readyLabelForm`, `ownerVault`, `provisionalVault`, `batchedDeposit`, `monthLock`, `ownerMonthly` | `screens/setup/update`, `screens/funding/vault` | None (integration branch and submission fee settings ported) |
| `/projects/:project/security` | `SecurityBounty`, `PrivateReportForm`, `ReportProofFields`, `ProjectSecuritySettings`, `SecurityProgramEditor`, `OwnerBountyVault` | `security/program`, `terms`, `intake`, `frontend/drafts`, `reportDetails`, `ownerMonthly` | `screens/security` | None (proof-of-concept file upload ported) |
| `/contributors/:login` | `ProfilePage`, `Profiles` | `frontend/views`, `rankedSnapshot`, `points/profiles`, `penalties` | `screens/profiles` | None (Points hidden, verifiable evidence ported) |
| `/fee/:owner/:repo/:number`, `/fee/report/:case` | `SubmissionFeePage`, `SubmissionFeePay`, `ReportDepositPage` | `app`, `frontend/feePages`, `backend/submissionFeeTerms` | `screens/fee` | None |
| `/deposit` | `StandingDepositPage` | `fees/submissionFeeStandingDeposits` | `screens/fee`, `app/extraRoutes` | None |
| `/requested` | `RequestedReposPage` | `frontend/requestedRepos`, `backend/repoRequests` | `screens/requested` | None |
| `/record`, `/receipts`, `/referrals`, `/buyback`, `/october-allocation`, `/sponsored-pools`, `/privacy` | `RecordPage`, `ReceiptsPage`, `RecordTermsPage` | `frontend/routes`, `operations/recordPublication` | `screens/public`, `app/extraRoutes` | None |
| Any other | `NotFound` | `app`, `frontend/routes` | `app` | None |

Shared pieces map to `spec/ui/`: `Operations` copy controls to `copy`,
`Presentation` badges and disclosures to `status` and `controls`, and
`ChainIcon` to the `NetworkMark` component of `packages/ui`.

## Coverage records

`formal/requirements.json` retains every PRD subsection's complete source text,
line range and owning spec paths. `formal/model-map.json` inventories every
legacy model, source mapping, action, scenario and digest, with its destination
area. `reference/slop-main/formal/` preserves the original models and inventories.
`reference/slop-main-delta/` retains six later legacy model inputs with separate
verification and successor mappings.

A mapped source establishes traceability. Equivalence requires a reviewed
transition-by-transition comparison or refinement proof. Legacy scenarios must
also run through the new entry points once the shell exists. The model map
keeps this obligation visible for every original model.

The active specs describe external observations through explicit parameters.
Their eventual adapters must verify identity, authority, signatures, exact
bytes, current revisions and finality before producing those events. Formal
proofs of those parameters' consequences do not verify the external facts.

The generated event decoder checks structure and invariants. The trusted shell
authenticates the sender and obtains authorization and evidence facts from
their owning services. Fields such as `moderator`, `freshAuthority`,
`receiptMatches` and `finalized` must be computed from those verified records.
A request body cannot assert them on the caller's own behalf. Each eventual
adapter journey must include a forged-fact request and a role-revocation race.

## Verification and acceptance

Use Node 26, the pinned pnpm workspace and Dafny 4.11. Run `pnpm install` and
`pnpm check`. The check parses and typechecks Quint, explores invariant and
reachability traces, replays the generated core, proves obligations, checks
types and runs existing journeys. The review stage retains new rules for
human sign-off. A full toolchain run uses `pnpm verify`, which includes
`pnpm formal:check`. That check fails when a spec has no catalog entry or
requirement owner, a recorded path or digest is stale, a requirement owner
names no story or rule heading of its spec's catalog entry, or a legacy model
has neither a candidate successor naming one of its actions nor a recorded
`noSuccessor` reason. Each requirement owner is
`{ "spec": <path>, "rules": [<heading>] }`. The actions `init` and `step`,
which every module has, do not identify a successor.

The source PRD's former `bun run formal:check` and `bun run formal:verify`
commands describe the old application's toolchain. This branch uses the
Vibestack commands above. The original Quint models are also checked directly
with the pinned Quint version, with commands and outcomes recorded separately.

Before accepting the specification, review each rule's prose and Quint, source
mapping, external assumption and verification result. The user runs
`pnpm accept` after that review. No proof exception is authorized by this
migration request.

## Implementation acceptance contract

Each future journey exercises its real entry points and matches the exact
reviewed source revision. Persisted data and untrusted events enter through
the generated decoders. An implementation that stores model state itself
needs a conformance driver importing the generated core as types only.

| Journey | Required real evidence |
| --- | --- |
| GitHub sign-in and account changes | Rename-stable identity, consent, return path, expiry, revocation, closure and cross-account cache isolation |
| Wallet registration and recovery | Account proof and wallet signature, immediate activation, retained first proof, replay, uncertain binding and successor private-payment requests |
| Project setup and removal | Current GitHub authority, license, installation, all-repository clearance, D1 revision conflicts, cancelled application and retained obligations |
| Skill install and contribution | Exact canonical commit and tree, approved digest, atomic activation, competing installers, rollback, offline local verification and live work selection |
| Agent-client use | Claude Code, Codex and ChatGPT, Hermes, OpenClaw, Muse, Grok, elizaOS and affected additional clients, each with exact client version, provider and model |
| Slopbot | Real provider routing and failure, exact source, incomplete review, policy opt-outs, qualified real closure cases and counterexamples, reopen, seven-day labels and appeal escalation |
| Points | Complete 35-day sources, immutable identity, retained copies, merge deduplication, line-weighted shares, review bands, historical corrections and funded-history preservation |
| Admission and flags | One verified shallow acquisition, complete review batches, durable evidence, no size refusal, two eligible flags, exemption revocation and fresh all-repository reinstatement |
| Private report | Exact retained bytes, idempotent R2/D1 completion, interrupted submission, current-role reads with audit, separate screening and human decisions, authorized forwarding and distinct receipt |
| Private award | Receipt-time terms, first qualifying finding, exact split, approved funding, partial legs, renewed wallet consent, retired old requests and separate disclosure approval |
| Monthly allocation | Frozen complete month, one proposal, adjustment and cutoff race, whole-allocation funding, walletless reserve, opt-out, replay and recipient isolation |
| Chain settlement | Supported asset/program, exact vault and recipient, amount and fee, independent finality, wrong asset and owner refusal, uncertain attempts, reorg and duplicate recovery |
| Fee handling and buyback | Inspected accounts/instructions, gas and value reservation, replacement, independent Solana expiry evidence, one bridge order, fulfilled/refunded finality, purchase and once-only burn |
| Notifications and recovery | Current destination and role, exact consent version, saved notice, read and acknowledgement, provider acceptance, actual receipt, retries, escalation and restored backups |
| Interface | Desktop, mobile, keyboard, screen reader, WCAG AA, 200% zoom, reduced motion, visible amounts and consent, links, downloads, console and first-party network behavior |
| Release | Isolated staging, trusted main release, exact tested bytes, publication lock, registry/data provenance, DNS, TLS, redirects, headers and independently gated activation |

Real model behavior uses real providers. Database races use the real database.
Chain effects use the approved network and financial scope. Provider, browser,
database, chain and deployment acceptance follow implementation. Existing
approved waivers remain recorded as waivers. STATE-01 through STATE-05 remain
open until the required source mappings and implementation evidence are complete.

The operator decision of 29 November 2026 allowed the first native production
release to omit agent-client records when the live site served the exact
legacy revision `bd8ab0f67fa344e04e06910ad15257184c6e41a2`. The operator
decision of 4 December 2026 (`d0df960e6`) granted the same one-time skip when
production serves exact revision `b3131001fc24299e4f0f26a821eabaa3af3eeb21`
following the 4 December skill promotion (`7d2ea7b0`).
The operator decision of 14 December 2026 granted the same one-time skip
when production serves exact revision `b92fa755e68fb881f27bacc4649f4e343a56bcd7`:
the release of #7213 (`9e06a13bd`) was already exempted from that revision, and
the sponsored pools page change merged on top of it moved the released commit
past the narrower exception.

On 11 December 2026 the operator authorized publication of #4821 without
the eight contributor-skill records. This applies only while production
serves `1c64b1185cce9f3c5475655436ff8ed78360aea3` and the first parent
of the release is `c439eba9572aead877c5ae8cdf50aaafae1e91b9`. The diff must
contain exactly the exception, its log message, its regression test and this
document. The release logs the exception and claims no client results.
Other workflows and later releases require their usual evidence. An unreadable
or unrelated served revision requires records for every workflow.

On 14 December 2026 the operator authorized one production release without
the eight client records for each of `slop-skill` and `contributor-skill`.
Before publication, #7020 superseded #6804 without changing either skill or
the contributor code. The operator moved the unused exception to include
#7020, replacing the original first parent `0d947ae32f4052e6d730ba6603fdc1fea6480121`.
#7213 corrected the attribution source digest after #7020. Before publication,
#7516 updated the sponsored pool status. The operator authorized unrelated
`main` updates through the next successful release of the same client code.

Production must still serve `b92fa755e68fb881f27bacc4649f4e343a56bcd7`.
The candidate must descend from #7516 (`3ca45fa7243f9c0687a1dc77f407af8c42a52852`).
Git must confirm no changes to `skills/`, `apps/contributor/`, the root package
manifest, lockfile, workspace manifest or deployment workflow from that commit.
The exception applies only to both workflows together in a trusted production
job on `main` with all tests, browser journeys and proofs enabled. It claims
zero client results. Missing evidence of scope requires the usual records.
The exception expires when the live revision advances.

On 24 December 2026 the owner authorized one production promotion of
#19252 without the eight missing client records for each of `slop-skill`
and `contributor-skill`. This exception claims **zero client results**.
If a records file exists, normal checks still apply.

The live manifest and first parent of the production merge must both name
`277e6d9a66196f0deac2f67374c5b71b4f9c620f`. The second parent must be a
single commit on the reviewed intake candidate
`2732d298c2e549c6518c41a1de526263edb03a7e` that modifies exactly
`apps/operations/src/release/evidence/agentClients.vibe`,
`apps/operations/test/operations-evidence.test.vibe` and this document.
The merge must have the same tree as that second parent. The exception
requires both workflows and a trusted production push or dispatch on
`main` with tests, browser checks and proofs enabled. It expires when
production advances. Later changes need the usual evidence.

The operator decision of 24 December 2026 granted the one-time skip when
production serves exact revision `277e6d9a66196f0deac2f67374c5b71b4f9c620f`:
the #20286 release did not publish under its narrower exception, and the
Slopbot card launch merged on top of it. It claims no client results.

[Agent-client release gate](../apps/operations/src/release/evidence/agentClients.vibe)

### Native October proposal import

The [native October workflow](../.github/workflows/october-rewards.yml) runs
on qualified `main` in `slop-production`. For a read-only preview, supply
the owner-reviewed `reviewed_packet_sha256` and leave `apply` false.
Eliza defaults to `OCTOBER_REWARDS_REVIEWED_PACKET`. Select `slopdotcash`
explicitly to use `OCTOBER_SLOP_REWARDS_REVIEWED_PACKET`. Each project uses
its own protected secret. The packet must name only the selected project
and bind the current canonical Points checkpoint and verified registry.
An authorized apply requests the atomic proposal import. The owner finalizes
the proposal and settles through its existing vault under the
[October import rules](../spec/settlement/octoberImport.md).
The commands in the [carried runbook](./october-payout-proposal-import.md)
refer to the legacy checkout.

#### Eliza October allocation first review

After the corrected Points are published, dispatch the native October workflow
with `first_review=true`, `project=eliza`, the exact published
`expected_points_digest`, and the owner's public `age_recipient`. Leave
`apply` false and `reviewed_packet_sha256` empty.

The owner-encrypted attachment records the checked Points and registry,
candidate eligibility, and the absence of protected October history. Review
the complete source census, assessment history, accepted-work attribution,
and duplicate credit before preparing the separate reviewed funding packet.
Use the normal preview and import with that packet's exact SHA-256.

#### Eliza owner review delivery

Generate an X25519 identity in a private local directory with
`age-keygen -o eliza-review.agekey`. Dispatch the
[Eliza review workflow](../.github/workflows/eliza-october-replay-review.yml)
on main from the designated owner account. Supply only the public `age1…`
recipient and the exact source commit, run ID, successful attempt, receipt
artifact ID, and qualification SHA-256 from the same staged replay.

Download the encrypted review artifact within three days. Use
`age --decrypt -i eliza-review.agekey -o eliza-october-review.json eliza-october-review.json.age`
in the private local directory to read the unsigned bundle. Check the
current Points and registry evidence before using it to review a separate
correction packet. The publication and October import runners require their
own exact source-commit evidence.

#### Slop first-import evidence

The reviewed packet binds `slopCut` with the public Points revision count and
both private assessment journal cutoffs. `evidence.census` commits to the
canonical official merge census and each winning merged-request Points row.
`evidence.assessmentJournal` commits to the scoped private catalog and its
Points and registry checkpoint. The first import rechecks those bindings. Its
atomic write also checks the D1 Points revision count and rejects a newer
assessment in either scoped journal. A repeated import reads the recorded
proposal at its original reviewed digest.

A missing paying archive source requires `slopCut.archiveReplay` in the
owner-reviewed packet. Its run ID, attempt, artifact ID and qualification digest
name a completed protected historical replay from the same main commit. The
importer verifies the donor and compares its archived dispositions to the exact
missing sources and winning Points revisions. The approved census digest binds
those dispositions and the current live source window. A GitHub timeline
establishes merge identity. The protected replay must also resolve original
authorship and prior-credit overlap before an archive winner can contribute to
an import.

### EVM failed-recipient qualification

The [extended escrow requirement](../spec/operations/extendedQualification.md)
uses a separate vault for the failed-recipient scenario. The local keeper CLI
regression uses an isolated Anvil chain and the repository's `TestDollar`.
Public qualification requires a reviewed, funded ordinary vault on each of
Base Sepolia, Ethereum Sepolia and Robinhood Chain Testnet, two distinctly
bound recipients and an approved test asset whose issuer can block and thaw
one destination. `TestDollar` is a local fixture with an unrestricted block
method. The configured keeper must hold no vault role and use the approved
native-fee budget. Record the exact source revision, network, vault, asset,
binding versions and two finalized award IDs before invoking it.

Use the reviewed settlement build and a single-project operator config with
both awards in the scan limit. Preserve the journal across every invocation.

```sh
node apps/settlement/dist/programs/main.js keeper --config operator.json --journal scenario.sqlite --execute
```

Run while one bound destination rejects the asset. The keeper exits nonzero
for that award's failure even when it submits the healthy payment. Read
finalized vault counters and payment records after the healthy payment
settles. Require its one canonical `Paid` event and the full principal and
fee still reserved for the blocked award. Once the issuer thaws that
destination, rerun with the same config and journal. Confirm one canonical
payment for each exact award, destination, binding version, gross, net and
fee. Reconcile the transaction IDs in the journal and verify one send for
the retry and zero on subsequent replays. Retain finalized block and
transaction references and the ledger readback. The local result and these
operator inputs leave the hosted run, the other extended scenarios and
Solana devnet qualification pending.

### Production and staging environment variables and secrets

Hosted Alchemy deployments (`alchemy.run.ts`, `deploy/state.ts`) and the 28
reviewed Wrangler configurations (`apps/*/wrangler/*.jsonc`, validated by
`deploy/catalog.ts`) require the operator-supplied environment variables and
Worker secrets below outside the repository. Never commit real values.

#### Alchemy, Cloudflare and R2 deploy variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Staging / Production | Target Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Staging / Production | Cloudflare API token (also authenticates R2 API state mode) |
| `ALCHEMY_STATE_STORE` | Optional (`cloudflare`) | Selects Cloudflare state backend instead of R2 |
| `R2_STATE_BUCKET` | Staging / Production | R2 bucket holding remote Alchemy state |
| `R2_STATE_ACCESS_KEY_ID` | Optional (R2 S3 mode) | S3-compatible R2 state access key |
| `R2_STATE_SECRET_ACCESS_KEY` | Optional (R2 S3 mode) | S3-compatible R2 state secret key |

Release-bundle deploys additionally read `SLOP_RELEASE_BUNDLE`,
`SLOP_RELEASE_MANIFEST_SHA256`, `SLOP_RELEASE_RECEIPTS` and
`SLOP_ALCHEMY_PAGES_PUBLISH` (`alchemy.run.ts`).

#### Wrangler `expectedSecrets` by service (28 unique secrets)

| Service | Required `expectedSecrets` |
| --- | --- |
| `app/pages` (`apps/app`) | `OPERATOR_GITHUB_IDS`, `TRACE_AUTH_SECRET` |
| `backend/identity` (`apps/backend`) | `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `IDENTITY_ASSERTION_KEY`, `IDENTITY_STATE_KEY` |
| `fees/feeConverter` (`apps/fees`) | `FEE_WALLET_KEY_BASE`, `FEE_WALLET_KEY_ETHEREUM`, `FEE_WALLET_KEY_ROBINHOOD`, `FEE_WALLET_KEY_SOLANA`, `RPC_URL_BASE`, `RPC_URL_ETHEREUM`, `RPC_URL_ROBINHOOD`, `RPC_URL_SOLANA`, `SOLANA_RECOVERY_RPC_URL` |
| `operations/notify` (`apps/operations`) | `ADMIN_EMAILS` |
| `settlement/attester` (`apps/settlement`) | `PAYMENT_RPC_URLS`, `SIGNER_PRIVATE_KEY`, `SOLANA_SIGNER_SEED`, `TEST_SIGNER_PRIVATE_KEY`, `TEST_SOLANA_SIGNER_SEED` |
| `settlement/payments` (`apps/settlement`) | `PAYMENT_RPC_URLS` |
| `slopbot/slopbot` (`apps/slopbot`) | `ORBIO_API_KEY`, `SLOPBOT_APP_ID`, `SLOPBOT_APP_PRIVATE_KEY`, `SLOPBOT_APP_USER_ID`, `SLOPBOT_WEBHOOK_SECRET`, `SURPLUS_API_KEY` |

Services with optional-only secrets (`fees/submissionFee`,
`settlement/referralAccrual`) and optional per-service integrations are
declared under `optionalSecrets` in each reviewed `apps/*/wrangler/*.jsonc`.
`operations/notify` reads the optional `GITHUB_INTAKE_STATUS_TOKEN`;
`backend/identity` allows its unused copy until an operator deletes it.
