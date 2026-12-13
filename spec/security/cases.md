# Private case review, awards and appeals

PRD sections 8 and 10 keep receipt, remediation, award, payment and
disclosure as independent states of one permanent private case
(remediation and disclosure in [their own machine](./remediation.md))
(`security_cases`, migrations `0026`, `0028`, `0061` and `0101`). Actor 1 is
the representative reporter. Every other actor's authority comes from the
current `Authority` snapshot, never from an event parameter: the shell
computes it on each request from the session and the current project
revision (technical approvers and financial approvers from the project's
GitHub authority and program roles, moderators from
`PROJECT_MODERATOR_GITHUB_IDS`, participation bans from the access service,
related parties from the program's approvers, dispute contacts and sponsor,
and the program restriction from the enforcement record). A newer snapshot
replaces the old one and advances its epoch, so a decision prepared under a
revoked role cannot commit. Triager membership is case state.

Owner decision D10 (`backend/security/README.md`, "Roles") lets one person
hold the technical and financial roles. Powers stay separate per role: a
triager cannot decide, a financial approver sees only award and payment
fields, and a moderator decides only appeals and related-party reviews.

## Story: Receive a permanent private case under frozen terms

### A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim

A Slop or GitHub-verified receipt is created by the intake and forwarding
specifications with terms the [program](./program.md) issued at receipt; a
maintainer's import of the program's GitHub private reports, or the
automatic import below, creates GitHub-verified receipts the same way. A
legacy reporter claim (before which no finding, award, appeal or
relatedness exists) stays a claim until a current technical approver
verifies that the GitHub advisory names this reporter, freezing the terms in
force at the maintainer-attested receipt time, or rejects the link, or until
a receipt check settles it against GitHub (below). A current security
maintainer may also record a GitHub advisory's case directly (`mode:
"record"` of `POST /api/v1/security-cases`, `createCase` in
`backend/security/handler.ts`): with explicit confirmation, for a reporter
other than themselves, at an attested past receipt time and under the terms
in force then; the case is verified at once, with the maintainer-attested
source. The shell refuses a caller without the maintainer role (403
`forbidden`), a missing confirmation (400 `confirmation_required`), the
caller's own report (403 `conflicted`) and an advisory that already has a
verified case (409 `advisory_already_recorded`). The
receipt guard checks the full term validity (`T::validReceipt`); the terms
then never change (`stepReceiptFrozen`). Cases
received before discretionary awards arrive through the migration import
with their reserved or capacity-exhausted award. The receipt, its source and
its terms are immutable once verified.

```quint
import money as M from "../settlement/money"
import terms as T from "./terms"
type Submission = NotReceived | Claimed | Verified | LinkRejected
type ReceiptSource = NoSource | SlopReceived | GithubVerified | MaintainerAttested
type Historical = NewReceipt | ImportedReservation | ImportedCapacityWait
type Receipt = Received | NeedsInformation | Triaging | Confirmed | Duplicate | OutOfScope | Rejected | Disputed
type Award = NotApplicable | Pending | Ineligible | Reserved | CapacityExhausted | Approved
type Commitment = NoCommitment | VaultReservation | DirectAward | FullAwardHeld
type PaymentState = PaymentNotApplicable | RailUnavailable
type Related = NotAssessed | Unrelated | RelatedParty
type RelatedReview = ReviewNotApplicable | ReviewPending | ReviewApproved | ReviewRefused
type AppealState = NoAppeal | AppealOpen | Upheld | Returned
type TriageState = NoTriage | TriageQueued | TriageRunning | TriageComplete | TriageFailed | TriageUnavailable
type Authority = { epoch: int, technical: List[int], financial: List[int], moderators: List[int], banned: List[int],
  relatedParties: List[int], programRestricted: bool }
type AppealRecord = { from: Receipt, resolution: AppealState, by: int }
type Triage = { state: TriageState, appealRevision: int, attempt: int, startedAt: int, escalated: bool, belowFloor: bool, returnDraft: bool,
  exclusions: T::ExclusionContext }
type PrivateCase = { reporter: int, submission: Submission, source: ReceiptSource, terms: T::ReceiptTerms, revision: int,
  reportVersion: int, authority: Authority, triagers: List[int], triagerEpoch: int, revokedTriagers: List[int], memberEvents: int,
  receipt: Receipt, severity: T::Severity, loss: T::LossFinding, inScope: bool, rootCause: int, duplicateOf: int,
  award: Award, grossChosen: M::Amount, commitment: Commitment, payment: PaymentState,
  related: Related, relatedReview: RelatedReview, deciders: List[int],
  appeal: AppealState, appealFrom: Receipt, appealHistory: List[AppealRecord], triage: Triage, routine: RoutineMark,
  depositHeld: bool, spamMarked: bool }
type RoutineMark = { closed: bool, returned: bool, proofAsked: int, proofDueAt: int }
pure val noRoutine: RoutineMark = { closed: false, returned: false, proofAsked: 0, proofDueAt: 0 }
pure val noAuthority: Authority = { epoch: 0, technical: List(), financial: List(), moderators: List(), banned: List(),
  relatedParties: List(), programRestricted: false }
pure val noAppealRecord: AppealRecord = { from: Received, resolution: NoAppeal, by: 0 }
pure val noTriage: Triage = { state: NoTriage, appealRevision: 0, attempt: 0, startedAt: 0, escalated: false, belowFloor: false, returnDraft: false,
  exclusions: T::noExclusions }
pure val initial: PrivateCase = { reporter: 1, submission: NotReceived, source: NoSource, terms: T::unpaidTerms(0, 0), revision: 0,
  reportVersion: 0, authority: noAuthority, triagers: List(), triagerEpoch: 0, revokedTriagers: List(), memberEvents: 0,
  receipt: Received, severity: T::SeverityUnset, loss: T::LossUnset, inScope: false, rootCause: 0, duplicateOf: 0,
  award: NotApplicable, grossChosen: M::zero, commitment: NoCommitment, payment: PaymentNotApplicable,
  related: NotAssessed, relatedReview: ReviewNotApplicable, deciders: List(),
  appeal: NoAppeal, appealFrom: Received, appealHistory: List(), triage: noTriage, routine: noRoutine,
  depositHeld: false, spamMarked: false }
pure def historicalAllowed(terms: T::ReceiptTerms, history: Historical, gross: M::Amount): bool =
  history == NewReceipt or (terms.paidTerms and terms.fundingPolicy == T::Prefunded
    and (history == ImportedCapacityWait or T::amountAllowed(terms, gross)))
