# Human checks

Issue #4061 (Engine 8, phase 3 or later) specifies paid pre-submission human
checks: the requester, the member whose agent produced a change, pays a fee
from their own wallet for an independent human checker to inspect the change
before submission. The checker keeps 80 to 85% of the fee, 85% by default,
and the platform retains the rest.

The repository owner's request of 6 December 2026 widens the check from a diff
review to work only a person can do: manual QA of the running change, a test
on a named real device, browser or operating system, an accessibility check,
and a usability walkthrough. A checker takes only the kinds they opted in to
take ([paid check opt-in](../backend/checkerOptIn.md)).

Owner decision, 11 December 2026 (PRD section 5, HC-05 to HC-09): the
requester deposits the fee in USDC on Base from their own wallet into the
[human-check deposit contract](../contracts/humanCheckDeposits.md). The owner's
words were "fees are deposited by the requester and can be revoked or unpaid if
the work is not finished". The requester can revoke the deposit for a full
refund until the checker's delivery lands on chain; after delivery the
requester releases the split or disputes within 72 hours, and with no dispute
anyone may collect the split. Disputes are moderated automatically: "We should
auto-moderate disputes, if its obvious the user is being scammed or ripped off
one way or the other, we should auto-adjudicate the decision, if its
complicated and our bot is unsure, should email us for a human moderation
review". One dispute-resolver key then settles a disputed deposit to the
recorded decision, either a whole refund or the fixed split. That decision
supersedes, for exactly this dispute outcome, the rule that no automation
approves money.

This document defines who may be a checker, what the checker sees, how a
request is stored and offered, how the website follows the fee the contract
holds, and how a dispute is decided. Money moves only on chain; the website's
record of a check changes its money only from a finalized contract event read
by the key-less indexer, each counted once, and a payout the token refused is
shown as credited, never as paid, until its withdrawal is finalized. Every actor parameter `by` is an
authenticated permanent account ID supplied by the host shell, never taken from
request text. Money amounts are six-decimal stablecoin minor units. Nothing is
activated by this document: `HUMAN_CHECKS_MODE` is off in production, and a
network takes requests only once its contract is deployed, recorded in the
terms below and unpaused by the owner.

## Story: Only an independent, eligible human checker claims a check

> As an operator paying for a human check, I want only an independent,
> standing human checker with no unresolved restriction or strike freeze to
> claim my request, so I never pay a self-dealing or suspended account.

### Eligibility requires a standing verified human account, no restriction, no strike freeze, a Base payout wallet and an identity distinct from the requester

A checker must have a positive permanent account ID different from the
requester's permanent account ID, a verified human account status, no active
account restriction, at most two upheld bad-check strikes (`maxAllowedStrikes`),
qualification for the target repository's check pool, and an effective
possession-verified Base payout wallet (`baseWallet`) from the [payout wallet
registry](../backend/wallets.md), which the claim records and the requester
assigns on chain. An operator cannot claim their own check, and a restricted,
unverified, unqualified, struck-out or walletless account cannot claim any
check. The profile also carries the member's own paid check opt-in (`optIn`).
The host shell loads the opt-in and the wallet from the signed-in member's own
saved records, never from request text.

```quint
import checkerOptIn as CO from "../backend/checkerOptIn"
type CheckerProfile = { verifiedHuman: bool, restricted: bool, activeStrikes: int, repositoryQualified: bool,
  optIn: CO::CheckerOptIn, baseWallet: str }
pure val maxAllowedStrikes = 2
pure def eligibleChecker(by: int, requester: int, profile: CheckerProfile): bool =
  by > 0 and requester > 0 and by != requester and profile.verifiedHuman and not(profile.restricted)
    and profile.activeStrikes >= 0 and profile.activeStrikes <= maxAllowedStrikes and profile.repositoryQualified
    and profile.baseWallet != ""
pure def lawRequesterNeverChecksOwnWork(by: int, profile: CheckerProfile): bool =
  not(eligibleChecker(by, by, profile))
pure def lawRestrictedOrStruckCheckerRefused(by: int, requester: int, profile: CheckerProfile): bool =
  (profile.restricted or profile.activeStrikes > maxAllowedStrikes or profile.activeStrikes < 0) implies
    not(eligibleChecker(by, requester, profile))
pure def lawUnverifiedOrUnqualifiedCheckerRefused(by: int, requester: int, profile: CheckerProfile): bool =
  (not(profile.verifiedHuman) or not(profile.repositoryQualified)) implies
    not(eligibleChecker(by, requester, profile))
pure def lawCheckerWithoutBaseWalletRefused(by: int, requester: int, profile: CheckerProfile): bool =
  profile.baseWallet == "" implies not(eligibleChecker(by, requester, profile))
```

### Only a member who takes the request's kind is offered it open, and the requester sees no checker before a claim

An open request is offered for 24 hours from the admission of its deposit
(`claimExpirySeconds`), and again for 24 hours after a reopening, only to an
eligible member, other than the requester, whose own saved opt-in takes its
kind and whose Base wallet is not the requester's; a member who never opted in,
or opted out, is offered nothing and cannot claim, whatever else their profile
says. Opting out never reaches a check already claimed: delivery reads only the
claim. The requester is shown no checker until a member claims the check, and
what a claim records, the claimer and their Base wallet, is the same whatever
the claimer's opt-in holds, so the check never tells the requester any
member's opt-in.

```quint
pure def offeredOpen(c: HumanCheck, by: int, profile: CheckerProfile): bool =
  c.phase == Open and c.now < c.openedAt + claimExpirySeconds and eligibleChecker(by, c.requester, profile)
    and profile.optIn.member == by and CO::takesKind(profile.optIn, c.request.kind)
    and profile.baseWallet != c.requesterWallet
pure def shownChecker(c: HumanCheck): int = c.checker
pure def lawMemberNotTakingKindIsNotOffered(c: HumanCheck, by: int, profile: CheckerProfile): bool =
  not(CO::takesKind(profile.optIn, c.request.kind)) implies
    (not(offeredOpen(c, by, profile)) and not(canClaimCheck(c, by, profile, CO::BrowserSession)))
pure def lawOfferedMemberClaimsFromBrowser(c: HumanCheck, by: int, profile: CheckerProfile): bool =
  offeredOpen(c, by, profile) iff canClaimCheck(c, by, profile, CO::BrowserSession)
pure def lawClaimNeedsTheClaimersOwnOptIn(c: HumanCheck, by: int, profile: CheckerProfile,
  channel: CO::SignInChannel): bool =
  canClaimCheck(c, by, profile, channel) implies
    (profile.optIn.member == by and profile.optIn.optedIn and CO::takesKind(profile.optIn, c.request.kind))
pure def lawNeverOptedInOrOptedOutNeverClaims(c: HumanCheck, by: int, profile: CheckerProfile,
  channel: CO::SignInChannel): bool =
  not(canClaimCheck(c, by, { ...profile, optIn: { ...CO::initial, member: by } }, channel))
    and not(canClaimCheck(c, by, { ...profile, optIn: CO::optOut(profile.optIn, by, CO::BrowserSession) }, channel))
pure def lawClaimRecordsNoOptIn(c: HumanCheck, by: int, profile: CheckerProfile, otherProfile: CheckerProfile,
  channel: CO::SignInChannel): bool =
  claimCheck(c, by, profile, channel) == claimCheck(c, by, { ...otherProfile, baseWallet: profile.baseWallet }, channel)
pure def alwaysRequesterSeesNoCheckerBeforeClaim(c: HumanCheck): bool =
  (c.phase == Empty or c.phase == Requested or c.phase == Open) implies shownChecker(c) == 0
```

## Story: Ask for a hands-on check that only a person can do

> As a member whose agent produced a change, I want to pay a person to run it
> and follow my written test steps, try it on a named real device, check it
> with a screen reader or keyboard, or walk through it as a user, and to get
> their verdict with evidence of what they did, never an agent's guess.

### A request fixes its kind, its written steps or question, and the named environment of a device test

The kind is fixed when the request opens and never changes: `ChangeReview`
keeps today's diff review, and `ManualQa`, `DeviceTest`, `AccessibilityCheck`
and `UsabilityWalkthrough` are hands-on kinds. A hands-on request states the
digest of its written test steps or question; a change review may state one.
A device test, and only a device test, names the real device, browser and
operating system to use.

```quint
type CheckRequest = { kind: CO::CheckKind, stepsDigest: str, environment: str }
pure val changeReviewRequest: CheckRequest = { kind: CO::ChangeReview, stepsDigest: "", environment: "" }
pure def handsOn(kind: CO::CheckKind): bool = kind != CO::ChangeReview
pure def validRequest(r: CheckRequest): bool =
  (handsOn(r.kind) implies r.stepsDigest != "") and ((r.kind == CO::DeviceTest) iff (r.environment != ""))
pure def alwaysRequestFixedAndValid(c: HumanCheck): bool =
  c.phase != Empty implies validRequest(c.request)
pure def stepRequestNeverChangesOnceOpen(before: HumanCheck, after: HumanCheck): bool =
  before.phase != Empty implies after.request == before.request
pure def lawHandsOnRequestStatesSteps(request: CheckRequest): bool =
  (handsOn(request.kind) and request.stepsDigest == "") implies not(validRequest(request))
pure def lawDeviceTestNamesEnvironment(request: CheckRequest): bool =
  ((request.kind == CO::DeviceTest and request.environment == "")
    or (request.kind != CO::DeviceTest and request.environment != "")) implies not(validRequest(request))
```

