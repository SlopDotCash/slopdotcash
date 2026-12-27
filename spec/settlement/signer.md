# Signer boundaries and binding transaction journal

PRD sections 3, 6 and 11 restrict application-service signers. The Slop agent policy
(`docs/slop-agent-policy-source.md`) names every kind of application-service
key. This document models the escrow identity attester, one fee-wallet hot key
per fee wallet, the root-posting keys (the referral poster and, under the owner
decision of 11 December 2026, the separate SLOP distribution poster) and the
human-check dispute-resolver key (owner decision, 11 December 2026). The
submission-fee resolver keys of the EVM `SubmissionDeposits` contracts and of
the Solana deposit program (operator decisions of 18 and 25 November 2026, PRD
section 6) are bounded by [submission-fee sends](../fees/submissionFeeSends.md),
not by the `Signer` type below; their fixed refund-or-kept outcomes are
bounded there. Apart from those outcomes, the dispute resolver's two fixed
outcomes and the fee wallet's distributor funding, Slop operates no payment key or payment relayer in
production. Source models include `binding_cancellation`,
`stored_binding_broadcast_authority`, `authority_rotation`,
`inactive_attester` and `fee_nonce_reuse`. Development anchors are
`workers/payment-executor/README.md` (signer stacks, `MAINNET_EXECUTION`),
`workers/payment-executor/mainnet-execution.mjs`, `signer-stacks.mjs` and
`backend/payments/README.md` ("A Base bind transaction can be retired only
after its revert is finalized…"). Signatures and transaction encodings remain
external effects that require exact-byte tests.
[Binding authority](./bindingAuthority.md) owns the on-chain binding state;
this unit is the attester's journal of one binding intent and its
transactions.

## Story: Authorize automatic contributor payouts once per chain

> As a contributor I want one wallet signature to cover my current and future
> ordinary project awards on that chain. A wallet change still requires my
> signature, and I retain control of each other chain.

### Only an effective account authorization can be used by a reviewed ordinary vault

The registry records the signed Slop automatic contributor payout message.
The wallet signs the audience, GitHub actor, chain, address, claim identifier,
digest, nonce and challenge expiry. The challenge must have been consumed
before expiry. A fresh vault submission deadline applies to the attester's
transaction. An expired enrollment challenge cannot be used to enroll again.
The signed enrollment message and signature become public when a binding
is sent. The attester checks the effective claim, signature and explicit
permission to publish that exact claim before forwarding the proof to an
RPC for gas estimation, before signing and before sending,
including every retry of a stored transaction. No choice means no permission.
After withdrawal the attester can neither sign nor send another binding
using that proof. Previously published bindings remain on-chain. A new claim or another network has its own choice. One
choice covers all reviewed ordinary projects for that signed claim. The actor's pending or uncertain attempts take precedence.
Each vault still requires its current identity authority, a verified unpaid
reservation, a matching predecessor and an unused proof. An unchanged,
active binding needs no transaction. A veto never triggers an automatic
retry of the same claim. The keeper remains the only automated payer.

Before signing or broadcasting an automatic Solana binding, reconcile
every prepared wallet request for the same actor, vault, network and
current claim across all reserved awards. Match each request to its own
award, exact attester-signed transaction and journal history. A request
that can still land or lacks conclusive evidence holds the entire group.
Only after all earlier requests are proven expired without a successful
transaction may the signer retire them together. A retry must match the
retained retirement evidence.

A wallet-signed legacy binding stays on hold unless both the configured
Solana provider and an independent full-history provider selected by the
operator through `SOLANA_RECOVERY_RPC_URL` prove expiry and non-inclusion.
Require HTTPS endpoints with distinct recognized operators in production
and the pinned genesis on both.
Verify both signatures on the original message, the current destination
and the exact journaled attempt. A blank wallet slot is valid only on
a request still waiting for that cosigner. Neither signature authorizes
a new message.

Each provider must cover history from genesis, report finalized height
strictly past the last valid height and reject the exact blockhash at
finalized commitment. Require both historical signature status and
finalized transaction to be absent. Even a reported failure holds this
signed request for separate review. Recheck the unpaid award and unchanged
binding on both providers. The status response and finalized snapshot of
the project, award and binding must be at least as recent as the blockhash
check. Unavailable or conflicting evidence leaves every
request in the group untouched. Retain the old signed bytes only in the
private journal. Never resend them as part of this reconciliation.

The `automatic-v1` protocol is part of a deployment review. It requires
verified runtime code. A prize, a private bounty or a deployment with no
such review continues to require its original proof. The on-chain
transaction contains the signed authorization, never the login credentials.
The original account authorization can cover multiple projects without
giving a project authority access to another project's funds.

```quint
type HandoffHistory = { expired: bool, complete: bool, absent: bool, unchanged: bool }
pure def provesHandoffExpiry(observation: HandoffHistory): bool =
  observation.expired and observation.complete and observation.absent and observation.unchanged
pure def permitsSignedHandoffRetirement(primaryRead: HandoffHistory, recoveryRead: HandoffHistory, separateProviders: bool): bool =
  separateProviders and provesHandoffExpiry(primaryRead) and provesHandoffExpiry(recoveryRead)
pure def lawSignedHandoffNeedsBothHistories(primaryRead: HandoffHistory, recoveryRead: HandoffHistory, separateProviders: bool): bool =
  permitsSignedHandoffRetirement(primaryRead, recoveryRead, separateProviders) implies
    (separateProviders and primaryRead == recoveryRead and primaryRead.expired and primaryRead.absent
      and primaryRead.complete and primaryRead.unchanged)
pure val absentHandoff: HandoffHistory = { expired: true, complete: true, absent: true, unchanged: true }
pure val primaryReadValues = Set(absentHandoff, { ...absentHandoff, expired: false }, { ...absentHandoff, complete: false },
  { ...absentHandoff, absent: false }, { ...absentHandoff, unchanged: false })
pure val recoveryReadValues = primaryReadValues
pure val separateProvidersValues = Set(false, true)
type AccountProof = { user: int, chain: str, address: str, digest: str, valid: bool, consumed: int, expires: int }
pure def permitsAccountProof(proof: AccountProof, active: AccountProof, ordinaryVault: bool, reviewedCode: bool, publicReuse: bool): bool =
  publicReuse and ordinaryVault and reviewedCode and proof == active and proof.valid and proof.user > 0
  and proof.address != "" and proof.digest != "" and proof.chain != ""
  and proof.consumed > 0 and proof.consumed < proof.expires
pure def lawOnlyCurrentPayoutProof(proof: AccountProof, active: AccountProof, ordinaryVault: bool, reviewedCode: bool, publicReuse: bool): bool =
  permitsAccountProof(proof, active, ordinaryVault, reviewedCode, publicReuse) implies
    (publicReuse and ordinaryVault and reviewedCode and proof.valid and proof == active and proof.consumed < proof.expires)
pure val enrolledWallet: AccountProof = { user: 1, chain: "base", address: "w1", digest: "a", valid: true, consumed: 1, expires: 2 }
pure val proofValues = Set(enrolledWallet, { ...enrolledWallet, valid: false }, { ...enrolledWallet, consumed: 2 })
pure val activeValues = Set(enrolledWallet, { ...enrolledWallet, user: 2 }, { ...enrolledWallet, chain: "solana" }, { ...enrolledWallet, digest: "b" })
pure val ordinaryVaultValues = Set(true, false)
pure def lawPrivateProofNeverPublished(proof: AccountProof, active: AccountProof, ordinaryVault: bool, reviewedCode: bool): bool =
  not(permitsAccountProof(proof, active, ordinaryVault, reviewedCode, false))
pure val publicReuseValues = Set(false, true)
pure val reviewedCodeValues = Set(true, false)
```

## Story: Journal one binding intent and keep both possible winners

### A binding needs the account's current intent and the wallet's own signature

The account records each binding intent with an increasing number; the
newest intent makes every earlier pending intent obsolete. The wallet
signature evidence names the wallet that signed, recovered by the
verification adapter. A [payout hold](./payoutHoldGate.md) on the account or
its wallet also makes the pending intent obsolete, and is recorded as a newer
number. It can authorize nothing.

```quint
type BindingPhase = Unbound | Authorized | BindingPending | CancellationPending | Bound | Cancelled | Retired
type WalletSignature = { wallet: str, signer: str, intent: int }
type FinalizedOutcome = { attempt: int, reverted: bool, block: int, canonicalBlock: int, bindingLanded: bool }
type Binding = { phase: BindingPhase, actor: int, wallet: str, authority: int, intent: int, latestIntent: int,
  signedAuthority: int, nonce: int, bindingAttempt: int, cancellationAttempt: int,
  canonical: int, finalizedHeight: int, retired: List[int], consentExpiry: int, finalizedTime: int }
pure val initial: Binding = { phase: Unbound, actor: 1, wallet: "wallet", authority: 1, intent: 0, latestIntent: 0,
  signedAuthority: 0, nonce: 0, bindingAttempt: 0, cancellationAttempt: 0,
  canonical: 0, finalizedHeight: 0, retired: List(), consentExpiry: 0, finalizedTime: 0 }
pure def canRecordIntent(b: Binding, intent: int, by: str): bool = (by == "account" or by == "hold") and intent > b.latestIntent
pure def recordIntent(b: Binding, intent: int, by: str): Binding = { ...b, latestIntent: intent }
pure def canAuthorize(b: Binding, actor: int, signature: WalletSignature, expiresAt: int, by: str): bool =
  (b.phase == Unbound or b.phase == Retired) and actor == b.actor and signature.wallet == b.wallet
    and signature.signer == signature.wallet and signature.intent == b.latestIntent and signature.intent > b.intent and by == "account"
pure def authorize(b: Binding, actor: int, signature: WalletSignature, expiresAt: int, by: str): Binding =
  { ...b, phase: Authorized, intent: signature.intent, bindingAttempt: 0, cancellationAttempt: 0, signedAuthority: 0,
    consentExpiry: expiresAt }
```

### Only the identity authority in force signs; a rotated-out authority cannot sign or cancel

```quint
pure def canObserveAuthority(b: Binding, authority: int): bool = authority > b.authority
pure def observeAuthority(b: Binding, authority: int): Binding = { ...b, authority: authority }
pure def canSignBinding(b: Binding, nonce: int, attempt: int, authority: int, by: str): bool =
  b.phase == Authorized and nonce >= 0 and attempt > 0 and authority == b.authority and by == "attester"
    and b.intent == b.latestIntent and not(b.retired.includes(attempt))
pure def signBinding(b: Binding, nonce: int, attempt: int, authority: int, by: str): Binding =
  { ...b, phase: BindingPending, nonce: nonce, bindingAttempt: attempt, signedAuthority: authority }
pure val byValues = Set("account", "hold", "attester", "operator", "wrong")
pure val destinationValues = Set("attester", "wrong")
pure val dataValues = Set("", "payload")
```

### Cancellation of an obsolete intent uses the same nonce and an empty zero-value self-transfer

The owner decision of 25 October 2026 lets the attester cancel its own
obsolete pending binding transaction. The cancelled attempt remains retained
because its original transaction may still win. The cancellation never reuses
a retired attempt's identity. Missing evidence is not cancellation proof.

```quint
pure def canCancelBinding(b: Binding, nonce: int, attempt: int, value: int, destination: str, data: str, by: str): bool =
  b.phase == BindingPending and obsoleteBinding(b) and by == "attester" and b.signedAuthority == b.authority
    and nonce == b.nonce and attempt > 0 and attempt != b.bindingAttempt and not(b.retired.includes(attempt))
    and value == 0 and destination == "attester" and data == ""
pure def cancelBinding(b: Binding, nonce: int, attempt: int, value: int, destination: str, data: str, by: str): Binding =
  { ...b, phase: CancellationPending, cancellationAttempt: attempt }
pure def canFinalizeBinding(b: Binding, attempt: int, height: int): bool =
  (b.phase == BindingPending or b.phase == CancellationPending) and height > 0 and attempt == b.bindingAttempt
pure def finalizeBinding(b: Binding, attempt: int, height: int): Binding =
  { ...b, phase: Bound, canonical: attempt, finalizedHeight: height }
pure def canFinalizeCancellation(b: Binding, attempt: int, height: int): bool =
  b.phase == CancellationPending and height > 0 and attempt == b.cancellationAttempt
pure def finalizeCancellation(b: Binding, attempt: int, height: int): Binding =
  { ...b, phase: Cancelled, canonical: attempt, finalizedHeight: height }
```

### A pending binding is obsolete only when a newer intent or a successor claim replaced it, or finalized chain time passed its consent expiry

The account's newer intent stands for a successor wallet claim, or for a
[payout hold](./payoutHoldGate.md) that was read as held (operator decision,
26 December 2026; an unread hold is not one). The consent
expiry is the `expiresAt` the wallet signed, passed to `authorize` beside the
signature; the contract refuses the binding
after it, so the pending transaction can no longer bind. Only a finalized
block's timestamp later than that expiry proves it; a latest or confirmed
block time, or missing evidence, does not. The finalized time is reported
only by the attester's finalized-block reader, the named source of that
evidence; no other sender can advance it. This widens when the attester may
cancel compared with the earlier newer-intent-only guard, and is listed for
the owner at acceptance as a loosened guard. Development
`workers/payment-executor/core.ts` (`cancelObsoleteStoredBinding`, reasons
`superseded` and `expired`); owner decision of 25 October 2026.

```quint
pure def canObserveFinalizedTime(b: Binding, time: int, by: str): bool = by == "attester" and time > b.finalizedTime
pure def observeFinalizedTime(b: Binding, time: int, by: str): Binding = { ...b, finalizedTime: time }
pure def obsoleteBinding(b: Binding): bool = b.latestIntent > b.intent or (b.consentExpiry > 0 and b.finalizedTime > b.consentExpiry)
pure def sometimesExpiredBindingCancelled(b: Binding): bool = b.phase == Cancelled and b.latestIntent == b.intent
pure val timeValues = Set(4, 6)
```

### An operator reconciles an externally recovered binding winner only through an audited request that cannot choose the outcome

An operator (the role named in the reviewed configuration snapshot) may ask
the attester to reconcile a pending binding whose winner was settled outside
this journal. The request names the original transaction and the claimed
winner, carries a reason of 8 to 500 characters and its scope, and is written
to the audit log before the attester is called. The outcome comes only from
finalized canonical evidence, never from the request: the original
transaction's own receipt is authoritative whenever it exists, binding on
success and retiring the attempt on revert. Otherwise only a finalized
type-2 self-transfer from the identity signer at the original nonce, with
zero value, empty data and access list and exactly 21,000 gas supplied and
used, can win, and it records the binding as cancelled. A missing or pending
receipt changes nothing. Development `workers/payment-executor/binding-recovery.ts`
(`reconcileBindingWinner`) and the Pages route
`POST /api/v1/operator/wallet-bindings/reconcile`.

```quint
type ReconcileRequest = { original: int, winner: int, reasonLength: int, audited: bool }
type WinnerEvidence = { transaction: int, originalReceiptFound: bool, succeeded: bool, sender: str, recipient: str, nonce: int,
  value: int, emptyData: bool, emptyAccessList: bool, gasLimit: int, gasUsed: int, block: int, canonicalBlock: int, finalized: bool }
pure def inertSelfTransfer(b: Binding, evidence: WinnerEvidence): bool =
  not(evidence.originalReceiptFound) and evidence.succeeded and evidence.transaction > 0
    and evidence.transaction != b.bindingAttempt and not(b.retired.includes(evidence.transaction))
    and evidence.sender == "attester" and evidence.recipient == "attester" and evidence.nonce == b.nonce
    and evidence.value == 0 and evidence.emptyData and evidence.emptyAccessList
    and evidence.gasLimit == 21000 and evidence.gasUsed == 21000
pure def canReconcileWinner(b: Binding, request: ReconcileRequest, evidence: WinnerEvidence, by: str): bool =
  (b.phase == BindingPending or b.phase == CancellationPending) and by == "operator"
    and request.audited and request.reasonLength >= 8 and request.reasonLength <= 500
    and request.original == b.bindingAttempt and request.winner > 0
    and evidence.finalized and evidence.block > 0 and evidence.block == evidence.canonicalBlock
    and (if (evidence.originalReceiptFound) evidence.transaction == b.bindingAttempt
      else request.winner == evidence.transaction and inertSelfTransfer(b, evidence))
pure def reconcileWinner(b: Binding, request: ReconcileRequest, evidence: WinnerEvidence, by: str): Binding =
  if (evidence.originalReceiptFound and evidence.succeeded)
    { ...b, phase: Bound, canonical: b.bindingAttempt, finalizedHeight: evidence.block }
  else if (evidence.originalReceiptFound)
    { ...b, phase: Retired, retired: b.retired.append(b.bindingAttempt), finalizedHeight: evidence.block }
  else { ...b, phase: Cancelled, cancellationAttempt: evidence.transaction, canonical: evidence.transaction, finalizedHeight: evidence.block }
pure def sometimesExternalWinnerReconciled(b: Binding): bool = b.phase == Cancelled and b.canonical != b.bindingAttempt
  and b.retired.length() == 0 and b.cancellationAttempt == 3
pure val requestValues = Set({ original: 1, winner: 3, reasonLength: 20, audited: true }, { original: 1, winner: 1, reasonLength: 20, audited: true },
  { original: 1, winner: 3, reasonLength: 20, audited: false }, { original: 1, winner: 3, reasonLength: 7, audited: true })
pure val winnerSample: WinnerEvidence = { transaction: 3, originalReceiptFound: false, succeeded: true, sender: "attester", recipient: "attester",
  nonce: 0, value: 0, emptyData: true, emptyAccessList: true, gasLimit: 21000, gasUsed: 21000, block: 7, canonicalBlock: 7, finalized: true }
pure val evidenceValues = Set(winnerSample, { ...winnerSample, gasUsed: 20999 }, { ...winnerSample, finalized: false },
  { ...winnerSample, transaction: 1, originalReceiptFound: true }, { ...winnerSample, transaction: 1, originalReceiptFound: true, succeeded: false },
  { ...winnerSample, nonce: 1 })
```

### A bind transaction retires only after its revert is finalized at the canonical block

A Base bind transaction signed by a rotated-out authority, or with a stale
expected version, reverts on chain, and a Solana binding transaction of the
attester fails when its expected version was raced or its submission window
closed before inclusion. The journal retires either only from a finalized
reverted or failed result whose block (for Solana, its finalized slot or the
finalized height past the attempt's last valid height) is the canonical
block, and keeps the retired attempt identity so it is never reused: the
failed Solana attempt stays in the journal under its expired key. Before a
Solana attempt retires, the finalized binding account is read again; when it
already holds this destination and claim the attempt is not retired and
finalized receipt reconciliation is required (`bindingLanded`). An EVM
receipt reports `bindingLanded` false. Pending or ambiguous results, and a
failure short of finality, remain held. The revert retires the attempt also when
its cancellation was already signed: both had the same nonce, so the cancellation
can no longer land (development `8660a6121`,
`workers/payment-executor/solana.ts` `prepareBinding`). A fresh intent may then authorize a new binding. This is the
retirement rule of the [executor journal](./executorJournal.md): a revert
retires an attempt only once it is finalized, here at the canonical block,
and the retired identity is retained.

```quint
import executorJournal as J from "./executorJournal"
pure def canRetireReverted(b: Binding, receipt: FinalizedOutcome): bool =
  (b.phase == BindingPending or b.phase == CancellationPending) and receipt.attempt == b.bindingAttempt
    and J::finalizedRevert(receipt.reverted, receipt.block > 0 and receipt.block == receipt.canonicalBlock)
    and not(receipt.bindingLanded)
pure def retireReverted(b: Binding, receipt: FinalizedOutcome): Binding =
  { ...b, phase: Retired, retired: b.retired.append(b.bindingAttempt), finalizedHeight: receipt.block }
```

### Both possible winners stay retained

Intent numbers start at zero and never decrease, and every phase after unbound carries a positive intent.

```quint
pure def alwaysCanonicalRetained(b: Binding): bool = (b.phase == Bound or b.phase == Cancelled) implies
  b.finalizedHeight > 0 and (b.canonical == b.bindingAttempt or b.canonical == b.cancellationAttempt)
pure def stepRetainSignedBinding(before: Binding, after: Binding): bool =
  (before.bindingAttempt > 0 and after.phase != Authorized) implies
    after.bindingAttempt == before.bindingAttempt and after.signedAuthority == before.signedAuthority
pure def stepRetiredRetained(before: Binding, after: Binding): bool = J::retainedIds(before.retired, after.retired)
pure def stepIntentsGrow(before: Binding, after: Binding): bool = after.latestIntent >= before.latestIntent
  and after.intent >= before.intent and after.authority >= before.authority
pure def alwaysUnsignedHasNoAttempt(b: Binding): bool =
  (b.phase == Unbound or b.phase == Authorized) implies
    b.bindingAttempt == 0 and b.signedAuthority == 0 and b.cancellationAttempt == 0
pure def alwaysIntentKnown(b: Binding): bool = b.intent >= 0 and b.intent <= b.latestIntent and (b.phase != Unbound implies b.intent > 0)
pure def sometimesOldBindingWins(b: Binding): bool = b.phase == Bound and b.cancellationAttempt > 0
pure def sometimesCancellationWins(b: Binding): bool = b.phase == Cancelled
pure def sometimesRetiredThenRebound(b: Binding): bool = b.phase == Bound and b.retired.length() > 0
```

## Story: Restrict every service operation

### Each service key permits only its named operations, and only the approved exceptions move funds

The identity attester binds, cancels its own obsolete binding transaction,
signs monthly roots and approves whole-reserve release. Each fee-wallet key
claims and converts fees and runs the buyback purchases inside its own
wallet, including the burn of half of all acquired SLOP to the dead address
that the [purchase pool](../fees/buybackPool.md) decides (operator decision,
14 December 2026, which withdraws the 6 December 2026 request that ended
burns); a recorded burn keeps only its same-nonce fee replacement, with
unchanged content. A burn sends SLOP to an address nobody controls, not to a
payee, so it is not a movement of funds toward a payment. The referral
poster posts roots. The dispute resolver (owner decision, 11 December 2026)
only settles a disputed [human-check deposit](../contracts/humanCheckDeposits.md)
to one of its two fixed outcomes, a whole refund to the requester or the fixed
split to the assigned checker and the contract's immutable fee wallet, and
only after a recorded decision ([human checks](../slopbot/humanChecks.md)).
That settlement pays up to 500 USDC per deposit out of escrow, so it is money
movement: the dispute resolver is a payment-capable service key, an
exception the next rule bounds. Apart from it, payments, withdrawals, deposits,
release submission and upgrades belong to the owner or to anyone the contract
permits, never to a Slop service key this model types; the submission-fee
resolvers' fixed refund-or-kept outcomes are bounded separately by
[submission-fee sends](../fees/submissionFeeSends.md). Owner decision, 11 December 2026: this
rule's law (`lawServiceKeysNeverMoveFunds`) now exempts exactly the dispute
resolver's `DisputeResolution` and the fee wallet's `DistributionFunding`
below; before the decision no service key moved funds.

Operator decision, 14 December 2026: the contributor distribution is
withdrawn and `SLOP_DISTRIBUTION_MODE` is `off`, so the funding transfer and
the distribution roots below are never signed; the pool's contributor share
is always zero. The permissions below record the withdrawn design. Owner
decision, 11 December 2026 ("Approve both, dry_run"): the Robinhood
Chain fee-wallet key may also transfer SLOP, and only SLOP, to the pinned
[contributor distributor](./slopDistribution.md) in exactly the amount the
next filed root needs ([distributor funding](../fees/distributionFunding.md)),
and a new distribution root-posting key, separate from the referral poster,
the fee-wallet key, the attester and the distributor owner, posts that
distributor's roots and nothing else. Both stay in dry run until the owner's
explicit activation change. Funding a contract whose only purpose is to pay
members is a movement of funds toward a payment, so `DistributionFunding`
is money movement: `lawServiceKeysNeverMoveFunds` names this approved
exception, beside the dispute resolver's, instead of reclassifying it, and
every other service-key fund movement stays refused. Together the two keys can direct funded SLOP to the
accounts a posted root names; the off-chain filing bounds and the
contract's growth cap limit what a stolen pair can take, and the owner's
void before the first claim and pause are detection, not prevention.

Operator decision, 26 December 2026: the fee-wallet key may also pay a project
its part of the stablecoin deposits Slop kept, in USDC on Base and USDG on
Robinhood Chain, to the wallet the project's admin set, in exactly the amount
its [payment record](../fees/projectPayments.md) names, at most US$500 a UTC day
in all. This is money movement, and `ProjectPayment` is the third approved
exception. Its switch is `record` until a reviewed change makes it `live`, and
until then no payment is signed.

```quint
type Operation = Bind | CancelOwnBinding | MonthlyRoot | ReserveReleaseApproval | FeeClaim | FeeConversion
  | FeeReplacement | BuybackBridge | BuybackPurchase | BuybackBurn | ReferralRoot | Pay | Withdraw | Deposit
  | ReleaseSubmission | Upgrade | ManualAward | DisputeResolution | DistributionFunding | DistributionRoot
  | ProjectPayment
type Signer = IdentityAttester | FeeWallet | ReferralPoster | DistributionPoster | DisputeResolver | ProjectOwner | Anyone
pure def permittedOperation(signer: Signer, operation: Operation): bool =
  if (signer == IdentityAttester) operation == Bind or operation == CancelOwnBinding or operation == MonthlyRoot or operation == ReserveReleaseApproval
  else if (signer == FeeWallet) operation == FeeClaim or operation == FeeConversion or operation == FeeReplacement
    or operation == BuybackBridge or operation == BuybackPurchase or operation == BuybackBurn or operation == DistributionFunding
    or operation == ProjectPayment
  else if (signer == ReferralPoster) operation == ReferralRoot
  else if (signer == DistributionPoster) operation == DistributionRoot
  else if (signer == DisputeResolver) operation == DisputeResolution
  else if (signer == ProjectOwner) operation == Withdraw or operation == ReleaseSubmission or operation == Upgrade
    or operation == ManualAward or operation == Deposit or operation == Pay or operation == MonthlyRoot
  else operation == Deposit or operation == Pay or operation == MonthlyRoot or operation == FeeClaim
pure def serviceSigner(signer: Signer): bool = signer == IdentityAttester or signer == FeeWallet or signer == ReferralPoster
  or signer == DistributionPoster or signer == DisputeResolver
pure def moneyMovement(operation: Operation): bool =
  operation == Pay or operation == Withdraw or operation == Upgrade or operation == ManualAward or operation == ReleaseSubmission
    or operation == DisputeResolution or operation == DistributionFunding or operation == ProjectPayment
pure def ownerApprovedPayment(signer: Signer, operation: Operation): bool =
  signer == DisputeResolver and operation == DisputeResolution
pure def approvedFundMovement(signer: Signer, operation: Operation): bool =
  ownerApprovedPayment(signer, operation) or (signer == FeeWallet and (operation == DistributionFunding or operation == ProjectPayment))
pure def lawServiceKeysNeverMoveFunds(signer: Signer, operation: Operation): bool =
  (serviceSigner(signer) and moneyMovement(operation) and not(approvedFundMovement(signer, operation)))
    implies not(permittedOperation(signer, operation))
pure def lawOnlyFeeWalletFundsDistributor(signer: Signer): bool =
  (serviceSigner(signer) and permittedOperation(signer, DistributionFunding)) implies signer == FeeWallet
pure def lawOnlyFeeWalletPaysProjects(signer: Signer): bool =
  permittedOperation(signer, ProjectPayment) implies signer == FeeWallet
pure def lawDistributionPosterOnlyPostsRoots(operation: Operation): bool =
  permittedOperation(DistributionPoster, operation) implies operation == DistributionRoot
pure def lawRootPostersStaySeparate(signer: Signer): bool =
  (permittedOperation(signer, ReferralRoot) implies signer == ReferralPoster)
    and (permittedOperation(signer, DistributionRoot) implies signer == DistributionPoster)
pure def lawOnlyAttesterSignsRoots(signer: Signer): bool =
  (serviceSigner(signer) and permittedOperation(signer, MonthlyRoot)) implies signer == IdentityAttester
pure val signerValues = Set(IdentityAttester, FeeWallet, ReferralPoster, DistributionPoster, DisputeResolver, ProjectOwner, Anyone)
pure val operationValues = Set(Bind, CancelOwnBinding, MonthlyRoot, ReserveReleaseApproval, FeeClaim, FeeConversion,
  FeeReplacement, BuybackBridge, BuybackPurchase, BuybackBurn, ReferralRoot, Pay, Withdraw, Deposit, ReleaseSubmission, Upgrade, ManualAward,
  DisputeResolution, DistributionFunding, DistributionRoot, ProjectPayment)
```

### The dispute resolver only settles a disputed human-check deposit, and the fee wallet's distributor funding and project payments are the only other service-key payments this model types

Owner decision, 11 December 2026 (PRD sections 5 and 6, HC-07 and HC-09):
the dispute resolver's only operation is `DisputeResolution`, the contract's
`resolve` of a deposit in the Disputed state to a whole refund to its
requester or the fixed split to its assigned checker and the immutable fee
wallet. It is money movement chosen by a recorded decision, which may be
Slopbot's alone for an obviously one-sided dispute; for exactly that outcome
the owner's decision supersedes the rule that no automation moves money. The
fee wallet's `DistributionFunding` (owner decision, 11 December 2026,
"Approve both, dry_run") and its `ProjectPayment` (operator decision,
26 December 2026) are the only other money movements a service key this
model types may sign; the submission-fee resolvers' fixed refund-or-kept
outcomes are bounded separately. No other service key may perform either, and the resolver holds no
other power.

```quint
pure def lawOnlyTheDisputeResolverResolvesChecks(signer: Signer): bool =
  permittedOperation(signer, DisputeResolution) implies signer == DisputeResolver
pure def lawDisputeResolverHasNoOtherPower(operation: Operation): bool =
  permittedOperation(DisputeResolver, operation) iff operation == DisputeResolution
pure def lawDisputeResolutionIsTheOnlyServicePayment(signer: Signer, operation: Operation): bool =
  (serviceSigner(signer) and moneyMovement(operation) and permittedOperation(signer, operation)) implies
    ((signer == DisputeResolver and operation == DisputeResolution)
      or (signer == FeeWallet and (operation == DistributionFunding or operation == ProjectPayment)))
```

### Every attester EVM transaction stays under its deployment gas ceiling, a 10 gwei fee cap and its frozen native-cost cap

Owner decision of 25 October 2026 ("the existing gas limits"). The reviewed
deployment's gas ceiling is a whole number of 1 to 10 digits; the registry
gives Base 500,000, Ethereum 500,000, Ethereum Sepolia 1,000,000 and
Robinhood Chain 2,000,000. The maximum fee per gas is at most 10 gwei and
the priority fee never exceeds it. The worst-case native cost, gas times
maximum fee plus value, must fit both the deployment's current native-cost
limit and the limit frozen with the attempt before its first signature,
when either is set; finalized history is judged only by the limit frozen
with it. Costs use exact amounts because they exceed the safe-integer range.
Development `workers/payment-executor/binding-shared.ts`
(`selectReviewedEvmDeployment`, `assertEvmNativeCost`) and
`src/lib/escrow-policy.mjs`.

```quint
import money as M from "./money"
type AttesterTransaction = { gas: int, maxFee: int, priorityFee: int, value: int }
pure val attesterFeeCap = 10000000000
pure def reviewedGasCeiling(network: ServiceNetwork): int =
  if (network == BaseMainnet or network == BaseSepolia or network == EthereumMainnet) 500000
  else if (network == EthereumSepolia) 1000000
  else if (network == RobinhoodMainnet or network == RobinhoodTestnet) 2000000 else 0
pure def gasCeilingValid(gasCeiling: int): bool = gasCeiling >= 1 and gasCeiling <= 9999999999
pure def nativeCost(t: AttesterTransaction): M::Amount =
  M::addAmounts(M::multiplyAmounts(M::smallAmount(t.gas), M::smallAmount(t.maxFee)), M::smallAmount(t.value))
pure def attesterTransactionAllowed(t: AttesterTransaction, gasCeiling: int, nativeCaps: List[M::Amount]): bool =
  gasCeilingValid(gasCeiling) and t.gas > 0 and t.gas <= gasCeiling and t.maxFee > 0 and t.maxFee <= attesterFeeCap
    and t.priorityFee >= 0 and t.priorityFee <= t.maxFee and t.value >= 0
    and nativeCaps.every(cap => M::validAmount(cap) and M::positiveAmount(cap) and M::compareAmounts(nativeCost(t), cap) <= 0)
```

### A cancellation is one 21,000-gas transaction whose fee rises by at least one eighth and stays under 10 gwei

The attester sends at most one cancellation for a pending binding: an
underpriced cancellation stays held and never creates another competitor.
Each fee field rises by one eighth, rounded up, over the original's; the
priority fee is at least 0.001 gwei, and the maximum fee is the larger of
that bump and twice the latest base fee plus the priority fee. The result
must stay at or below 10 gwei with the priority fee at or below the maximum
fee, the 21,000 gas must fit the deployment's gas ceiling, and the native
cost must fit the same frozen caps as any attester transaction. Development
`workers/payment-executor/core.ts` (`cancelObsoleteStoredBinding`).

```quint
type CancellationFees = { allowed: bool, cancelMaxFee: int, cancelPriorityFee: int }
pure val cancellationGas = 21000
pure val minimumCancelPriority = 1000000
pure def eighthBump(fee: int): int = (fee * 9 + 7) / 8
pure def cancellationFees(originalMax: int, originalPriority: int, baseFee: int, gasCeiling: int): CancellationFees =
  val priority = if (eighthBump(originalPriority) > minimumCancelPriority) eighthBump(originalPriority) else minimumCancelPriority
  val quote = baseFee * 2 + priority
  val maxFee = if (quote > eighthBump(originalMax)) quote else eighthBump(originalMax)
  if (originalMax <= 0 or originalPriority < 0 or baseFee < 0 or not(gasCeilingValid(gasCeiling))
    or cancellationGas > gasCeiling or maxFee > attesterFeeCap or priority > maxFee)
    { allowed: false, cancelMaxFee: 0, cancelPriorityFee: 0 }
  else { allowed: true, cancelMaxFee: maxFee, cancelPriorityFee: priority }
pure def lawCancellationRisesAndStaysCapped(originalMax: int, originalPriority: int, baseFee: int, gasCeiling: int): bool =
  val fees = cancellationFees(originalMax, originalPriority, baseFee, gasCeiling)
  fees.allowed implies fees.cancelMaxFee * 8 >= originalMax * 9 and fees.cancelPriorityFee * 8 >= originalPriority * 9
    and fees.cancelMaxFee <= attesterFeeCap and fees.cancelPriorityFee <= fees.cancelMaxFee
pure val originalMaxValues = Set(1, 1000000000, 9000000000)
pure val originalPriorityValues = Set(0, 1000000, 2000000000)
pure val baseFeeValues = Set(0, 1000000000, 6000000000)
pure val gasCeilingValues = Set(20000, 500000)
```

### One binding consent spends at most one nonce per vault and actor

For automatic EVM payouts the consent identity includes the chain, vault,
actor, wallet, claim and predecessor version. A fresh deadline must never
create a second budget. Legacy vault-specific consents retain their original
identity, including the signed expiry.

When the deployment limits a consent to one nonce, the first signature of a
binding reserves that consent's nonce budget for its vault and actor in the
same journal transaction that stores the signed bytes. A later attempt for
the same consent, vault and actor must match the reserved nonce, transaction
and native-cost ceiling exactly; any other second signature is refused. The
reservation reads at most 1,000 retained binding records and refuses when the
history reaches that bound, so the check never runs on an incomplete history.
A retained admission stays authoritative even if a later deployment turns
the limit off. One case frees a consent: its approval was withdrawn for a
[payout hold](./payoutHoldGate.md), and the empty transfer at its nonce is
final. That approval can never land, so the consent may reserve one new nonce
after the hold is released. The withdrawn reservation is kept (operator
decision, 26 December 2026). Development `workers/payment-executor/core.ts`
(`reserveBindingConsentBudget`) and `binding-shared.ts`
(`assertBindingConsentBudget`).

```quint
type ConsentBudget = { vault: str, actor: int, consent: str, nonce: int, transaction: str, withdrawn: bool }
pure val consentHistoryBound = 1000
pure def sameConsent(left: ConsentBudget, right: ConsentBudget): bool =
  left.vault == right.vault and left.actor == right.actor and left.consent == right.consent
pure def consentNonceReservable(history: List[ConsentBudget], budget: ConsentBudget): bool =
  history.length() < consentHistoryBound and budget.vault != "" and budget.actor > 0 and budget.consent != ""
    and budget.nonce >= 0 and budget.transaction != "" and not(budget.withdrawn)
    and not(history.some(old => sameConsent(old, budget) and not(old.withdrawn)))
pure def consentBudgetMatches(history: List[ConsentBudget], budget: ConsentBudget): bool = history.includes(budget)
pure def lawConsentReservedOnce(history: List[ConsentBudget], budget: ConsentBudget): bool =
  consentNonceReservable(history, budget) implies not(history.some(old => sameConsent(old, budget) and not(old.withdrawn)))
pure val consentSample: ConsentBudget = { vault: "vault", actor: 1, consent: "consent", nonce: 0, transaction: "0xsigned", withdrawn: false }
pure val historyValues = Set(List(), List(consentSample), List({ ...consentSample, actor: 2 }),
  List({ ...consentSample, nonce: 1, transaction: "0xother" }), List({ ...consentSample, nonce: 1, transaction: "0xother", withdrawn: true }))
pure val budgetValues = Set(consentSample, { ...consentSample, nonce: 1, transaction: "0xother" },
  { ...consentSample, actor: 2 }, { ...consentSample, vault: "" })
```

### Each attester run tries at most ten bindings, least recently checked first, then by first reserved obligation, actor and claim

Every pending stored binding is reconciled first, without limit. Then the
run takes the candidates of each pinned vault: an actor with a reserved
obligation, a current signed wallet claim and an unexpired stored consent,
keyed by the time of the actor's first reserved obligation, the actor and
the claim. It orders them by the time each was last checked, oldest first
and never-checked first, keeping that key order among equals, and tries at
most ten, stamping each as checked before trying it. One candidate's failure
never stops the others. Development `workers/payment-executor/core.ts`
(`bindingCandidates`, `runStoredBindings` with `perRun = 10`).

```quint
type BindingCandidate = { lastChecked: int, firstObligationAt: int, actor: int, claim: int }
type CandidateOrder = { position: int, ordered: bool }
pure val bindingsPerRun = 10
pure def candidateBefore(left: BindingCandidate, right: BindingCandidate): bool =
  left.lastChecked < right.lastChecked or (left.lastChecked == right.lastChecked and
    (left.firstObligationAt < right.firstObligationAt or (left.firstObligationAt == right.firstObligationAt and
      (left.actor < right.actor or (left.actor == right.actor and left.claim < right.claim)))))
pure def orderedCandidates(batch: List[BindingCandidate]): bool =
  batch.foldl({ position: 0, ordered: true }, (acc, c) => { position: acc.position + 1,
    ordered: acc.ordered and (acc.position == 0 or candidateBefore(batch.nthOr(acc.position - 1, c), c)) }).ordered
pure def validRunBatch(candidates: List[BindingCandidate], batch: List[BindingCandidate]): bool =
  val expected = if (candidates.length() < bindingsPerRun) candidates.length() else bindingsPerRun
  batch.length() == expected and orderedCandidates(batch) and batch.every(c => candidates.includes(c))
    and candidates.every(c => batch.includes(c) or batch.every(chosen => candidateBefore(chosen, c)))
```

### A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester

A test stack signs for registry test networks only. A production stack signs
for registry mainnets only, only while that network's mainnet execution flag
is on, and only as the identity attester: it refuses the relayer (pay) role.
The reviewed production configuration enables Base (owner decision, 24 October
2026), Solana and Robinhood Chain (operator decision, 14 November 2026).
Ethereum stays disabled. PRD section 11 records the 16 November finalized
payouts as the qualification evidence for Solana and Robinhood Chain. Change
`reviewedActivation` only through a reviewed pull request with explicit
activation for that network. The signing laws below apply to every
configuration, and a configuration naming a test network cannot activate it.

Staging Pages uses the reviewed Solana devnet test attester for ordinary
binding preparation and completion. A test stack never signs a private
binding: the binding entrypoint refuses private binding paths on it.
Production Pages uses the mainnet attester for ordinary and private binding
on every enabled mainnet, subject to the corresponding deployment pins.

```quint
type Stack = TestStack | ProductionStack
type ServiceNetwork = BaseMainnet | EthereumMainnet | RobinhoodMainnet | SolanaMainnet | BaseSepolia | RobinhoodTestnet | EthereumSepolia | SolanaDevnet | SolanaTestnet
pure def mainnet(network: ServiceNetwork): bool =
  network == BaseMainnet or network == EthereumMainnet or network == RobinhoodMainnet or network == SolanaMainnet
pure val reviewedActivation: List[ServiceNetwork] = List(BaseMainnet, SolanaMainnet, RobinhoodMainnet)
pure def mainnetExecution(activation: List[ServiceNetwork], network: ServiceNetwork): bool = mainnet(network) and activation.includes(network)
pure def stackMaySign(activation: List[ServiceNetwork], stack: Stack, network: ServiceNetwork, operation: Operation): bool =
  if (stack == TestStack) not(mainnet(network)) and (permittedOperation(IdentityAttester, operation) or operation == Pay)
  else mainnet(network) and mainnetExecution(activation, network) and permittedOperation(IdentityAttester, operation)
type BindingScope = OrdinaryBinding | PrivateBinding
pure def stackMayBind(activation: List[ServiceNetwork], stack: Stack, network: ServiceNetwork, scope: BindingScope): bool =
  stackMaySign(activation, stack, network, Bind) and (stack == ProductionStack or scope == OrdinaryBinding)
pure def lawTestStackRefusesPrivateBinding(activation: List[ServiceNetwork], network: ServiceNetwork): bool =
  not(stackMayBind(activation, TestStack, network, PrivateBinding))
pure def lawTestStackBindsOrdinaryOnTestNetworks(activation: List[ServiceNetwork], network: ServiceNetwork): bool =
  not(mainnet(network)) implies stackMayBind(activation, TestStack, network, OrdinaryBinding)
pure def lawProductionBindsBothScopesOnEnabledMainnets(activation: List[ServiceNetwork], network: ServiceNetwork, scope: BindingScope): bool =
  mainnetExecution(activation, network) implies stackMayBind(activation, ProductionStack, network, scope)
pure def lawProductionNeverPays(activation: List[ServiceNetwork], network: ServiceNetwork): bool =
  not(stackMaySign(activation, ProductionStack, network, Pay))
pure def lawTestKeyNeverSignsMainnet(activation: List[ServiceNetwork], network: ServiceNetwork, operation: Operation): bool =
  mainnet(network) implies not(stackMaySign(activation, TestStack, network, operation))
pure def lawDisabledMainnetSignsNothing(activation: List[ServiceNetwork], network: ServiceNetwork, operation: Operation): bool =
  (mainnet(network) and not(mainnetExecution(activation, network))) implies not(stackMaySign(activation, ProductionStack, network, operation))
pure def lawProductionNeverSignsTestNetworks(activation: List[ServiceNetwork], network: ServiceNetwork, operation: Operation): bool =
  not(mainnet(network)) implies not(stackMaySign(activation, ProductionStack, network, operation))
pure val stackValues = Set(TestStack, ProductionStack)
pure val scopeValues = Set(OrdinaryBinding, PrivateBinding)
pure val activationValues = Set(reviewedActivation, List(), List(BaseMainnet, SolanaMainnet), List(BaseSepolia))
pure val networkValues = Set(BaseMainnet, EthereumMainnet, RobinhoodMainnet, SolanaMainnet, BaseSepolia, RobinhoodTestnet, EthereumSepolia, SolanaDevnet, SolanaTestnet)
```

### Simulation samples exercise missing, matching and conflicting evidence

These input sets bound simulation only. The generated guards accept every
value allowed by their declared types and product rules.

```quint
pure val actorValues = Set(0, 1, 2)
pure val attemptValues = Set(0, 1, 2, 3)
pure val authorityValues = Set(0, 1, 2)
pure val heightValues = Set(0, 1, 2)
pure val nonceValues = Set(0, 1, 2)
pure val valueValues = Set(0, 1, 2)
pure val intentValues = Set(1, 2, 3)
pure val signatureValues = Set({ wallet: "wallet", signer: "wallet", intent: 1 }, { wallet: "wallet", signer: "wallet", intent: 2 },
  { wallet: "wallet", signer: "other", intent: 1 }, { wallet: "wrong", signer: "wrong", intent: 1 })
pure val expiresAtValues = Set(0, 5)
pure val receiptValues = Set({ attempt: 1, reverted: true, block: 5, canonicalBlock: 5, bindingLanded: false },
  { attempt: 1, reverted: true, block: 5, canonicalBlock: 6, bindingLanded: false },
  { attempt: 1, reverted: false, block: 5, canonicalBlock: 5, bindingLanded: false },
  { attempt: 2, reverted: true, block: 5, canonicalBlock: 5, bindingLanded: false },
  { attempt: 1, reverted: true, block: 5, canonicalBlock: 5, bindingLanded: true })
pure val eval_witness_sometimesExpiredBindingCancelled = (
  ("recordIntent", 1, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 1 }, 5, "account"),
  ("signBinding", 0, 1, 1, "attester"),
  ("observeFinalizedTime", 6, "attester"),
  ("cancelBinding", 0, 2, 0, "attester", "", "attester"),
  ("finalizeCancellation", 2, 1, "account"))
pure val eval_witness_sometimesExternalWinnerReconciled = (
  ("recordIntent", 1, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 1 }, 0, "account"),
  ("signBinding", 0, 1, 1, "attester"),
  ("reconcileWinner", { original: 1, winner: 3, reasonLength: 20, audited: true }, winnerSample, "operator"))
pure val eval_witness_sometimesOldBindingWins = (
  ("recordIntent", 1, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 1 }, 0, "account"),
  ("signBinding", 0, 1, 1, "attester"),
  ("recordIntent", 2, "account"),
  ("cancelBinding", 0, 2, 0, "attester", "", "attester"),
  ("finalizeBinding", 1, 1, "account"))
pure val eval_witness_sometimesCancellationWins = (
  ("recordIntent", 1, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 1 }, 0, "account"),
  ("signBinding", 0, 1, 1, "attester"),
  ("recordIntent", 2, "account"),
  ("cancelBinding", 0, 2, 0, "attester", "", "attester"),
  ("finalizeCancellation", 2, 1, "account"))
pure val eval_witness_sometimesRetiredThenRebound = (
  ("recordIntent", 1, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 1 }, 0, "account"),
  ("signBinding", 0, 1, 1, "attester"),
  ("retireReverted", { attempt: 1, reverted: true, block: 5, canonicalBlock: 5, bindingLanded: false }, "account"),
  ("recordIntent", 2, "account"),
  ("authorize", 1, { wallet: "wallet", signer: "wallet", intent: 2 }, 0, "account"),
  ("signBinding", 1, 2, 1, "attester"),
  ("finalizeBinding", 2, 6, "account"))
```