pure def canReceive(c: PrivateCase, source: ReceiptSource, terms: T::ReceiptTerms, history: Historical, gross: M::Amount, reportVersion: int): bool =
  c.submission == NotReceived and (source == SlopReceived or source == GithubVerified) and T::validReceipt(terms)
    and reportVersion > 0 and historicalAllowed(terms, history, gross)
pure def receive(c: PrivateCase, source: ReceiptSource, terms: T::ReceiptTerms, history: Historical, gross: M::Amount, reportVersion: int): PrivateCase =
  { ...c, submission: Verified, source: source, terms: terms, revision: 1, reportVersion: reportVersion,
    award: if (not(terms.paidTerms)) NotApplicable else if (history == ImportedReservation) Reserved
      else if (history == ImportedCapacityWait) CapacityExhausted else Pending,
    grossChosen: if (history == ImportedReservation) gross else M::zero,
    commitment: if (history == ImportedReservation) VaultReservation else NoCommitment }
pure def canClaim(c: PrivateCase, by: int): bool = c.submission == NotReceived and by == c.reporter
pure def claim(c: PrivateCase, by: int): PrivateCase = { ...c, submission: Claimed, revision: 1 }
pure def technicalNow(c: PrivateCase, by: int, checkedEpoch: int): bool = checkedEpoch == c.authority.epoch and checkedEpoch > 0
  and c.authority.technical.includes(by) and by != c.reporter
pure def canVerifyLink(c: PrivateCase, by: int, checkedEpoch: int, terms: T::ReceiptTerms): bool =
  c.submission == Claimed and technicalNow(c, by, checkedEpoch) and T::validReceipt(terms) and not(heldFor(c, by))
pure def verifyLink(c: PrivateCase, by: int, checkedEpoch: int, terms: T::ReceiptTerms): PrivateCase =
  { ...c, submission: Verified, source: MaintainerAttested, terms: terms, revision: c.revision + 1, reportVersion: 1,
    award: if (terms.paidTerms) Pending else NotApplicable }
pure def canRejectLink(c: PrivateCase, by: int, checkedEpoch: int): bool = c.submission == Claimed and technicalNow(c, by, checkedEpoch)
  and not(heldFor(c, by))
pure def rejectLink(c: PrivateCase, by: int, checkedEpoch: int): PrivateCase = { ...c, submission: LinkRejected, revision: c.revision + 1 }
pure def canRecordAttested(c: PrivateCase, by: int, checkedEpoch: int, terms: T::ReceiptTerms, confirmed: bool): bool =
  c.submission == NotReceived and technicalNow(c, by, checkedEpoch) and confirmed and T::validReceipt(terms)
pure def recordAttested(c: PrivateCase, by: int, checkedEpoch: int, terms: T::ReceiptTerms, confirmed: bool): PrivateCase =
  { ...c, submission: Verified, source: MaintainerAttested, terms: terms, revision: 1, reportVersion: 1,
    award: if (terms.paidTerms) Pending else NotApplicable }
pure def alwaysUnpaidHasNoAward(c: PrivateCase): bool = c.terms.paidTerms == (c.award != NotApplicable)
pure def alwaysVerifiedReceiptValid(c: PrivateCase): bool = (c.submission == Verified implies c.terms.revision >= 0
  and c.terms.receivedAt > 0 and c.source != NoSource and c.reportVersion > 0 and c.revision > 0)
  and (c.submission != Verified implies c.award == NotApplicable)
pure def alwaysUnreceivedBlank(c: PrivateCase): bool = c.revision >= 0 and (c.submission != Verified implies
  c.receipt == Received and c.appeal == NoAppeal and c.commitment == NoCommitment and c.payment == PaymentNotApplicable
  and c.related == NotAssessed and c.relatedReview == ReviewNotApplicable and c.triage.state == NoTriage
  and c.triagers.length() == 0)
  and (c.submission == NotReceived implies c.revision == 0)
pure def stepReceiptFrozen(before: PrivateCase, after: PrivateCase): bool = after.reporter == before.reporter and
  (before.submission == Verified implies after.submission == Verified and after.terms == before.terms and after.source == before.source)
  and (before.submission == LinkRejected implies after.submission == LinkRejected) and after.revision >= before.revision
pure def sometimesLinkRejected(c: PrivateCase): bool = c.submission == LinkRejected
pure def sometimesAttestedReceipt(c: PrivateCase): bool = c.source == MaintainerAttested
pure def sometimesUnpaidReceipt(c: PrivateCase): bool = c.submission == Verified and c.award == NotApplicable
pure def sometimesReceivedBeforeAnyRevision(c: PrivateCase): bool = c.submission == Verified and c.terms.revision == 0
```

### A claimed link settles against GitHub when its reporter or a maintainer checks the receipt

While a link is claimed, its reporter or a current security maintainer may
ask for a receipt check (`check-receipt`, `allowedActions` and
`automaticAction` in `backend/security/handler.ts`); the shell checks the
caller with `mayRequestReceiptCheck` before it reads GitHub. The check reads
the complete list of the program repository's GitHub private reports
(`reconcileProgram`: the reporter's own, or all of them for a maintainer,
which also imports every report that has no case yet through the receipt
above). The answer is GitHub's, not the caller's: the shell sends
`settleClaim` only from that complete list read, as the GitHub receipt
service, never from a request. A report of this advisory whose GitHub author
is the claimant verifies the claim with the GitHub-verified source, GitHub's
creation time as the receipt time and the terms in force then. When the
complete list has no such report, the claim is rejected (`receipt-mismatch`
event, `link-rejected`). An unreadable list writes nothing (503
`receipt_check_unavailable`), and an advisory already held by a verified case
or GitHub's copy of a report saved on Slop leaves the claim as it is; the
shell sends no event for either. A maintainer may still verify or reject the
link by hand.

```quint
pure val githubReceiptService = -1
pure def mayRequestReceiptCheck(c: PrivateCase, actor: int, checkedEpoch: int): bool =
  c.submission == Claimed and (actor == c.reporter or technicalNow(c, actor, checkedEpoch)) and not(heldFor(c, actor))
pure def canSettleClaim(c: PrivateCase, by: int, listed: bool, terms: T::ReceiptTerms): bool =
  c.submission == Claimed and by == githubReceiptService and (listed implies T::validReceipt(terms))
pure def settleClaim(c: PrivateCase, by: int, listed: bool, terms: T::ReceiptTerms): PrivateCase =
  if (listed) { ...c, submission: Verified, source: GithubVerified, terms: terms, revision: c.revision + 1, reportVersion: 1,
    award: if (terms.paidTerms) Pending else NotApplicable }
  else { ...c, submission: LinkRejected, revision: c.revision + 1 }