### A hands-on check is delivered only with a bounded evidence digest beside the verdict and notes

Delivering a hands-on check needs, beside the verdict and the notes digest,
the digest and size of the checker's recording or step log, at most 2 GiB
(`maxEvidenceBytes`). The model requires a digest; the host shell refuses,
before the machine sees it, any evidence digest that is not a SHA-256 written
as 64 lowercase hexadecimal characters, which Quint cannot test. A change review keeps today's delivery rule: a
verdict and a notes digest, with evidence optional. Before a request opens
there is no verdict and no evidence.

```quint
type Evidence = { digest: str, sizeBytes: int }
pure val maxEvidenceBytes = 2147483648
pure val noEvidence: Evidence = { digest: "", sizeBytes: 0 }
pure def validEvidence(e: Evidence): bool = e.digest != "" and e.sizeBytes > 0 and e.sizeBytes <= maxEvidenceBytes
pure def evidenceFits(kind: CO::CheckKind, e: Evidence): bool =
  if (handsOn(kind)) validEvidence(e) else (e == noEvidence or validEvidence(e))
pure def alwaysDeliveredHandsOnCarriesEvidence(c: HumanCheck): bool =
  (c.phase == Empty implies (c.verdict == NoVerdict and c.evidence == noEvidence))
    and (c.verdict != NoVerdict implies evidenceFits(c.request.kind, c.evidence))
pure def lawHandsOnWithoutEvidenceRefused(kind: CO::CheckKind, evidence: Evidence): bool =
  (handsOn(kind) and not(validEvidence(evidence))) implies not(evidenceFits(kind, evidence))
pure def lawChangeReviewKeepsTodaysDelivery(evidence: Evidence): bool =
  evidenceFits(CO::ChangeReview, noEvidence) and (validEvidence(evidence) implies evidenceFits(CO::ChangeReview, evidence))
```

### Only the checker's own signed-in browser session claims or delivers a check

The check is meant for a person. The host shell names, from the credential it
admitted, how the sender signed in, and refuses a claim or delivery whose
channel differs from it; claiming and delivering need the checker's own
cookie-authenticated browser session (`BrowserSession`), and an agent key or a
bearer token is refused. A browser session does not prove that a person, not an
agent driving the browser, is acting in it.

```quint
pure def lawAgentNeverClaims(c: HumanCheck, by: int, profile: CheckerProfile): bool =
  not(canClaimCheck(c, by, profile, CO::AgentKey)) and not(canClaimCheck(c, by, profile, CO::BearerToken))
pure def lawAgentNeverDelivers(c: HumanCheck, by: int, verdict: CheckVerdict, reportDigest: str, evidence: Evidence): bool =
  not(canDeliverCheck(c, by, verdict, reportDigest, evidence, CO::AgentKey))
    and not(canDeliverCheck(c, by, verdict, reportDigest, evidence, CO::BearerToken))
pure def sometimesHandsOnReleasedWithEvidence(c: HumanCheck): bool =
  c.phase == Released and handsOn(c.request.kind) and validEvidence(c.evidence) and c.checkerPaid > 0
pure def sometimesDeviceTestDelivered(c: HumanCheck): bool =
  c.phase == Delivered and c.request.kind == CO::DeviceTest and c.request.environment != ""
```

## Story: A checker sees only the bounded, secret-free change package

> As an operator submitting a pre-submission change for human inspection, I
> want the checker to see only the redacted, size-bounded diff, base revision
> and check brief — never my credentials, private keys or unpublished secrets.

### The checker view is a bounded, redacted pre-submission package with no credentials

What a checker sees is fixed when the request opens: the permanent repository
ID, the base revision, the digest of the unified diff, the digest of the brief
and test summary, the package size bounded at 1 MiB (`maxPackageBytes`), and a
verified secret-redaction check (`redacted`). Raw operator credentials, API
keys, signing keys, and environment files are never included in the review
package and never stored in the check state.

```quint
type ReviewPackage = { repositoryId: int, baseRevision: str, diffDigest: str, summaryDigest: str,
  sizeBytes: int, redacted: bool }
pure val maxPackageBytes = 1048576
pure val noPackage: ReviewPackage = { repositoryId: 0, baseRevision: "", diffDigest: "", summaryDigest: "",
  sizeBytes: 0, redacted: false }
pure def validPackage(pkg: ReviewPackage): bool =
  pkg.repositoryId > 0 and pkg.baseRevision != "" and pkg.diffDigest != "" and pkg.summaryDigest != ""
    and pkg.sizeBytes > 0 and pkg.sizeBytes <= maxPackageBytes and pkg.redacted
pure def lawUnredactedOrOversizedPackageRefused(pkg: ReviewPackage): bool =
  (not(pkg.redacted) or pkg.sizeBytes <= 0 or pkg.sizeBytes > maxPackageBytes) implies not(validPackage(pkg))
```


## Story: Open a request only where a paused-until-activated contract is published and the mode is live

> As the owner, I want paid checks to take requests only on a network whose
> reviewed contract is deployed, recorded and switched on, so no fee is asked
> for before I activate it.

### The terms name each network's contract, token and fee wallet, and only `live` with a deployed contract opens a request

Each network's terms name the chain, the finality depth, the contract address
and start block, the USDC token, the fee wallet that receives the platform
share, the dispute resolver's address and the reviewed runtime code hash of
the deployment. The resolver's address is neither fee wallet nor the
contract. Base mainnet uses Circle USDC and the [submission fee
terms](../backend/submissionFeeTerms.md)' Base fee wallet; its contract
address is empty until a reviewed change records the deployment. Base Sepolia,
the only test network, uses a test fee wallet, never the production one, and
its terms stay empty until a test deployment is recorded. `HUMAN_CHECKS_MODE`
is `off`, `dry_run` or `live`. `off` opens nothing and reads nothing. `dry_run`
reads the deployed contract's finalized events and records them, so the read
path is qualified with test deposits made directly on chain, and opens no
request and prepares no transaction. Only `live` with deployed terms opens a
request. Production is `off`; staging is `off` until a Base Sepolia test
deployment is recorded. Unpausing deposits on the contract is the owner's own
activation, apart from the mode. The indexer, and every release, reads the
published contract's `token()`, `feeWallet()`, `resolver()`, `depositsPaused()`
and runtime code hash at a finalized block, compared in lowercase, and
refuses terms the contract contradicts; a release also refuses while deposits
are unpaused and the mode is not `live`.

```quint
import submissionFeeTerms as ST from "../backend/submissionFeeTerms"
type HumanChecksMode = ModeOff | ModeDryRun | ModeLive
type CheckTerms = { network: str, chainId: int, confirmations: int, contract: str, startBlock: int, token: str,
  feeWallet: str, resolver: str, codeHash: str }
type ContractFacts = { token: str, feeWallet: str, resolver: str, codeHash: str, depositsPaused: bool }
pure val defaultCheckerShareBps = 8500
pure val baseMainnetTerms: CheckTerms = { network: "base-mainnet", chainId: 8453, confirmations: 30, contract: "",
  startBlock: 0, token: ST::tokenOf("base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913").address,
  feeWallet: ST::feeWallet, resolver: "", codeHash: "" }
pure val baseSepoliaTerms: CheckTerms = { network: "base-sepolia", chainId: 84532, confirmations: 30, contract: "",
  startBlock: 0, token: "", feeWallet: "", resolver: "", codeHash: "" }
pure val productionMode: HumanChecksMode = ModeOff
pure val stagingMode: HumanChecksMode = ModeOff
pure def deployedTerms(t: CheckTerms): bool =
  t.network != "" and t.chainId > 0 and t.confirmations > 0 and t.contract != "" and t.startBlock > 0 and t.token != ""
    and t.feeWallet != "" and t.resolver != "" and t.codeHash != "" and t.resolver != t.feeWallet
    and t.resolver != ST::feeWallet and t.resolver != t.contract
pure def requestsOpen(mode: HumanChecksMode, t: CheckTerms): bool = mode == ModeLive and deployedTerms(t)
pure def readsChain(mode: HumanChecksMode, t: CheckTerms): bool = mode != ModeOff and deployedTerms(t)
pure def contractMatchesTerms(t: CheckTerms, f: ContractFacts): bool =
  deployedTerms(t) and f.token == t.token and f.feeWallet == t.feeWallet and f.resolver == t.resolver
    and f.codeHash == t.codeHash
pure def indexes(mode: HumanChecksMode, t: CheckTerms, f: ContractFacts): bool =
  readsChain(mode, t) and contractMatchesTerms(t, f)
pure def releaseContractAgrees(mode: HumanChecksMode, t: CheckTerms, f: ContractFacts): bool =
  contractMatchesTerms(t, f) and (mode != ModeLive implies f.depositsPaused)
pure def lawProductionOffAndStagingOffWithoutTestDeployment(mode: HumanChecksMode): bool =
  productionMode == ModeOff and (not(deployedTerms(baseSepoliaTerms)) implies stagingMode == ModeOff)
    and not(requestsOpen(productionMode, baseMainnetTerms))
pure def lawTestnetNeverUsesTheProductionFeeWallet(mode: HumanChecksMode): bool =
  baseSepoliaTerms.feeWallet != ST::feeWallet and baseMainnetTerms.feeWallet == ST::feeWallet
pure def lawOnlyLiveWithDeployedTermsOpensRequests(mode: HumanChecksMode, terms: CheckTerms): bool =
  requestsOpen(mode, terms) implies (mode == ModeLive and terms.contract != "" and terms.startBlock > 0)
pure def lawOffReadsNothing(terms: CheckTerms): bool =
  not(readsChain(ModeOff, terms)) and not(requestsOpen(ModeDryRun, terms))
pure def lawIndexerRefusesTermsTheContractContradicts(mode: HumanChecksMode, terms: CheckTerms, facts: ContractFacts): bool =
  (facts.token != terms.token or facts.feeWallet != terms.feeWallet or facts.resolver != terms.resolver
    or facts.codeHash != terms.codeHash) implies (not(indexes(mode, terms, facts)) and not(releaseContractAgrees(mode, terms, facts)))
pure def lawUnpausedContractOnlyWhileLive(mode: HumanChecksMode, terms: CheckTerms, facts: ContractFacts): bool =
  (releaseContractAgrees(mode, terms, facts) and not(facts.depositsPaused)) implies mode == ModeLive
pure def lawResolverApartFromFeeWallets(terms: CheckTerms): bool =
  deployedTerms(terms) implies (terms.resolver != terms.feeWallet and terms.resolver != ST::feeWallet)
```