```

### Authority snapshots advance and triager membership is audited at the next revision

A newer verified snapshot replaces every role at once. A current technical
approver assigns or revokes a triager; the reporter can never triage their own
case. A triager reads the case only under an assignment made under the current
snapshot (PRD section 8, "Private data and retention": only currently
authorized case reviewers read retained bodies), so a newer snapshot revokes
every triager, and a current technical approver assigns again whoever still
triages. Membership history and its audit event stay with the case revision.

```quint
pure def canObserveAuthority(c: PrivateCase, snapshot: Authority): bool = snapshot.epoch > c.authority.epoch
pure def observeAuthority(c: PrivateCase, snapshot: Authority): PrivateCase =
  { ...c, authority: snapshot, triagers: List(), revokedTriagers: c.revokedTriagers.concat(c.triagers),
    memberEvents: c.memberEvents + c.triagers.length(), revision: if (c.triagers.length() > 0) c.revision + 1 else c.revision }
pure def canAssignTriager(c: PrivateCase, by: int, checkedEpoch: int, actor: int): bool = c.submission == Verified
  and technicalNow(c, by, checkedEpoch) and actor > 0 and actor != c.reporter and not(c.triagers.includes(actor)) and not(heldFor(c, by))
pure def assignTriager(c: PrivateCase, by: int, checkedEpoch: int, actor: int): PrivateCase =
  { ...c, triagers: c.triagers.append(actor), triagerEpoch: checkedEpoch, revision: c.revision + 1, memberEvents: c.memberEvents + 1 }
pure def canRevokeTriager(c: PrivateCase, by: int, checkedEpoch: int, actor: int): bool = c.submission == Verified
  and technicalNow(c, by, checkedEpoch) and c.triagers.includes(actor) and not(heldFor(c, by))
pure def revokeTriager(c: PrivateCase, by: int, checkedEpoch: int, actor: int): PrivateCase =
  { ...c, triagers: c.triagers.select(t => t != actor), revokedTriagers: c.revokedTriagers.append(actor),
    revision: c.revision + 1, memberEvents: c.memberEvents + 1 }
pure def triagerNow(c: PrivateCase, by: int, checkedEpoch: int): bool = checkedEpoch == c.authority.epoch and checkedEpoch > 0
  and c.triagers.includes(by) and by != c.reporter
pure def moderatorNow(c: PrivateCase, by: int, checkedEpoch: int): bool = checkedEpoch == c.authority.epoch and checkedEpoch > 0
  and c.authority.moderators.includes(by) and by != c.reporter
pure def mayReadBody(c: PrivateCase, actor: int, checkedEpoch: int): bool = c.submission == Verified and not(heldFor(c, actor)) and
  (actor == c.reporter or technicalNow(c, actor, checkedEpoch) or triagerNow(c, actor, checkedEpoch)
    or (moderatorNow(c, actor, checkedEpoch) and (c.appeal == AppealOpen or c.relatedReview == ReviewPending)))
pure def mayReadAward(c: PrivateCase, actor: int, checkedEpoch: int): bool = mayReadBody(c, actor, checkedEpoch)
  or (checkedEpoch == c.authority.epoch and c.authority.financial.includes(actor) and (c.award == Approved or c.award == Reserved)
    and not(heldFor(c, actor)))
pure def alwaysTriagersExcludeReporter(c: PrivateCase): bool = not(c.triagers.includes(c.reporter))
pure def alwaysMembershipAudited(c: PrivateCase): bool = c.memberEvents >= c.revokedTriagers.length() and c.memberEvents >= 0
pure def alwaysTriagersAssignedUnderCurrentSnapshot(c: PrivateCase): bool =
  c.triagers.length() > 0 implies c.triagerEpoch == c.authority.epoch and c.triagerEpoch > 0
pure def stepMembershipHistoryRetained(before: PrivateCase, after: PrivateCase): bool =
  before.revokedTriagers.every(t => after.revokedTriagers.includes(t)) and after.memberEvents >= before.memberEvents
pure def sometimesTriagerRevoked(c: PrivateCase): bool = c.revokedTriagers.length() > 0
pure def sometimesTriagerReassignedAfterSnapshot(c: PrivateCase): bool = c.triagers.length() > 0 and c.authority.epoch > 1
  and c.revokedTriagers.includes(c.triagers.nthOr(0, 0))
```

## Story: Obtain a human decision on every report the routine pass leaves open

### A report that waits for its deposit is its reporter's alone

PRD section 8, "Report deposit" (operator decision of 21 November 2026;
`depositHeld` in `backend/security/report-deposit-hold.ts`, development
commit `c04752ccf`). While the case's [report deposit](./reportDeposit.md)
holds (an asked deposit with no payment and no outcome), only its reporter
reads it or acts on it: every read or action of anyone else answers not found
(`readCase`, `actOnCase` and the case list in `backend/security/handler.ts`,
`authorizedStored` in `backend/security/report-intake.ts`), so no maintainer,
triager, financial approver or moderator verifies, triages, decides or reads
it, and the routine pass skips it. The reporter keeps every action of their
own, a new report version included. The shell loads `depositHeld` with the
case from the deposit row (`held` of the deposit); only the deposit machine
changes it.

```quint
pure def heldFor(c: PrivateCase, by: int): bool = c.depositHeld and by != c.reporter
pure def withDepositHeld(held: bool, c: PrivateCase): PrivateCase = { ...c, depositHeld: held }
pure def lawHeldCaseIsTheReportersAlone(waitingCase: PrivateCase, by: int, checkedEpoch: int, decision: Decision): bool =
  heldFor(waitingCase, by) implies not(mayReadBody(waitingCase, by, checkedEpoch))
    and not(canDecide(waitingCase, by, checkedEpoch, waitingCase.reportVersion, decision))
    and not(canRequestInformation(waitingCase, by, checkedEpoch))
```

### Current technical approvers and triagers request information on the current report version

Screening is advisory and never sets these states; only the
[routine pass](./routineDecisions.md) decides a report itself (below). A
current technical approver or assigned triager asks for information; a
person's request or decision replaces a routine request for proof and its
clock (`planChange` in `backend/security/handler.ts`, development commit
`e836c892c`). The reporter may save a
new immutable report version while the finding is open, including after a
returned appeal; it keeps the receipt state (needs information stays needs
information, `backend/security/report-intake.ts` changes only the case
revision), queues screening of the new version and needs a fresh decision.
A decision binds the report version it read; a revision saved first makes
that decision stale.

```quint
pure def receiptOpen(c: PrivateCase): bool = c.receipt == Received or c.receipt == NeedsInformation or c.receipt == Triaging
pure def committed(c: PrivateCase): bool = c.award == Approved or c.award == Reserved
pure def canRequestInformation(c: PrivateCase, by: int, checkedEpoch: int): bool = c.submission == Verified and receiptOpen(c)
  and (technicalNow(c, by, checkedEpoch) or triagerNow(c, by, checkedEpoch)) and not(heldFor(c, by))
pure def requestInformation(c: PrivateCase, by: int, checkedEpoch: int): PrivateCase =
  { ...c, receipt: NeedsInformation, revision: c.revision + 1, routine: { ...c.routine, proofDueAt: 0 } }
pure def canReviseReport(c: PrivateCase, by: int, version: int): bool = c.submission == Verified and by == c.reporter
  and receiptOpen(c) and not(committed(c)) and version == c.reportVersion + 1
pure def reviseReport(c: PrivateCase, by: int, version: int): PrivateCase =
  { ...c, reportVersion: version, revision: c.revision + 1 }
pure def sometimesInformationProvided(c: PrivateCase): bool = c.receipt == NeedsInformation and c.reportVersion > 1
```

### A technical decision records the finding, duplicate identity and relatedness

The reporter never decides their own case. Once a case is related it stays
related: a declaration, a program approver, dispute contact or sponsor
reporter makes it related. A committed award is never redecided. A person
who rejects a report may mark it as spam (`spam`, only with `rejected`: 400
`invalid_request` "Only a rejected report can be marked spam" otherwise;
`planDecision` in `backend/security/handler.ts`, development commits
`c04752ccf` and `a381f7591`). The mark is the latest decision's: each
decision records its own, and the routine pass never sets one. Only a
person's spam mark lets the [report deposit](./reportDeposit.md) be kept.
The owner's decide form offers the spam mark beside "Rejected" only while
the report deposit is switched on (`REPORT_DEPOSIT_SWITCHED_ON`; operator
decision, 21 November 2026); the action itself accepts it either way.

```quint
type Decision = { finding: Receipt, severity: T::Severity, loss: T::LossFinding, inScope: bool, rootCause: int, duplicateOf: int, declareRelated: bool,
  spam: bool }
pure def reporterRelated(c: PrivateCase): bool = c.related == RelatedParty or c.authority.relatedParties.includes(c.reporter)
pure def canDecide(c: PrivateCase, by: int, checkedEpoch: int, version: int, decision: Decision): bool = c.submission == Verified
  and technicalNow(c, by, checkedEpoch) and receiptOpen(c) and not(committed(c)) and version == c.reportVersion
  and (decision.finding == Confirmed or decision.finding == Duplicate or decision.finding == OutOfScope or decision.finding == Rejected)
  and (decision.finding == Confirmed implies decision.rootCause > 0) and (decision.finding == Duplicate implies decision.duplicateOf > 0)
  and (decision.spam implies decision.finding == Rejected) and not(heldFor(c, by))
pure def decide(c: PrivateCase, by: int, checkedEpoch: int, version: int, decision: Decision): PrivateCase =
  { ...c, receipt: decision.finding, severity: decision.severity, loss: decision.loss, inScope: decision.inScope,
    rootCause: decision.rootCause, duplicateOf: decision.duplicateOf,
    related: if (decision.declareRelated or reporterRelated(c)) RelatedParty else Unrelated,
    deciders: c.deciders.append(by), revision: c.revision + 1, routine: { ...c.routine, proofDueAt: 0 }, spamMarked: decision.spam }
pure def alwaysDecidersExcludeReporter(c: PrivateCase): bool = not(c.deciders.includes(c.reporter))
pure def alwaysConfirmedHasRootCause(c: PrivateCase): bool =
  (c.receipt == Confirmed or (c.appeal == AppealOpen and c.appealFrom == Confirmed)) implies c.rootCause > 0
pure def stepRelatedPermanent(before: PrivateCase, after: PrivateCase): bool = before.related == RelatedParty implies after.related == RelatedParty
pure def stepDecidersRetained(before: PrivateCase, after: PrivateCase): bool = before.deciders.every(d => after.deciders.includes(d))
pure def sometimesDuplicate(c: PrivateCase): bool = c.receipt == Duplicate
pure def sometimesRejectedAsSpam(c: PrivateCase): bool = c.receipt == Rejected and c.spamMarked
```

### A routine decision changes only an unappealed undecided report and its close is appealed to the owner once

PRD section 8 (operator decision of 17 November 2026; `caseChange` and
`routineClosed` in `backend/security/routine-decisions.ts`, development commit
`e836c892c`). The routine pass acts as the fixed actor `slop`, which no
GitHub account can hold, and is no decider. It reads a verified report with no
appeal in its history, no committed award and no pending related-party
review, while it is received, or while its own request for proof is due or
has a newer report version. A duplicate, a matching published line and an
ended clock close the report as duplicate, out of scope or rejected and
withhold a paid award; a request for proof starts one 14-day clock on the
current version; anything else is acknowledged as triaging. The pass never
confirms a finding or commits an award. The reporter's appeal of a routine
close that no person reviewed needs no moderator: the report returns to the
program owner as triaging, a withheld award reopens, and the history records
the return. The return sends a case notice to the program's technical
approvers or, for a project without paid terms, to the audience of its other
owner notices (its steward and the accounts that published its revisions or
applied for it, with current repository access); when GitHub cannot confirm
that access the appeal is refused for retry. A later appeal of the owner's decision follows the moderator path.
[Routine decisions](./routineDecisions.md) supplies these changes.

```quint
type RoutineOutcome = RoutineDuplicate | RoutineOutOfScope | RoutineNeedsProof | RoutineNoProof | RoutineAcknowledged
pure val routineService = -2
pure val routineProofWindowMs = 1209600000
pure def routineClockPending(c: PrivateCase): bool = c.receipt == NeedsInformation and c.routine.proofDueAt > 0
  and c.reportVersion <= c.routine.proofAsked
pure def routineReadable(c: PrivateCase, nowMs: int): bool = c.submission == Verified and c.appeal == NoAppeal and not(c.depositHeld)
  and c.appealHistory.length() == 0 and not(committed(c)) and c.relatedReview != ReviewPending
  and (c.receipt == Received or (c.receipt == NeedsInformation and c.routine.proofDueAt > 0
    and (nowMs >= c.routine.proofDueAt or c.reportVersion > c.routine.proofAsked)))
pure def routineOutcomeAllowed(c: PrivateCase, ruling: RoutineOutcome, duplicateOf: int, nowMs: int): bool =
  routineReadable(c, nowMs) and nowMs > 0 and (if (ruling == RoutineNoProof) routineClockPending(c)
    else if (ruling == RoutineAcknowledged) true
    else not(routineClockPending(c)) and (ruling != RoutineDuplicate or duplicateOf > 0)
      and (ruling != RoutineNeedsProof or c.routine.proofAsked == 0))