### Only `live` claims, delivers, takes a dispute reason, adjudicates, notifies moderators or records a decision

`off` takes no action on any check, and `dry_run` reads and records the
chain but makes no claim, delivery, dispute reason, model reading, moderator
notice or dispute decision, and the resolver signs nothing. A decision
recorded while `live` is signed only while the mode is `live` again, so
turning the mode off stops every binding decision and signature at once.

```quint
pure def actsOnChecks(mode: HumanChecksMode): bool = mode == ModeLive
pure def lawOffAndDryRunMakeNoBindingDecision(mode: HumanChecksMode): bool =
  (mode == ModeOff or mode == ModeDryRun) implies not(actsOnChecks(mode))
```

## Story: Hold the check fee in the requester's own deposit and release 80 to 85 percent on accepted or undisputed completion

> As an operator and a checker, I want the full check fee deposited from my
> own wallet before any checker claims the work, revocable in full until the
> work is delivered, and paid 80 to 85% to the checker and the rest to the
> platform once I release it or the dispute window passes.

### A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized

The requester opens a request from their own signed-in session, at the
published checker share of 8,500 basis points (inside the contract's bound of
8,000 to 8,500), with a fee from 1.00 to 500.00, and names their
possession-verified Base wallet, which the request binds (`requesterWallet`).
The website fixes the check's identifier. The request is offered only once
the key-less indexer reads a finalized `Deposited` event of the published
contract and token whose depositor is the bound wallet and whose identifier,
amount and share match the request. Any other deposit, including a stranger's
with the same identifier, is recorded once and never opens the request; the
requester is told so, and a mismatched deposit from their own wallet can be
revoked on chain at once. The same chain event never counts twice, and an
event that is not finalized does not count.

```quint
type CheckPhase = Empty | Requested | Open | Claimed | Assigned | Delivered | Disputed | Released | Refunded | Cancelled
type CheckVerdict = NoVerdict | ReadyToSubmit | NeedsChanges | DoNotSubmit
type DisputeResolution = NoResolution | DisputeUpheld | DisputeRejected
type ReleaseRoute = NotReleased | ByRequester | ByCollect | ByResolution
type CheckNotice = ClaimAwaitingAssignment | DepositNotAdmitted | AssignmentNotMatched | DeliveryLanded
  | DeliveryNotMatched | DisputeOpened | DisputeEscalated | DisputeDecided | ResolutionNotAsDecided | CheckAssigned
  | PayoutCredited
type DisputeDecision = { decided: bool, uphold: bool, byBot: bool, byRule: bool, model: str, provider: str,
  evidenceDigest: str, confidenceHundredths: int, moderator: int }
type ChainDeposit = { eventKey: int, finalized: bool, contract: str, token: str, checkId: str, depositor: str,
  amount: int, shareBps: int }
type HumanCheck = { now: int, phase: CheckPhase, requester: int, requesterWallet: str, checkId: str, terms: CheckTerms,
  checker: int, checkerWallet: str, arbiter: int, feeMinor: int, shareBps: int, escrowHeld: int, checkerPaid: int,
  platformPaid: int, requesterRefunded: int, pkg: ReviewPackage, verdict: CheckVerdict, reportDigest: str,
  browserDelivered: bool, chainReportDigest: str, openedAt: int, claimedAt: int, assignedAt: int, deliveredAt: int,
  disputedAt: int, disputeReasonDigest: str, resolution: DisputeResolution, route: ReleaseRoute,
  checkerStrikeRecorded: bool, request: CheckRequest, evidence: Evidence, seen: List[int], notices: List[CheckNotice],
  escalated: bool, decision: DisputeDecision, resolverSigned: bool, creditedMinor: int, creditPayee: str,
  creditWithdrawn: bool, feeOwedMinor: int, feeSwept: bool }
pure val minFeeMinor = 1000000
pure val maxFeeMinor = 500000000
pure val minCheckerShareBps = 8000
pure val maxCheckerShareBps = 8500
pure val bpsScale = 10000
pure val claimExpirySeconds = 86400
pure val assignWindowSeconds = 86400
pure val deliveryWindowSeconds = 86400
pure val disputeWindowSeconds = 259200
pure val noTerms: CheckTerms = { network: "", chainId: 0, confirmations: 0, contract: "", startBlock: 0, token: "",
  feeWallet: "", resolver: "", codeHash: "" }
pure val noDecision: DisputeDecision = { decided: false, uphold: false, byBot: false, byRule: false, model: "",
  provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 0 }
pure val initial: HumanCheck = { now: 1, phase: Empty, requester: 0, requesterWallet: "", checkId: "", terms: noTerms,
  checker: 0, checkerWallet: "", arbiter: 0, feeMinor: 0, shareBps: 0, escrowHeld: 0, checkerPaid: 0, platformPaid: 0,
  requesterRefunded: 0, pkg: noPackage, verdict: NoVerdict, reportDigest: "", browserDelivered: false,
  chainReportDigest: "", openedAt: 0, claimedAt: 0, assignedAt: 0, deliveredAt: 0, disputedAt: 0,
  disputeReasonDigest: "", resolution: NoResolution, route: NotReleased, checkerStrikeRecorded: false,
  request: changeReviewRequest, evidence: noEvidence, seen: List(), notices: List(), escalated: false,
  decision: noDecision, resolverSigned: false, creditedMinor: 0, creditPayee: "", creditWithdrawn: false,
  feeOwedMinor: 0, feeSwept: false }
pure def checkerPayout(grossMinor: int, shareBps: int): int = (grossMinor * shareBps) / bpsScale
pure def platformFee(grossMinor: int, shareBps: int): int = grossMinor - checkerPayout(grossMinor, shareBps)
pure def terminal(p: CheckPhase): bool = p == Released or p == Refunded or p == Cancelled
pure def heldPhase(p: CheckPhase): bool =
  p == Open or p == Claimed or p == Assigned or p == Delivered or p == Disputed
pure def fresh(c: HumanCheck, eventKey: int, finalized: bool): bool =
  finalized and eventKey > 0 and not(c.seen.includes(eventKey))
pure def canElapse(c: HumanCheck, seconds: int): bool = seconds > 0
pure def elapse(c: HumanCheck, seconds: int): HumanCheck = { ...c, now: c.now + seconds }
pure def canOpenCheck(c: HumanCheck, by: int, pkg: ReviewPackage, feeMinor: int, shareBps: int,
  request: CheckRequest, wallet: str, terms: CheckTerms, mode: HumanChecksMode, checkId: str): bool =
  c.phase == Empty and by > 0 and validPackage(pkg) and feeMinor >= minFeeMinor and feeMinor <= maxFeeMinor
    and shareBps == defaultCheckerShareBps and validRequest(request) and wallet != "" and checkId != ""
    and requestsOpen(mode, terms)
pure def openCheck(c: HumanCheck, by: int, pkg: ReviewPackage, feeMinor: int, shareBps: int,
  request: CheckRequest, wallet: str, terms: CheckTerms, mode: HumanChecksMode, checkId: str): HumanCheck =
  { ...initial, now: c.now, phase: Requested, requester: by, requesterWallet: wallet, checkId: checkId, terms: terms,
    feeMinor: feeMinor, shareBps: shareBps, pkg: pkg, request: request }
pure def admitted(c: HumanCheck, deposit: ChainDeposit): bool =
  deposit.contract == c.terms.contract and deposit.token == c.terms.token and deposit.checkId == c.checkId
    and deposit.depositor == c.requesterWallet and deposit.amount == c.feeMinor and deposit.shareBps == c.shareBps
pure def canObserveDeposit(c: HumanCheck, deposit: ChainDeposit): bool =
  c.phase == Requested and fresh(c, deposit.eventKey, deposit.finalized)
pure def observeDeposit(c: HumanCheck, deposit: ChainDeposit): HumanCheck =
  if (admitted(c, deposit))
    { ...c, phase: Open, escrowHeld: c.feeMinor, openedAt: c.now, seen: c.seen.append(deposit.eventKey) }
  else { ...c, seen: c.seen.append(deposit.eventKey), notices: c.notices.append(DepositNotAdmitted) }
pure def lawNoRequestUnlessLive(c: HumanCheck, by: int, pkg: ReviewPackage, feeMinor: int, shareBps: int,
  request: CheckRequest, wallet: str, terms: CheckTerms, mode: HumanChecksMode, checkId: str): bool =
  not(requestsOpen(mode, terms)) implies not(canOpenCheck(c, by, pkg, feeMinor, shareBps, request, wallet, terms, mode, checkId))
pure def lawMismatchedDepositNeverOpensRequest(c: HumanCheck, deposit: ChainDeposit): bool =
  (canObserveDeposit(c, deposit) and not(admitted(c, deposit))) implies
    (observeDeposit(c, deposit).phase == Requested and observeDeposit(c, deposit).escrowHeld == c.escrowHeld
      and observeDeposit(c, deposit).notices.includes(DepositNotAdmitted))
pure def lawStrangersDepositNeverAdmitted(c: HumanCheck, deposit: ChainDeposit): bool =
  deposit.depositor != c.requesterWallet implies not(admitted(c, deposit))
pure def lawChainEventCountsOnce(c: HumanCheck, eventKey: int, finalized: bool): bool =
  (c.seen.includes(eventKey) or not(finalized)) implies not(fresh(c, eventKey, finalized))
pure def lawSplitConservesGrossFee(feeMinor: int, shareBps: int): bool =
  (feeMinor >= minFeeMinor and feeMinor <= maxFeeMinor and shareBps >= minCheckerShareBps
    and shareBps <= maxCheckerShareBps) implies
    (checkerPayout(feeMinor, shareBps) + platformFee(feeMinor, shareBps) == feeMinor
      and checkerPayout(feeMinor, shareBps) >= (feeMinor * minCheckerShareBps) / bpsScale
      and checkerPayout(feeMinor, shareBps) <= (feeMinor * maxCheckerShareBps) / bpsScale
      and platformFee(feeMinor, shareBps) > 0)
```