pure def routineDecided(ruling: RoutineOutcome, c: PrivateCase, duplicateOf: int, nowMs: int): PrivateCase =
  val closed = { ...c, award: if (c.terms.paidTerms) Ineligible else NotApplicable, revision: c.revision + 1,
    routine: { ...c.routine, closed: true, proofDueAt: 0 } }
  if (ruling == RoutineDuplicate) { ...closed, receipt: Duplicate, duplicateOf: duplicateOf }
  else if (ruling == RoutineOutOfScope) { ...closed, receipt: OutOfScope, inScope: false }
  else if (ruling == RoutineNoProof) { ...closed, receipt: Rejected }
  else if (ruling == RoutineNeedsProof) { ...c, receipt: NeedsInformation, revision: c.revision + 1,
    routine: { ...c.routine, proofAsked: c.reportVersion, proofDueAt: nowMs + routineProofWindowMs } }
  else { ...c, receipt: Triaging, revision: c.revision + 1, routine: { ...c.routine, proofDueAt: 0 } }
pure def routineAppealable(c: PrivateCase, by: int): bool = c.submission == Verified and by == c.reporter and c.routine.closed
pure def routineReturned(by: int, c: PrivateCase): PrivateCase =
  { ...c, appeal: Returned, appealFrom: c.receipt, receipt: Triaging, award: if (c.award == Ineligible) Pending else c.award,
    appealHistory: c.appealHistory.append({ from: c.receipt, resolution: Returned, by: routineService }),
    routine: { ...c.routine, closed: false, returned: true }, revision: c.revision + 1 }
pure def alwaysRoutineCloseIsUnappealedRefusal(c: PrivateCase): bool = c.routine.closed implies
  (c.receipt == Duplicate or c.receipt == OutOfScope or c.receipt == Rejected) and c.appeal == NoAppeal
  and c.appealHistory.length() == 0 and not(committed(c)) and c.submission == Verified
pure def alwaysRoutineClockOnItsRequest(c: PrivateCase): bool = c.routine.proofAsked >= 0 and c.routine.proofDueAt >= 0
  and (c.routine.proofDueAt > 0 implies c.receipt == NeedsInformation and c.routine.proofAsked > 0
    and c.routine.proofAsked <= c.reportVersion)
pure def alwaysRoutineReturnRecorded(c: PrivateCase): bool = c.routine.returned implies
  not(c.routine.closed) and c.appealHistory.length() > 0
```

### An award commits only under paid terms, eligibility and project clearance

The owner chooses the frozen after-approval amount, a historical
discretionary amount, or no award. A related-party award is a proposal that
commits nothing until an independent moderator approves it. Only the
[project bounty machine](./bounty.md) constructs `ProjectClearance`, from its
own record of every case, hold and funds snapshot of the project, bound to
this case revision. A banned reporter or decider, or a quarantined, banned or
retired program, starts no new commitment. A standard award commits to a
reviewed bounty-vault reservation or to a direct standard award. A
fee-on-top award commits only to a reservation of its sponsor's bounty vault,
which holds the award and the fee on top; it has no direct route. A full
award never uses either: it stays approved with no payment rail until a
full-award payment path is approved and released.
A migrated case's imported bounty-vault reservation is already a commitment,
made under paid terms when it was imported. While no appeal is open and the
case is not held for its deposit, a current technical approver may approve
it at exactly its reserved amount, without a new finding, eligibility check
or project clearance; the approval starts no new commitment, and a reserved
award is never decided again.
The [direct standard award journal](../settlement/directBounty.md) admits only
a `DirectAward` commitment of a standard split, through `D::caseApproval`.
Settlement owns verified funds, partial direct legs, successor requests and
exact payment proofs. A case and its fix form one financial work unit.

```quint
type Rail = NoRail | VaultRail | DirectRail
type ProjectClearance = { caseRevision: int, firstQualifying: bool, rootCauseFree: bool, rail: Rail }
pure def mayStartCommitment(c: PrivateCase, by: int, clearance: ProjectClearance): bool = clearance.caseRevision == c.revision
  and clearance.firstQualifying and clearance.rootCauseFree and not(c.authority.programRestricted)
  and not(c.authority.banned.includes(c.reporter)) and not(c.authority.banned.includes(by))
  and (c.terms.split == T::FullAward or clearance.rail == VaultRail
    or (c.terms.split == T::StandardSplit and clearance.rail == DirectRail))
pure def committedWith(amount: M::Amount, rail: Rail, c: PrivateCase): PrivateCase =
  { ...c, award: Approved, grossChosen: amount,
    commitment: if (c.terms.split == T::FullAward) FullAwardHeld else if (rail == VaultRail) VaultReservation else DirectAward,
    payment: if (c.terms.split == T::FullAward) RailUnavailable else PaymentNotApplicable }
pure def awardOpen(c: PrivateCase): bool = c.submission == Verified and c.receipt == Confirmed and c.appeal != AppealOpen
  and (c.award == Pending or c.award == CapacityExhausted) and c.relatedReview != ReviewPending
pure def canDecideAward(c: PrivateCase, by: int, checkedEpoch: int, amount: M::Amount, clearance: ProjectClearance): bool =
  awardOpen(c) and technicalNow(c, by, checkedEpoch) and T::amountAllowed(c.terms, amount)
    and T::eligibleFinding(c.terms, c.inScope, c.severity, c.loss) and mayStartCommitment(c, by, clearance) and not(heldFor(c, by))
pure def decideAward(c: PrivateCase, by: int, checkedEpoch: int, amount: M::Amount, clearance: ProjectClearance): PrivateCase =
  val decided = { ...c, deciders: c.deciders.append(by), revision: c.revision + 1 }
  if (reporterRelated(c) and c.relatedReview != ReviewApproved)
    { ...decided, related: RelatedParty, relatedReview: ReviewPending, award: Pending, grossChosen: amount }
  else committedWith(amount, clearance.rail, decided)
pure def canDeclineAward(c: PrivateCase, by: int, checkedEpoch: int): bool = awardOpen(c) and technicalNow(c, by, checkedEpoch)
  and not(heldFor(c, by))
pure def declineAward(c: PrivateCase, by: int, checkedEpoch: int): PrivateCase =
  { ...c, award: Ineligible, grossChosen: M::zero, deciders: c.deciders.append(by), revision: c.revision + 1 }
pure def canReviewRelated(c: PrivateCase, by: int, checkedEpoch: int, approve: bool, clearance: ProjectClearance): bool =
  c.relatedReview == ReviewPending and c.receipt == Confirmed and c.award == Pending and c.appeal != AppealOpen
    and moderatorNow(c, by, checkedEpoch) and not(c.deciders.includes(by)) and not(heldFor(c, by))
    and (approve implies mayStartCommitment(c, by, clearance) and T::amountAllowed(c.terms, c.grossChosen))
pure def reviewRelated(c: PrivateCase, by: int, checkedEpoch: int, approve: bool, clearance: ProjectClearance): PrivateCase =
  val reviewed = { ...c, relatedReview: if (approve) ReviewApproved else ReviewRefused, deciders: c.deciders.append(by), revision: c.revision + 1 }
  if (approve) committedWith(c.grossChosen, clearance.rail, reviewed) else { ...reviewed, award: Ineligible, grossChosen: M::zero }
pure def canApproveReservedAward(c: PrivateCase, by: int, checkedEpoch: int, amount: M::Amount): bool =
  c.award == Reserved and c.appeal != AppealOpen and technicalNow(c, by, checkedEpoch) and M::equalAmounts(amount, c.grossChosen)
  and not(heldFor(c, by))
pure def approveReservedAward(c: PrivateCase, by: int, checkedEpoch: int, amount: M::Amount): PrivateCase =
  { ...c, award: Approved, deciders: c.deciders.append(by), revision: c.revision + 1 }
pure def alwaysCommitmentMatchesAward(c: PrivateCase): bool = (c.commitment != NoCommitment) == committed(c)
  and (c.award == Reserved implies c.commitment == VaultReservation)
pure def alwaysApprovedWithinTerms(c: PrivateCase): bool = committed(c) implies T::amountAllowed(c.terms, c.grossChosen)
pure def alwaysFullAwardHeld(c: PrivateCase): bool = (c.terms.split == T::FullAward and committed(c)) implies
  c.commitment == FullAwardHeld and c.payment == RailUnavailable
pure def alwaysStandardAwardRail(c: PrivateCase): bool = (c.terms.split == T::StandardSplit and committed(c)) implies
  (c.commitment == VaultReservation or c.commitment == DirectAward) and c.payment == PaymentNotApplicable
pure def alwaysOnTopAwardReserved(c: PrivateCase): bool = (c.terms.split == T::FeeOnTop and committed(c)) implies
  c.commitment == VaultReservation and c.payment == PaymentNotApplicable
pure def alwaysRelatedApproval(c: PrivateCase): bool = (c.related == RelatedParty and c.award == Approved) implies
  c.relatedReview == ReviewApproved
pure def alwaysCommittedFindingStands(c: PrivateCase): bool = committed(c) implies
  (c.receipt == Confirmed or receiptOpen(c)) and (c.award == Reserved implies c.related != RelatedParty)
pure def alwaysProposalCommitsNothing(c: PrivateCase): bool = c.relatedReview == ReviewPending implies
  c.receipt == Confirmed and c.appeal != AppealOpen and c.award == Pending and c.commitment == NoCommitment and c.related == RelatedParty and T::amountAllowed(c.terms, c.grossChosen)
pure def stepCommittedAwardPermanent(before: PrivateCase, after: PrivateCase): bool = committed(before) implies
  committed(after) and after.grossChosen == before.grossChosen and after.commitment == before.commitment
  and (before.award == Approved implies after.award == Approved)
pure def sometimesStandardApproved(c: PrivateCase): bool = c.award == Approved and c.commitment == DirectAward
pure def sometimesVaultReserved(c: PrivateCase): bool = c.award == Approved and c.commitment == VaultReservation
pure def sometimesFullAwardHeld(c: PrivateCase): bool = c.commitment == FullAwardHeld
pure def sometimesOnTopReserved(c: PrivateCase): bool = c.terms.split == T::FeeOnTop and c.commitment == VaultReservation
pure def sometimesRelatedPending(c: PrivateCase): bool = c.relatedReview == ReviewPending
pure def sometimesRelatedApproved(c: PrivateCase): bool = c.relatedReview == ReviewApproved and c.award == Approved
pure def sometimesDeclined(c: PrivateCase): bool = c.award == Ineligible
pure def sometimesLegacyApproved(c: PrivateCase): bool = c.award == Approved and c.deciders.length() == 1 and c.receipt == Received
```

## Story: Appeal privately with Slopbot triage and an independent moderator

### Slopbot drafts advice for each appeal and always escalates a private case

A reporter appeals a duplicate, out-of-scope or rejected finding, or a
confirmed finding without an award. An appeal of a routine close returns to
the owner untriaged (above); any other appeal queues one Slopbot triage of
that appeal revision (`security_appeal_triages`, prompt
`slop-security-appeal-triage-1`, Surplus `claude-sonnet-5.5`). A draft is
advice only and records the escalation reason `private-security-case`, and
`confidence-below-floor` below 0.9. A draft also records the exclusion context
the triage received, Slop's default exclusions and the owner's lines of the
case's receipt-time terms, or none for a receipt without a scope
([terms](./terms.md)); a matching line is named only in the free-text
rationale, and nothing here decides anything. Failed, unavailable and lost attempts
(running for more than 15 minutes) may be retried by a moderator. A late
result of an older attempt or appeal cannot finish. The reporter's view omits
the draft.

```quint
type TriageOutcome = Drafted({ returnCase: bool, confidencePercent: int, exclusions: T::ExclusionContext })
  | TriageFailedResult | TriageUnavailableResult
pure def appealable(c: PrivateCase): bool = c.receipt == Duplicate or c.receipt == OutOfScope or c.receipt == Rejected
  or (c.receipt == Confirmed and (c.award == Ineligible or c.award == CapacityExhausted))
pure def canAppeal(c: PrivateCase, by: int): bool = c.submission == Verified and by == c.reporter and c.appeal != AppealOpen and appealable(c)
  and not(c.routine.closed)
pure def appeal(c: PrivateCase, by: int): PrivateCase =
  { ...c, appeal: AppealOpen, appealFrom: c.receipt, receipt: Disputed, revision: c.revision + 1,
    triage: { ...noTriage, state: TriageQueued, appealRevision: c.revision + 1, attempt: c.triage.attempt } }
pure def canStartTriage(c: PrivateCase, nowMs: int): bool = c.appeal == AppealOpen and c.triage.state == TriageQueued and nowMs > 0
pure def startTriage(c: PrivateCase, nowMs: int): PrivateCase =
  { ...c, triage: { ...c.triage, state: TriageRunning, attempt: c.triage.attempt + 1, startedAt: nowMs } }