### A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain

A claim records the claimer and their Base wallet and tells the requester
that it awaits assignment. A finalized `Assigned` event naming that wallet
tells the checker that their 24-hour delivery window has started. Unless it
arrives within 24 hours (`assignWindowSeconds`), the claim lapses and
the request is open again for what remains of its offer. An assignment to any
other wallet, including one that lands after a claim lapsed, is followed as
the chain says, but it is not that claim's: no member is recorded as its
checker and the requester is told. A checker who has not delivered on chain
within 24 hours of assignment loses the check once the contract's `reopen`
is finalized, and the request is offered again for 24 hours with the fee
still held. A deposit left unassigned 48 hours after it opened may be
returned whole to its requester by anyone (`expire`); the request stops being
offered after its first 24 hours. The record shows the deadline of the phase it
waits in (`phaseDeadline`): the end of the offer while open, of the assignment
window while claimed, of the delivery window while assigned, and of the dispute
window once delivered; no other phase waits on a deadline.

```quint
pure def canClaimCheck(c: HumanCheck, by: int, profile: CheckerProfile, channel: CO::SignInChannel): bool =
  offeredOpen(c, by, profile) and CO::personChannel(channel)
pure def claimCheck(c: HumanCheck, by: int, profile: CheckerProfile, channel: CO::SignInChannel): HumanCheck =
  { ...c, phase: Claimed, checker: by, checkerWallet: profile.baseWallet, claimedAt: c.now,
    notices: c.notices.append(ClaimAwaitingAssignment) }
pure def canLapseClaim(c: HumanCheck): bool = c.phase == Claimed and c.now >= c.claimedAt + assignWindowSeconds
pure def lapseClaim(c: HumanCheck): HumanCheck = { ...c, phase: Open, checker: 0, checkerWallet: "", claimedAt: 0 }
pure def canObserveAssigned(c: HumanCheck, wallet: str, eventKey: int, finalized: bool): bool =
  (c.phase == Open or c.phase == Claimed) and wallet != "" and fresh(c, eventKey, finalized)
pure def observeAssigned(c: HumanCheck, wallet: str, eventKey: int, finalized: bool): HumanCheck =
  if (c.phase == Claimed and wallet == c.checkerWallet)
    { ...c, phase: Assigned, assignedAt: c.now, seen: c.seen.append(eventKey), notices: c.notices.append(CheckAssigned) }
  else { ...c, phase: Assigned, checker: 0, checkerWallet: wallet, assignedAt: c.now, seen: c.seen.append(eventKey),
    notices: c.notices.append(AssignmentNotMatched) }
pure def canObserveReopened(c: HumanCheck, eventKey: int, finalized: bool): bool =
  c.phase == Assigned and c.now >= c.assignedAt + deliveryWindowSeconds and fresh(c, eventKey, finalized)
pure def observeReopened(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  { ...c, phase: Open, checker: 0, checkerWallet: "", claimedAt: 0, assignedAt: 0, openedAt: c.now,
    verdict: NoVerdict, reportDigest: "", browserDelivered: false, evidence: noEvidence, seen: c.seen.append(eventKey) }
pure def lawAssignmentToAnotherWalletIsNotTheClaim(c: HumanCheck, wallet: str, eventKey: int, finalized: bool): bool =
  (canObserveAssigned(c, wallet, eventKey, finalized) and (c.phase != Claimed or wallet != c.checkerWallet)) implies
    (observeAssigned(c, wallet, eventKey, finalized).checker == 0
      and observeAssigned(c, wallet, eventKey, finalized).notices.includes(AssignmentNotMatched))
pure def phaseDeadline(c: HumanCheck): int =
  if (c.phase == Open) c.openedAt + claimExpirySeconds
  else if (c.phase == Claimed) c.claimedAt + assignWindowSeconds
  else if (c.phase == Assigned) c.assignedAt + deliveryWindowSeconds
  else if (c.phase == Delivered) c.deliveredAt + disputeWindowSeconds
  else 0
pure def lawNoDeadlineOutsideWaitingPhases(c: HumanCheck): bool =
  (c.phase != Open and c.phase != Claimed and c.phase != Assigned and c.phase != Delivered) implies phaseDeadline(c) == 0
pure def alwaysAssignedCheckerTold(c: HumanCheck): bool =
  (c.phase == Assigned and c.checker > 0) implies c.notices.includes(CheckAssigned)
```

### Delivery is the browser report plus the checker's on-chain delivery of its digest, and the requester sees the report only after a matching delivery lands

The assigned checker delivers from their own browser session within the
delivery window: the verdict, notes and, for a hands-on kind, the evidence
digest, and the host computes the report digest, the SHA-256 of the canonical
delivery. The checker's own wallet then calls `deliver` with that digest.
Repeating the identical browser delivery from the assigned checker's own
browser within the delivery window answers the recorded digest again, so a
wallet step that failed or was refused can be retried from the same form.
A different report or a retry outside the delivery window is refused;
the browser delivery happens once.
Until a finalized `Delivered` event carrying the same digest arrives, the
requester sees no verdict, notes or evidence, so reading the work never
precedes the end of the requester's right to revoke. When the delivery lands
the requester is told that the 72-hour window has started; a delivery whose
digest does not match a browser delivery of the claimed checker is followed
as the chain says and the requester is told it does not match, which is a
ground for dispute.