pure def canFinishTriage(c: PrivateCase, appealRevision: int, attempt: int, result: TriageOutcome): bool =
  c.appeal == AppealOpen and c.triage.state == TriageRunning and appealRevision == c.triage.appealRevision
    and attempt == c.triage.attempt and (match result {
      | Drafted(d) => d.confidencePercent >= 0 and d.confidencePercent <= 100
        and d.exclusions == T::receiptExclusions(c.terms)
      | _ => true })
pure def finishTriage(c: PrivateCase, appealRevision: int, attempt: int, result: TriageOutcome): PrivateCase =
  match result {
    | Drafted(d) => { ...c, triage: { ...c.triage, state: TriageComplete, escalated: true, belowFloor: d.confidencePercent < 90, returnDraft: d.returnCase,
      exclusions: d.exclusions } }
    | TriageFailedResult => { ...c, triage: { ...c.triage, state: TriageFailed } }
    | TriageUnavailableResult => { ...c, triage: { ...c.triage, state: TriageUnavailable } }
  }
pure def canRetryTriage(c: PrivateCase, by: int, checkedEpoch: int, nowMs: int): bool = c.appeal == AppealOpen and moderatorNow(c, by, checkedEpoch)
  and not(heldFor(c, by))
  and (c.triage.state == TriageFailed or c.triage.state == TriageUnavailable
    or (c.triage.state == TriageRunning and nowMs >= c.triage.startedAt and nowMs - c.triage.startedAt > 900000))
pure def retryTriage(c: PrivateCase, by: int, checkedEpoch: int, nowMs: int): PrivateCase = { ...c, triage: { ...c.triage, state: TriageQueued } }
pure def alwaysTriageEscalates(c: PrivateCase): bool = c.triage.state == TriageComplete implies c.triage.escalated
pure def alwaysTriageUsesReceiptExclusions(c: PrivateCase): bool = c.triage.state == TriageComplete implies
  c.triage.exclusions == T::receiptExclusions(c.terms)
pure def alwaysTriageBoundToAppeal(c: PrivateCase): bool = c.triage.attempt >= 0 and (c.triage.state != NoTriage implies c.triage.appealRevision > 0)
  and (c.triage.state == TriageRunning implies c.triage.attempt > 0 and c.triage.startedAt > 0)
pure def stepTriageIsAdvice(before: PrivateCase, via: str, after: PrivateCase): bool =
  (via == "startTriage" or via == "finishTriage" or via == "retryTriage") implies
    after.receipt == before.receipt and after.award == before.award and after.appeal == before.appeal
    and after.grossChosen == before.grossChosen and after.revision == before.revision
pure def sometimesTriageEscalated(c: PrivateCase): bool = c.triage.state == TriageComplete and c.triage.belowFloor
pure def sometimesTriageRetried(c: PrivateCase): bool = c.triage.state == TriageRunning and c.triage.attempt > 1
```

### An independent moderator upholds or returns the appeal

A moderator decides with or without a draft. The moderator never decided this
case before, including an earlier appeal or related-party review. Upholding
restores the appealed finding. Returning reopens triage and a declined award;
a capacity wait still waits for funds. Every appeal outcome stays in history.

```quint
pure def canDecideAppeal(c: PrivateCase, by: int, checkedEpoch: int, uphold: bool): bool = c.appeal == AppealOpen
  and moderatorNow(c, by, checkedEpoch) and not(c.deciders.includes(by)) and not(heldFor(c, by))
pure def decideAppeal(c: PrivateCase, by: int, checkedEpoch: int, uphold: bool): PrivateCase =
  { ...c, appeal: if (uphold) Upheld else Returned, receipt: if (uphold) c.appealFrom else Triaging,
    award: if (not(uphold) and c.award == Ineligible) Pending else c.award,
    appealHistory: c.appealHistory.append({ from: c.appealFrom, resolution: if (uphold) Upheld else Returned, by: by }),
    deciders: c.deciders.append(by), revision: c.revision + 1 }
pure def alwaysAppealState(c: PrivateCase): bool = (c.appeal == AppealOpen) == (c.receipt == Disputed)
pure def alwaysAppealSource(c: PrivateCase): bool = c.appeal == AppealOpen implies (c.appealFrom == Duplicate
  or c.appealFrom == OutOfScope or c.appealFrom == Rejected or c.appealFrom == Confirmed) and not(committed(c))
pure def stepAppealHistoryAppendOnly(before: PrivateCase, after: PrivateCase): bool =
  after.appealHistory == before.appealHistory or after.appealHistory == before.appealHistory.append(after.appealHistory.nthOr(before.appealHistory.length(), noAppealRecord))
pure def sometimesReturnedAndRedecided(c: PrivateCase): bool = c.appeal == Returned and c.receipt != Triaging
pure def sometimesSecondAppeal(c: PrivateCase): bool = c.appeal == AppealOpen and c.appealHistory.length() > 0
```

### Simulation samples cover roles, revocation, bans and every decision shape

These input sets bound simulation only. Actors 2 and 3 are technical, 4 and 7
are moderators, 5 is financial and 6 a triager candidate; -1 is the GitHub
receipt service.

```quint
pure val staff: Authority = { epoch: 1, technical: List(2, 3), financial: List(5), moderators: List(4, 7), banned: List(),
  relatedParties: List(), programRestricted: false }
pure val snapshotValues = Set(staff, { ...staff, epoch: 2, technical: List(3) }, { ...staff, epoch: 2, relatedParties: List(1) },
  { ...staff, epoch: 3, banned: List(1) }, { ...staff, epoch: 3, programRestricted: true })
pure val byValues = Set(-1, 1, 2, 3, 4, 5, 6, 7)
pure val actorValues = Set(1, 6)
pure val checkedEpochValues = Set(1, 2, 3)
pure val waitingCaseValues = Set(Received, NeedsInformation).map(receipt =>
  { ...receive(initial, SlopReceived, T::standardTerms, NewReceipt, M::zero, 1), authority: staff, depositHeld: true, receipt: receipt })
  .union(Set(true, false).map(held => { ...receive(initial, SlopReceived, T::standardTerms, NewReceipt, M::zero, 1), authority: staff,
    depositHeld: held, triagers: List(6), triagerEpoch: 1 }))
pure val sourceValues = Set(SlopReceived, GithubVerified)
pure val termsValues = Set(T::standardTerms, T::fullTerms, T::historicalTerms, T::unpaidTerms(1, 2), T::unpaidTerms(0, 2), T::pausedTerms,
  T::onTopTerms)
pure val grossValues = Set(List(4), List(0))
pure val historyValues = Set(NewReceipt, ImportedReservation, ImportedCapacityWait)
pure val reportVersionValues = Set(1)
pure val versionValues = Set(1, 2)
pure val decisionValues = Set(
  { finding: Confirmed, severity: T::Critical, loss: T::VerifiedPotential, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: false, spam: false },
  { finding: Confirmed, severity: T::High, loss: T::NotVerified, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: true, spam: false },
  { finding: Rejected, severity: T::SeverityUnset, loss: T::LossUnset, inScope: false, rootCause: 0, duplicateOf: 0, declareRelated: false, spam: false },
  { finding: Rejected, severity: T::SeverityUnset, loss: T::LossUnset, inScope: false, rootCause: 0, duplicateOf: 0, declareRelated: false, spam: true },
  { finding: Duplicate, severity: T::SeverityUnset, loss: T::LossUnset, inScope: true, rootCause: 1, duplicateOf: 9, declareRelated: false, spam: false })
pure val clearanceValues = Set(2, 3, 4, 5).fold(Set(), (cs, revision) => cs.union(Set(
  { caseRevision: revision, firstQualifying: true, rootCauseFree: true, rail: DirectRail },
  { caseRevision: revision, firstQualifying: true, rootCauseFree: true, rail: VaultRail },
  { caseRevision: revision, firstQualifying: false, rootCauseFree: true, rail: DirectRail },
  { caseRevision: revision, firstQualifying: true, rootCauseFree: true, rail: NoRail })))
pure val nowMsValues = Set(1, 900002)
pure val appealRevisionValues = Set(2, 3, 4, 5, 6)
pure val attemptValues = Set(1, 2)
pure val resultValues = Set(T::standardTerms, T::unpaidTerms(1, 2), T::pausedTerms).fold(Set(TriageFailedResult, TriageUnavailableResult), (results, t) => results.union(Set(
  Drafted({ returnCase: true, confidencePercent: 95, exclusions: T::receiptExclusions(t) }),
  Drafted({ returnCase: false, confidencePercent: 40, exclusions: T::receiptExclusions(t) }))))
pure val weight_decide = 2
pure val weight_decideAward = 2
pure val weight_appeal = 2
pure val weight_finishTriage = 2
pure val weight_decideAppeal = 2
pure val eval_witness_sometimesRelatedApproved = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::standardTerms, NewReceipt, M::zero, 1, 1),
  ("decide", 2, 1, 1, { finding: Confirmed, severity: T::Critical, loss: T::VerifiedPotential, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: true, spam: false }),
  ("decideAward", 2, 1, List(100), { caseRevision: 2, firstQualifying: true, rootCauseFree: true, rail: DirectRail }),
  ("reviewRelated", 4, 1, true, { caseRevision: 3, firstQualifying: true, rootCauseFree: true, rail: DirectRail }))
pure val eval_witness_sometimesOnTopReserved = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::onTopTerms, NewReceipt, M::zero, 1, 1),
  ("decide", 2, 1, 1, { finding: Confirmed, severity: T::Critical, loss: T::VerifiedPotential, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: false, spam: false }),
  ("decideAward", 2, 1, List(101), { caseRevision: 2, firstQualifying: true, rootCauseFree: true, rail: VaultRail }))
pure val eval_witness_sometimesFullAwardHeld = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::fullTerms, NewReceipt, M::zero, 1, 1),
  ("decide", 2, 1, 1, { finding: Confirmed, severity: T::Critical, loss: T::VerifiedPotential, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: false, spam: false }),
  ("decideAward", 2, 1, List(101), { caseRevision: 2, firstQualifying: true, rootCauseFree: true, rail: NoRail }))
pure val eval_witness_sometimesLegacyApproved = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::historicalTerms, ImportedReservation, List(4), 1, 1),
  ("approveReservedAward", 2, 1, List(4)))
pure val eval_witness_sometimesStandardApproved = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::standardTerms, NewReceipt, M::zero, 1, 1),
  ("decide", 2, 1, 1, { finding: Confirmed, severity: T::Critical, loss: T::VerifiedPotential, inScope: true, rootCause: 1, duplicateOf: 0, declareRelated: false, spam: false }),
  ("decideAward", 2, 1, List(100), { caseRevision: 2, firstQualifying: true, rootCauseFree: true, rail: DirectRail }))
pure val eval_witness_sometimesInformationProvided = (
  ("observeAuthority", staff, 1),
  ("receive", SlopReceived, T::standardTerms, NewReceipt, M::zero, 1, 1),
  ("requestInformation", 2, 1),
  ("reviseReport", 1, 2))
```

## Story: Import reports filed straight on GitHub without a maintainer pressing import

> As a reporter who filed on the project's GitHub advisory page, I want my
> report to reach the owner's Inbox, analysis and reminders, so that filing
> on GitHub instead of slop.cash does not leave it unseen.

The keyed queue read also answers `totals`: how many verified reports were
ever received and how many projects they reached (`receivedTotals` in
`apps/security/src/operator/queue.vibe`, operator decision of 6 December
2026), so the operator's social agent can quote them. It never reports a
decided or open count there.

### The queue job imports GitHub reports of active security programs only, five programs a run

Each run of the keyed security queue job ([screening](./screening.md),
`importGithubReports` in `apps/security/src/cases/receiptCheck.vibe`,
operator decision of 25 November 2026) runs the maintainer's import for at
most five projects, chosen from the active projects that have a security
program, starting at a place that moves with the clock so every program is
reached in turn. It acts as the routine actor and imports every report the
program's GitHub advisories list, as GitHub-verified receipts under the
terms in force. A project without a program is never read, so no third
party's private report reaches the analysis model unasked. The import asks no
report deposit, closes nothing on GitHub and writes nothing to GitHub. One
program that cannot be read is logged and skipped; the job goes on.

```quint
type ImportProject = { active: bool, hasProgram: bool }
pure def imported(p: ImportProject): bool = p.active and p.hasProgram
pure def programsThisRun(eligible: int): int = if (eligible > 5) 5 else if (eligible < 0) 0 else eligible
pure def lawNoProgramNoImport(p: ImportProject): bool = not(p.hasProgram) implies not(imported(p))
pure def lawPausedProjectNotImported(p: ImportProject): bool = not(p.active) implies not(imported(p))
pure def lawAtMostFivePrograms(eligible: int): bool = programsThisRun(eligible) <= 5 and programsThisRun(eligible) >= 0
pure val pValues = Set({ active: true, hasProgram: true }, { active: true, hasProgram: false },
  { active: false, hasProgram: true })
pure val eligibleValues = Set(0, 2, 5, 9)
```