```quint
pure def canDeliverCheck(c: HumanCheck, by: int, verdict: CheckVerdict, reportDigest: str, evidence: Evidence,
  channel: CO::SignInChannel): bool =
  c.phase == Assigned and by > 0 and by == c.checker and not(c.browserDelivered)
    and c.now < c.assignedAt + deliveryWindowSeconds and verdict != NoVerdict and reportDigest != ""
    and evidenceFits(c.request.kind, evidence) and CO::personChannel(channel)
pure def deliverCheck(c: HumanCheck, by: int, verdict: CheckVerdict, reportDigest: str, evidence: Evidence,
  channel: CO::SignInChannel): HumanCheck =
  { ...c, verdict: verdict, reportDigest: reportDigest, evidence: evidence, browserDelivered: true }
pure def matchedDelivery(c: HumanCheck, digest: str): bool =
  c.checker > 0 and c.browserDelivered and digest != "" and digest == c.reportDigest
pure def repeatDeliveryAllowed(c: HumanCheck, by: int, reportDigest: str, channel: CO::SignInChannel): bool =
  c.phase == Assigned and by == c.checker and matchedDelivery(c, reportDigest)
    and c.now < c.assignedAt + deliveryWindowSeconds and CO::personChannel(channel)
pure def canObserveDelivered(c: HumanCheck, digest: str, eventKey: int, finalized: bool): bool =
  c.phase == Assigned and digest != "" and fresh(c, eventKey, finalized)
pure def observeDelivered(c: HumanCheck, digest: str, eventKey: int, finalized: bool): HumanCheck =
  val landed = { ...c, phase: Delivered, chainReportDigest: digest, deliveredAt: c.now, seen: c.seen.append(eventKey),
    notices: c.notices.append(DeliveryLanded) }
  if (matchedDelivery(c, digest)) landed else { ...landed, notices: landed.notices.append(DeliveryNotMatched) }
pure def requesterSeesDelivery(c: HumanCheck): bool =
  c.browserDelivered and c.chainReportDigest != "" and c.chainReportDigest == c.reportDigest
pure def alwaysReportHiddenUntilMatchingDeliveryLands(c: HumanCheck): bool =
  requesterSeesDelivery(c) implies (c.deliveredAt > 0 and c.checker > 0 and c.phase != Open and c.phase != Claimed
    and c.phase != Assigned)
pure def alwaysDeliveryNoticed(c: HumanCheck): bool =
  c.deliveredAt > 0 implies c.notices.includes(DeliveryLanded)
```

### The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split

A finalized `Revoked` event (the requester's wallet, before any delivery,
including while a claim is held or after assignment) or `Expired` event
refunds the whole fee. A finalized `Released` event (the requester's wallet)
or `Collected` event (anyone, after the 72-hour window with no dispute) pays
the checker's share, integer division of the fee by the share, and the exact
remainder to the fee wallet, with zero rounding loss.

```quint
pure def releaseEscrow(route: ReleaseRoute, resolution: DisputeResolution, c: HumanCheck): HumanCheck =
  val toChecker = checkerPayout(c.escrowHeld, c.shareBps)
  val toPlatform = platformFee(c.escrowHeld, c.shareBps)
  { ...c, phase: Released, route: route, resolution: resolution, escrowHeld: 0,
    checkerPaid: toChecker, platformPaid: toPlatform }
pure def canObserveRevoked(c: HumanCheck, eventKey: int, finalized: bool): bool =
  (c.phase == Open or c.phase == Claimed or c.phase == Assigned) and fresh(c, eventKey, finalized)
pure def observeRevoked(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  { ...c, phase: Cancelled, escrowHeld: 0, requesterRefunded: c.escrowHeld, seen: c.seen.append(eventKey) }
pure def canObserveExpired(c: HumanCheck, eventKey: int, finalized: bool): bool =
  (c.phase == Open or c.phase == Claimed) and fresh(c, eventKey, finalized)
pure def observeExpired(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  { ...c, phase: Refunded, escrowHeld: 0, requesterRefunded: c.escrowHeld, seen: c.seen.append(eventKey) }
pure def canObserveReleased(c: HumanCheck, eventKey: int, finalized: bool): bool =
  c.phase == Delivered and fresh(c, eventKey, finalized)
pure def observeReleased(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  releaseEscrow(ByRequester, NoResolution, { ...c, seen: c.seen.append(eventKey) })
pure def canObserveCollected(c: HumanCheck, eventKey: int, finalized: bool): bool =
  c.phase == Delivered and fresh(c, eventKey, finalized)
pure def observeCollected(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  releaseEscrow(ByCollect, NoResolution, { ...c, seen: c.seen.append(eventKey) })
pure def alwaysRevocableOnlyBeforeDelivery(c: HumanCheck): bool =
  (c.phase == Requested or c.phase == Open or c.phase == Claimed or c.phase == Assigned) implies
    (c.deliveredAt == 0 and c.chainReportDigest == "")
```

### A payout the token refuses is credited inside the contract and shown as credited, never as paid, until its withdrawal is finalized

When the token refuses a transfer, the contract keeps the amount and emits
`Credited` for the requester's refund or the checker's share, or `FeeOwed`
for the platform share, in the same transaction as the settling event. The
record then shows the amount as credited, not yet withdrawn, and tells the
payee. A finalized `CreditWithdrawn` from that payee's wallet, which empties
all its credit, or a finalized `FeesSwept`, which pays all owed fees to the
fee wallet, ends it. Only an amount neither credited nor owed is shown as
sent.

```quint
pure def canObserveCredited(c: HumanCheck, payee: str, amount: int, eventKey: int, finalized: bool): bool =
  terminal(c.phase) and amount > 0 and c.creditedMinor == 0 and fresh(c, eventKey, finalized)
    and ((c.phase == Released and payee == c.checkerWallet and amount == c.checkerPaid)
      or (c.phase != Released and payee == c.requesterWallet and amount == c.requesterRefunded))
pure def observeCredited(c: HumanCheck, payee: str, amount: int, eventKey: int, finalized: bool): HumanCheck =
  { ...c, creditedMinor: amount, creditPayee: payee, seen: c.seen.append(eventKey), notices: c.notices.append(PayoutCredited) }
pure def canObserveFeeOwed(c: HumanCheck, amount: int, eventKey: int, finalized: bool): bool =
  c.phase == Released and amount > 0 and amount == c.platformPaid and c.feeOwedMinor == 0 and fresh(c, eventKey, finalized)
pure def observeFeeOwed(c: HumanCheck, amount: int, eventKey: int, finalized: bool): HumanCheck =
  { ...c, feeOwedMinor: amount, seen: c.seen.append(eventKey) }
pure def canObserveCreditWithdrawn(c: HumanCheck, from: str, eventKey: int, finalized: bool): bool =
  c.creditedMinor > 0 and not(c.creditWithdrawn) and from == c.creditPayee and fresh(c, eventKey, finalized)
pure def observeCreditWithdrawn(c: HumanCheck, from: str, eventKey: int, finalized: bool): HumanCheck =
  { ...c, creditWithdrawn: true, seen: c.seen.append(eventKey) }
pure def canObserveFeesSwept(c: HumanCheck, eventKey: int, finalized: bool): bool =
  c.feeOwedMinor > 0 and not(c.feeSwept) and fresh(c, eventKey, finalized)
pure def observeFeesSwept(c: HumanCheck, eventKey: int, finalized: bool): HumanCheck =
  { ...c, feeSwept: true, seen: c.seen.append(eventKey) }
pure def creditOutstanding(c: HumanCheck): int = if (c.creditWithdrawn) 0 else c.creditedMinor
pure def feeOutstanding(c: HumanCheck): int = if (c.feeSwept) 0 else c.feeOwedMinor
pure def sentInFull(c: HumanCheck): bool = terminal(c.phase) and creditOutstanding(c) == 0 and feeOutstanding(c) == 0
pure def alwaysCreditWithinPayout(c: HumanCheck): bool =
  c.creditedMinor >= 0 and c.feeOwedMinor >= 0 and c.creditedMinor <= c.checkerPaid + c.requesterRefunded
    and c.feeOwedMinor <= c.platformPaid and (not(terminal(c.phase)) implies (c.creditedMinor == 0 and c.feeOwedMinor == 0))
    and (c.creditWithdrawn implies c.creditedMinor > 0) and (c.feeSwept implies c.feeOwedMinor > 0)
pure def lawCreditedPayoutIsNotShownSent(c: HumanCheck): bool =
  (creditOutstanding(c) > 0 or feeOutstanding(c) > 0) implies not(sentInFull(c))
pure def alwaysCreditNoticed(c: HumanCheck): bool = c.creditedMinor > 0 implies c.notices.includes(PayoutCredited)
pure def sometimesSplitCreditedToChecker(c: HumanCheck): bool =
  c.phase == Released and c.creditedMinor > 0 and not(c.creditWithdrawn)
pure def sometimesCreditWithdrawn(c: HumanCheck): bool = c.creditWithdrawn and c.feeSwept
```

### Each notice reaches its party in the Inbox and by email once

Every notice the record gains is sent once, keyed by the check and its
position, through the existing Inbox notices and the generic private email
with a secure Inbox link, and its email is not optional because each one
starts, changes or ends a money deadline: the requester hears of a claim
awaiting assignment, a deposit, assignment or delivery that does not match,
and a delivery that starts the 72-hour window; the checker hears of the
assignment that starts the delivery window and of a dispute; both hear of a
decision and of a credited payout; the moderators hear of an escalated
dispute and of a resolution that differs from its decision. A notice to the
checker is sent only when a member is recorded as the checker. Members
offered an open request are not notified; they find it on the Human checks
page.

```quint
type NoticeAudience = ToRequester | ToChecker | ToBoth | ToModerators
pure def audienceOf(n: CheckNotice): NoticeAudience =
  if (n == CheckAssigned or n == DisputeOpened) ToChecker
  else if (n == DisputeDecided or n == PayoutCredited) ToBoth
  else if (n == DisputeEscalated or n == ResolutionNotAsDecided) ToModerators
  else ToRequester
pure def requesterHears(n: CheckNotice): bool = audienceOf(n) == ToRequester or audienceOf(n) == ToBoth
pure def checkerHears(n: CheckNotice): bool = audienceOf(n) == ToChecker or audienceOf(n) == ToBoth
pure def lawWindowNoticesReachTheirParty(n: CheckNotice): bool =
  requesterHears(DeliveryLanded) and requesterHears(ClaimAwaitingAssignment) and requesterHears(DepositNotAdmitted)
    and checkerHears(CheckAssigned) and checkerHears(DisputeOpened) and audienceOf(DisputeEscalated) == ToModerators
pure def alwaysNoNoticeBeforeRequest(c: HumanCheck): bool = c.phase == Empty implies c.notices.length() == 0
pure def stepNoticesOnlyGrow(before: HumanCheck, after: HumanCheck): bool =
  after.notices.length() >= before.notices.length()
    and before.notices.every(n => after.notices.includes(n))
```

## Story: Slopbot decides an obvious dispute and a moderator decides the rest, and the resolver signs only the recorded decision

> As an operator who received a bad or missing check, or a checker whose
> finished work is disputed, I want an obvious case decided at once and a
> doubtful one decided by a person, and the fee to move only to the whole
> refund or the fixed split that decision names.

### A dispute holds the fee within the 72-hour window, and Slopbot decides it only when the case is obvious and its reading is confident and recorded

A finalized `Disputed` event, sent by the requester's wallet strictly before
72 hours after delivery with a non-empty reason digest, holds the fee and
tells the checker. Two cases are decided by rule, with no model: an on-chain
delivery with no browser report of the recorded checker is a non-delivery,
and one whose digest differs from that report is a fake delivery; both
uphold the dispute (the requester was scammed), and the decision records the
on-chain digest as its evidence. Otherwise Slopbot reads the dispute with two
independent real model calls, each given the kind, the written steps, the
named environment, the delivery's verdict and notes, whether evidence of the
required size was delivered, the timing and the requester's reason, all as
untrusted data. It decides alone only when both readings are available, name
the same obviously one-sided case and outcome over the same evidence digest,
and each has a confidence of at least 90 hundredths (`botConfidenceHundredths`,
a proposed value awaiting the owner's confirmation, PRD section 9): finished
work disputed by its requester rejects the dispute (the checker was ripped
off), and a non-delivery or fake delivery upholds it. Its decision records
the exact model, provider, the digest of the evidence it read and the lower
confidence. Anything else, including a disagreement or an unavailable or
incomplete reading, emails the moderators through the existing generic
private notice with a secure Inbox link and waits for a moderator.

```quint
type ObviousCase = NotObvious | NoDelivery | FakeDelivery | FinishedWorkDisputed
type BotReading = { available: bool, uphold: bool, obvious: ObviousCase, model: str, provider: str,
  evidenceDigest: str, confidenceHundredths: int }
pure val botConfidenceHundredths = 90
pure def autoDecides(r: BotReading): bool =
  r.available and r.model != "" and r.provider != "" and r.evidenceDigest != ""
    and r.confidenceHundredths >= botConfidenceHundredths and r.confidenceHundredths <= 100
    and (((r.obvious == NoDelivery or r.obvious == FakeDelivery) and r.uphold)
      or (r.obvious == FinishedWorkDisputed and not(r.uphold)))
pure def readingsAgree(first: BotReading, second: BotReading): bool =
  autoDecides(first) and autoDecides(second) and first.obvious == second.obvious and first.uphold == second.uphold
    and first.evidenceDigest == second.evidenceDigest and first.model == second.model
    and first.provider == second.provider
pure def ruleCase(c: HumanCheck): ObviousCase =
  if (c.checker == 0 or not(c.browserDelivered)) NoDelivery
  else if (c.chainReportDigest != c.reportDigest) FakeDelivery
  else NotObvious
pure def canDecideByRule(c: HumanCheck): bool =
  c.phase == Disputed and not(c.decision.decided) and not(c.escalated) and ruleCase(c) != NotObvious
    and c.chainReportDigest != ""
pure def decideByRule(c: HumanCheck): HumanCheck =
  { ...c, decision: { ...noDecision, decided: true, uphold: true, byBot: true, byRule: true,
      evidenceDigest: c.chainReportDigest, confidenceHundredths: 100 },
    notices: c.notices.append(DisputeDecided) }
pure def canObserveDisputed(c: HumanCheck, reasonDigest: str, eventKey: int, finalized: bool): bool =
  c.phase == Delivered and reasonDigest != "" and fresh(c, eventKey, finalized)
pure def observeDisputed(c: HumanCheck, reasonDigest: str, eventKey: int, finalized: bool): HumanCheck =
  { ...c, phase: Disputed, disputedAt: c.now, disputeReasonDigest: reasonDigest, seen: c.seen.append(eventKey),
    notices: c.notices.append(DisputeOpened) }
pure def canAdjudicate(c: HumanCheck, first: BotReading, second: BotReading): bool =
  c.phase == Disputed and not(c.decision.decided) and not(c.escalated) and ruleCase(c) == NotObvious
pure def lowerConfidence(first: BotReading, second: BotReading): int =
  if (first.confidenceHundredths <= second.confidenceHundredths) first.confidenceHundredths
  else second.confidenceHundredths
pure def adjudicate(c: HumanCheck, first: BotReading, second: BotReading): HumanCheck =
  if (readingsAgree(first, second))
    { ...c, decision: { decided: true, uphold: first.uphold, byBot: true, byRule: false, model: first.model,
        provider: first.provider, evidenceDigest: first.evidenceDigest,
        confidenceHundredths: lowerConfidence(first, second), moderator: 0 },
      notices: c.notices.append(DisputeDecided) }
  else { ...c, escalated: true, notices: c.notices.append(DisputeEscalated) }
pure def lawBotDecidesOnlyObviousConfidentRecordedCases(reading: BotReading): bool =
  autoDecides(reading) implies
    (reading.available and reading.model != "" and reading.provider != "" and reading.evidenceDigest != ""
      and reading.confidenceHundredths >= botConfidenceHundredths and reading.obvious != NotObvious)
pure def lawOneReadingNeverDecides(c: HumanCheck, first: BotReading, second: BotReading): bool =
  (canAdjudicate(c, first, second) and (not(autoDecides(first)) or not(autoDecides(second))
    or first.obvious != second.obvious or first.uphold != second.uphold)) implies
    not(adjudicate(c, first, second).decision.decided)
pure def lawUnsureBotEmailsModerators(c: HumanCheck, first: BotReading, second: BotReading): bool =
  (canAdjudicate(c, first, second) and not(readingsAgree(first, second))) implies
    (adjudicate(c, first, second).escalated and not(adjudicate(c, first, second).decision.decided)
      and adjudicate(c, first, second).notices.includes(DisputeEscalated))
pure def lawChainOnlyDeliveryDecidedByRule(c: HumanCheck): bool =
  (c.phase == Disputed and not(c.decision.decided) and not(c.escalated) and c.chainReportDigest != ""
    and (c.checker == 0 or not(c.browserDelivered) or c.chainReportDigest != c.reportDigest)) implies
    (canDecideByRule(c) and decideByRule(c).decision.uphold)
pure def alwaysEscalationNoticed(c: HumanCheck): bool = c.escalated implies c.notices.includes(DisputeEscalated)
pure def alwaysDisputeTold(c: HumanCheck): bool = c.disputedAt > 0 implies c.notices.includes(DisputeOpened)
```

### A moderator who is neither requester nor checker decides an escalated dispute once

Only an escalated, undecided dispute reaches a moderator. The moderator is
an authenticated moderator (`isModerator`) whose permanent account ID is
positive and distinct from both the requester and the checker. Upholding
refunds the whole fee and records one bad-check strike against the claimed
checker; rejecting pays the split with no strike. Only a moderator's upheld
decision records a strike; a decision Slopbot made alone records none. No
appeal of a decision Slopbot made alone exists yet: its outcome is final on
chain, and whether to add one is an open owner decision (PRD section 9).

```quint
pure def canResolveDispute(c: HumanCheck, by: int, isModerator: bool, uphold: bool): bool =
  c.phase == Disputed and c.escalated and not(c.decision.decided) and by > 0 and isModerator
    and by != c.requester and by != c.checker
pure def resolveDispute(c: HumanCheck, by: int, isModerator: bool, uphold: bool): HumanCheck =
  { ...c, arbiter: by, decision: { ...noDecision, decided: true, uphold: uphold, moderator: by },
    notices: c.notices.append(DisputeDecided) }
pure def lawModeratorDecidesOnlyEscalatedDisputes(c: HumanCheck, by: int, isModerator: bool, uphold: bool): bool =
  canResolveDispute(c, by, isModerator, uphold) implies (c.escalated and isModerator and by != c.requester)
```

### The dispute resolver signs only a recorded decision, and the fee follows the finalized resolution

The dispute-resolver key signs `resolve` for a disputed deposit only after
the decision is recorded, and only that decision's outcome: a whole refund
for an upheld dispute, the fixed split for a rejected one. The record follows
the finalized `Resolved` event. A refund records a strike only when a
moderator upheld the dispute. A resolution that differs from the recorded
decision, or arrives without one, is still followed as the chain says, is
flagged to the moderators and records no strike. Released, refunded and
cancelled are final. No moderator is recorded before a dispute, nothing is
decided or paid while the request waits for its deposit, and only the claimed
checker's browser delivery, after assignment, is ever recorded.

```quint
pure def canSignResolution(c: HumanCheck): bool = c.phase == Disputed and c.decision.decided and not(c.resolverSigned)
pure def signResolution(c: HumanCheck): HumanCheck = { ...c, resolverSigned: true }
pure def canObserveResolution(c: HumanCheck, refund: bool, eventKey: int, finalized: bool): bool =
  c.phase == Disputed and fresh(c, eventKey, finalized)
pure def resolvedAsDecided(c: HumanCheck, refund: bool): bool =
  c.resolverSigned and c.decision.decided and c.decision.uphold == refund
pure def observeResolution(c: HumanCheck, refund: bool, eventKey: int, finalized: bool): HumanCheck =
  val seenNow = { ...c, seen: c.seen.append(eventKey),
    notices: if (resolvedAsDecided(c, refund)) c.notices else c.notices.append(ResolutionNotAsDecided) }
  if (refund)
    { ...seenNow, phase: Refunded, resolution: DisputeUpheld, escrowHeld: 0, requesterRefunded: c.escrowHeld,
      checkerStrikeRecorded: resolvedAsDecided(c, refund) and c.checker > 0 and c.decision.moderator > 0
        and not(c.decision.byBot) }
  else releaseEscrow(ByResolution, DisputeRejected, seenNow)
pure def lawResolverSignsOnlyARecordedDecision(c: HumanCheck): bool =
  canSignResolution(c) implies (c.phase == Disputed and c.decision.decided)
pure def alwaysMoneyConserved(c: HumanCheck): bool =
  if (c.phase == Empty)
    c.escrowHeld == 0 and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == 0
      and c.feeMinor == 0 and c.shareBps == 0 and c.requester == 0 and c.checker == 0 and c.arbiter == 0
      and c.resolution == NoResolution and not(c.checkerStrikeRecorded)
  else
    c.feeMinor >= minFeeMinor and c.feeMinor <= maxFeeMinor
      and c.shareBps >= minCheckerShareBps and c.shareBps <= maxCheckerShareBps
      and c.requester > 0 and c.requesterWallet != "" and validPackage(c.pkg)
      and (if (c.phase == Requested)
        c.escrowHeld == 0 and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == 0
      else c.escrowHeld + c.checkerPaid + c.platformPaid + c.requesterRefunded == c.feeMinor)
pure def alwaysEscrowMatchesPhase(c: HumanCheck): bool =
  (heldPhase(c.phase) implies
    (c.escrowHeld == c.feeMinor and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == 0
      and c.resolution == NoResolution and not(c.checkerStrikeRecorded) and c.route == NotReleased))
  and (c.phase == Released implies
    (c.escrowHeld == 0 and c.checkerPaid == checkerPayout(c.feeMinor, c.shareBps)
      and c.platformPaid == platformFee(c.feeMinor, c.shareBps) and c.requesterRefunded == 0
      and not(c.checkerStrikeRecorded) and c.route != NotReleased))
  and ((c.phase == Refunded or c.phase == Cancelled) implies
    (c.escrowHeld == 0 and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == c.feeMinor))
pure def alwaysRolesDistinct(c: HumanCheck): bool =
  (c.checker > 0 implies c.checker != c.requester)
    and (c.arbiter > 0 implies (c.arbiter != c.requester and c.arbiter != c.checker))
    and (c.phase == Claimed implies (c.checker > 0 and c.checkerWallet != ""))
    and ((c.phase == Assigned or c.phase == Delivered or c.phase == Disputed) implies c.checkerWallet != "")
    and ((c.phase == Requested or c.phase == Open) implies (c.checker == 0 and c.checkerWallet == ""))
pure def alwaysStrikeOnlyOnUpheldDispute(c: HumanCheck): bool =
  c.checkerStrikeRecorded iff (c.resolution == DisputeUpheld and c.checker > 0 and resolvedAsDecided(c, true)
    and c.decision.moderator > 0 and not(c.decision.byBot))
pure def alwaysDecisionRecordedWithItsSource(c: HumanCheck): bool =
  c.decision.decided implies
    (if (c.decision.byRule) c.decision.byBot and c.decision.model == "" and c.decision.provider == ""
      and c.decision.evidenceDigest != "" and c.decision.uphold and c.decision.moderator == 0
    else if (c.decision.byBot) c.decision.model != "" and c.decision.provider != "" and c.decision.evidenceDigest != ""
      and c.decision.confidenceHundredths >= botConfidenceHundredths and c.decision.moderator == 0
    else c.decision.moderator > 0 and c.decision.moderator == c.arbiter and not(c.decision.byRule))
pure def lawBotDecisionRecordsNoStrike(c: HumanCheck, refund: bool, eventKey: int, finalized: bool): bool =
  (canObserveResolution(c, refund, eventKey, finalized) and c.decision.byBot and not(c.checkerStrikeRecorded)) implies
    not(observeResolution(c, refund, eventKey, finalized).checkerStrikeRecorded)
pure def alwaysClockPositive(c: HumanCheck): bool = c.now > 0
pure def alwaysNoArbiterBeforeDispute(c: HumanCheck): bool =
  (c.phase == Requested implies
    (c.resolution == NoResolution and c.route == NotReleased and not(c.checkerStrikeRecorded)))
    and ((c.phase != Disputed and not(terminal(c.phase))) implies c.arbiter == 0)
pure def alwaysBrowserDeliveryOnlyByTheChecker(c: HumanCheck): bool =
  c.browserDelivered implies
    (c.checker > 0 and c.phase != Requested and c.phase != Open and c.phase != Claimed)
pure def stepTerminalIsIrreversible(before: HumanCheck, after: HumanCheck): bool =
  terminal(before.phase) implies
    (after.phase == before.phase and after.escrowHeld == before.escrowHeld
      and after.checkerPaid == before.checkerPaid and after.platformPaid == before.platformPaid
      and after.requesterRefunded == before.requesterRefunded and after.resolution == before.resolution
      and after.checkerStrikeRecorded == before.checkerStrikeRecorded)
pure def sometimesAcceptedRelease(c: HumanCheck): bool = c.phase == Released and c.route == ByRequester and c.checkerPaid > 0
pure def sometimesAutoReleased(c: HumanCheck): bool =
  c.phase == Released and c.route == ByCollect and c.now >= c.deliveredAt + disputeWindowSeconds
pure def sometimesDisputeUpheldRefund(c: HumanCheck): bool = c.phase == Refunded and c.resolution == DisputeUpheld and c.checkerStrikeRecorded
pure def sometimesDisputeRejectedRelease(c: HumanCheck): bool = c.phase == Released and c.resolution == DisputeRejected and c.checkerPaid > 0
pure def sometimesExpiredRefund(c: HumanCheck): bool = c.phase == Refunded and c.resolution == NoResolution and c.requesterRefunded > 0
pure def sometimesCancelledByRequester(c: HumanCheck): bool = c.phase == Cancelled and c.requesterRefunded > 0
pure def sometimesBotRefundedFakeDelivery(c: HumanCheck): bool =
  c.phase == Refunded and c.decision.byBot and c.notices.includes(DeliveryNotMatched)
pure def sometimesBotRefundedWithoutStrike(c: HumanCheck): bool =
  c.phase == Refunded and c.decision.byBot and not(c.decision.byRule) and not(c.checkerStrikeRecorded)
pure def sometimesBotPaidDisputedFinishedWork(c: HumanCheck): bool =
  c.phase == Released and c.resolution == DisputeRejected and c.decision.byBot
pure def sometimesRevokedWhileClaimHeld(c: HumanCheck): bool = c.phase == Cancelled and c.checker > 0 and c.assignedAt == 0
pure def sometimesUnmatchedAssignmentNoticed(c: HumanCheck): bool =
  c.phase == Assigned and c.checker == 0 and c.notices.includes(AssignmentNotMatched)
pure def sometimesDepositNotAdmitted(c: HumanCheck): bool = c.phase == Requested and c.notices.includes(DepositNotAdmitted)
```

### Simulation samples exercise matching and mismatched chain events, wallets and readings

These input sets bound simulation only.

```quint
pure val validPkg: ReviewPackage = { repositoryId: 101, baseRevision: "abc123", diffDigest: "diff-sha",
  summaryDigest: "brief-sha", sizeBytes: 4096, redacted: true }
pure val pkgValues = Set(validPkg, { ...validPkg, redacted: false }, { ...validPkg, sizeBytes: maxPackageBytes + 1 })
pure val checkerOptedIn: CO::CheckerOptIn =
  CO::optIn({ ...CO::initial, member: 20 }, 20, CO::BrowserSession, CO::allCheckKinds)
pure val goodProfile: CheckerProfile = { verifiedHuman: true, restricted: false, activeStrikes: 0, repositoryQualified: true,
  optIn: checkerOptedIn, baseWallet: "0xchecker" }
pure val profileValues = Set(goodProfile, { ...goodProfile, restricted: true },
  { ...goodProfile, activeStrikes: 3 }, { ...goodProfile, verifiedHuman: false },
  { ...goodProfile, repositoryQualified: false }, { ...goodProfile, baseWallet: "" },
  { ...goodProfile, baseWallet: "0xrequester" },
  { ...goodProfile, optIn: CO::optOut(checkerOptedIn, 20, CO::BrowserSession) },
  { ...goodProfile, optIn: { ...CO::initial, member: 20 } },
  { ...goodProfile, optIn: { ...checkerOptedIn, member: 30 } },
  { ...goodProfile, optIn: CO::optIn(checkerOptedIn, 20, CO::BrowserSession, Set(CO::ChangeReview)) })
pure val otherProfileValues = profileValues
pure val deviceTestRequest: CheckRequest = { kind: CO::DeviceTest, stepsDigest: "steps-sha",
  environment: "Pixel 8, Android 15, Chrome 131" }
pure val manualQaRequest: CheckRequest = { kind: CO::ManualQa, stepsDigest: "steps-sha", environment: "" }
pure val requestValues = Set(changeReviewRequest, manualQaRequest, deviceTestRequest,
  { ...manualQaRequest, stepsDigest: "" }, { ...deviceTestRequest, environment: "" })
pure val recordingEvidence: Evidence = { digest: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  sizeBytes: 52428800 }
pure val evidenceValues = Set(noEvidence, recordingEvidence, { ...recordingEvidence, sizeBytes: maxEvidenceBytes + 1 })
pure val testTerms: CheckTerms = { network: "base-sepolia", chainId: 84532, confirmations: 30, contract: "0xcontract",
  startBlock: 1, token: "0xusdc", feeWallet: "0xtestfee", resolver: "0xresolver", codeHash: "0xcode" }
pure val matchingFacts: ContractFacts = { token: "0xusdc", feeWallet: "0xtestfee", resolver: "0xresolver",
  codeHash: "0xcode", depositsPaused: true }
pure val factsValues = Set(matchingFacts, { ...matchingFacts, depositsPaused: false },
  { ...matchingFacts, resolver: "0xother" }, { ...matchingFacts, codeHash: "0xotherCode" })
pure val payeeValues = Set("0xrequester", "0xchecker", "0xother")
pure val amountValues = Set(8500000, 1500000, 10000000, 1)
pure val termsValues = Set(testTerms, baseMainnetTerms)
pure val modeValues = Set(ModeOff, ModeDryRun, ModeLive)
pure val checkIdValues = Set("check-1", "")
pure val walletValues = Set("0xrequester", "0xchecker", "0xother", "")
pure val goodDeposit: ChainDeposit = { eventKey: 1, finalized: true, contract: "0xcontract", token: "0xusdc",
  checkId: "check-1", depositor: "0xrequester", amount: 10000000, shareBps: 8500 }
pure val depositValues = Set(goodDeposit, { ...goodDeposit, eventKey: 2, depositor: "0xstranger" },
  { ...goodDeposit, eventKey: 3, amount: 1000000 }, { ...goodDeposit, eventKey: 4, shareBps: 8000 },
  { ...goodDeposit, eventKey: 5, finalized: false })
pure val fakeDeliveryReading: BotReading = { available: true, uphold: true, obvious: FakeDelivery, model: "model-x",
  provider: "provider-y", evidenceDigest: "evidence-sha", confidenceHundredths: 95 }
pure val finishedWorkReading: BotReading = { ...fakeDeliveryReading, uphold: false, obvious: FinishedWorkDisputed }
pure val readingValues = Set(fakeDeliveryReading, finishedWorkReading,
  { ...fakeDeliveryReading, confidenceHundredths: 80 }, { ...fakeDeliveryReading, obvious: NotObvious },
  { ...fakeDeliveryReading, available: false }, { ...fakeDeliveryReading, model: "" },
  { ...finishedWorkReading, uphold: true })
pure val firstValues = readingValues
pure val secondValues = readingValues
pure val fromValues = payeeValues
pure val byValues = Set(10, 20, 30, 0)
pure val requesterValues = Set(10, 20)
pure val feeMinorValues = Set(1000000, 10000000, 500000000, 999999)
pure val shareBpsValues = Set(8500, 8000, 8501)
pure val secondsValues = Set(3600, 86400, 259200)
pure val eventKeyValues = Set(1, 2, 3, 4, 5, 6, 7, 8)
pure val digestValues = Set("report-sha", "other-sha")
pure val eval_refuse_canElapse = { seconds: -1 }
pure val reportDigestValues = Set("report-sha", "")
pure val reasonDigestValues = Set("reason-sha", "")
pure val eval_witness_sometimesAcceptedRelease = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeReleased", 4, true, 10))
pure val eval_witness_sometimesAutoReleased = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, NeedsChanges, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("elapse", 259200, 10),
  ("observeCollected", 4, true, 10))
pure val eval_witness_sometimesDisputeUpheldRefund = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, DoNotSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeDisputed", "reason-sha", 4, true, 10),
  ("adjudicate", { ...fakeDeliveryReading, obvious: NotObvious }, { ...fakeDeliveryReading, obvious: NotObvious }, 10),
  ("resolveDispute", 30, true, true),
  ("signResolution", 10),
  ("observeResolution", true, 5, true, 10))
pure val eval_witness_sometimesDisputeRejectedRelease = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeDisputed", "reason-sha", 4, true, 10),
  ("adjudicate", { ...fakeDeliveryReading, available: false }, finishedWorkReading, 10),
  ("resolveDispute", 30, true, false),
  ("signResolution", 10),
  ("observeResolution", false, 5, true, 10))
pure val eval_witness_sometimesBotRefundedFakeDelivery = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "other-sha", 3, true, 10),
  ("observeDisputed", "reason-sha", 4, true, 10),
  ("decideByRule", 10),
  ("signResolution", 10),
  ("observeResolution", true, 5, true, 10))
pure val eval_witness_sometimesBotPaidDisputedFinishedWork = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeDisputed", "reason-sha", 4, true, 10),
  ("adjudicate", finishedWorkReading, finishedWorkReading, 10),
  ("signResolution", 10),
  ("observeResolution", false, 5, true, 10))
pure val eval_witness_sometimesBotRefundedWithoutStrike = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, DoNotSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeDisputed", "reason-sha", 4, true, 10),
  ("adjudicate", fakeDeliveryReading, fakeDeliveryReading, 10),
  ("signResolution", 10),
  ("observeResolution", true, 5, true, 10))
pure val eval_witness_sometimesSplitCreditedToChecker = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeReleased", 4, true, 10),
  ("observeCredited", "0xchecker", 8500000, 5, true, 10))
pure val eval_witness_sometimesCreditWithdrawn = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", noEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeReleased", 4, true, 10),
  ("observeCredited", "0xchecker", 8500000, 5, true, 10),
  ("observeFeeOwed", 1500000, 6, true, 10),
  ("observeCreditWithdrawn", "0xchecker", 7, true, 10),
  ("observeFeesSwept", 8, true, 10))
pure val eval_witness_sometimesExpiredRefund = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("elapse", 259200, 10),
  ("observeExpired", 2, true, 10))
pure val eval_witness_sometimesCancelledByRequester = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("observeRevoked", 2, true, 10))
pure val eval_witness_sometimesRevokedWhileClaimHeld = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeRevoked", 2, true, 10))
pure val eval_witness_sometimesUnmatchedAssignmentNoticed = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("elapse", 86400, 10),
  ("lapseClaim", 10),
  ("observeAssigned", "0xchecker", 2, true, 10))
pure val eval_witness_sometimesDepositNotAdmitted = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", { ...goodDeposit, eventKey: 2, depositor: "0xstranger" }, 10))
pure val eval_witness_canObserveReopened = (
  ("openCheck", 10, validPkg, 10000000, 8500, changeReviewRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("elapse", 86400, 10),
  ("observeReopened", 3, true, 10))
pure val eval_witness_sometimesHandsOnReleasedWithEvidence = (
  ("openCheck", 10, validPkg, 10000000, 8500, deviceTestRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha", recordingEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10),
  ("observeReleased", 4, true, 10))
pure val eval_witness_sometimesDeviceTestDelivered = (
  ("openCheck", 10, validPkg, 10000000, 8500, deviceTestRequest, "0xrequester", testTerms, ModeLive, "check-1"),
  ("observeDeposit", goodDeposit, 10),
  ("claimCheck", 20, goodProfile, CO::BrowserSession),
  ("observeAssigned", "0xchecker", 2, true, 10),
  ("deliverCheck", 20, NeedsChanges, "report-sha", recordingEvidence, CO::BrowserSession),
  ("observeDelivered", "report-sha", 3, true, 10))
```
