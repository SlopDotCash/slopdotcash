# Payout identity check and tax-form hold gate

Issue #4063 and PRD sections 6, 8 and 10 govern payout reporting duties above a
threshold. Each programme kind keeps its own configurable payout threshold
(defaulting to disabled, zero, until legal counsel confirms amounts) and its own
recorded payer-entity decision (defaulting to unassigned). Verification status
and collected tax-form records live strictly in private storage and never appear
in any public read. No transition here signs an on-chain transaction, changes a
contract, calls an external KYC vendor or sends email.

## Story: Configure thresholds, payer entities and private verification status

> As an operator, I want to configure per-programme payout thresholds (starting
> disabled until counsel confirms), record which entity is the payer for each
> programme kind, and record private identity and tax-form verification status
> outside every public record.

### Thresholds start disabled, payer entities start unassigned, and only operators change them or record verifications

Every programme kind starts with a disabled threshold (`0`, stored as `NULL` in
D1) and an unassigned payer entity (`PayerUnassigned`). Only an authenticated
`operator` may set or disable a programme kind's threshold, record its payer
entity decision, record an actor's private identity check with a tax form
(`W9`, `W8BEN` or `W8BENE`) and secret off-chain form reference, or revoke a
previously recorded verification. Setting a threshold or payer entity appends an
immutable decision record and never alters past decisions or already-resolved
payouts.

```quint
type HoldSender = OperatorSender | SettlementSender | PublicSender
type ProgrammeKind = OrdinaryMonthly | PrizeProgramme | SecurityBounty | SponsorProgramme
type PayerEntity = PayerUnassigned | SlopEntity | PartnerEntity | ProjectSponsor
type TaxFormKind = NoTaxForm | W9 | W8BEN | W8BENE
type VerificationStatus = Unverified | Verified | Revoked
type HoldStatus = Cleared | Held | Released | Cancelled
type SecretTaxFormRef = str
type Thresholds = { ordinaryMonthly: int, prizeProgramme: int, securityBounty: int, sponsorProgramme: int }
type PayerEntities = { ordinaryMonthly: PayerEntity, prizeProgramme: PayerEntity, securityBounty: PayerEntity, sponsorProgramme: PayerEntity }
type VerificationRecord = { actor: int, status: VerificationStatus, formKind: TaxFormKind, formRef: SecretTaxFormRef,
  verifiedAt: int, revokedAt: int }
type PayoutGateRecord = { obligation: int, actor: int, programme: ProgrammeKind, amountMicro: int,
  status: HoldStatus, evaluatedAt: int, resolvedAt: int }
type ThresholdDecision = { programme: ProgrammeKind, thresholdMicro: int, decidedAt: int }
type PayerDecision = { programme: ProgrammeKind, payer: PayerEntity, decidedAt: int }
type IdentityHoldLedger = { now: int, thresholds: Thresholds, payers: PayerEntities,
  verifications: List[VerificationRecord], payouts: List[PayoutGateRecord],
  thresholdHistory: List[ThresholdDecision], payerHistory: List[PayerDecision] }

pure val noThresholds: Thresholds = { ordinaryMonthly: 0, prizeProgramme: 0, securityBounty: 0, sponsorProgramme: 0 }
pure val noPayers: PayerEntities = { ordinaryMonthly: PayerUnassigned, prizeProgramme: PayerUnassigned,
  securityBounty: PayerUnassigned, sponsorProgramme: PayerUnassigned }
pure val initial: IdentityHoldLedger = { now: 1, thresholds: noThresholds, payers: noPayers,
  verifications: List(), payouts: List(), thresholdHistory: List(), payerHistory: List() }

pure def thresholdFor(s: IdentityHoldLedger, programme: ProgrammeKind): int =
  if (programme == OrdinaryMonthly) s.thresholds.ordinaryMonthly
  else if (programme == PrizeProgramme) s.thresholds.prizeProgramme
  else if (programme == SecurityBounty) s.thresholds.securityBounty
  else s.thresholds.sponsorProgramme

pure def withThreshold(t: Thresholds, programme: ProgrammeKind, thresholdMicro: int): Thresholds =
  if (programme == OrdinaryMonthly) { ...t, ordinaryMonthly: thresholdMicro }
  else if (programme == PrizeProgramme) { ...t, prizeProgramme: thresholdMicro }
  else if (programme == SecurityBounty) { ...t, securityBounty: thresholdMicro }
  else { ...t, sponsorProgramme: thresholdMicro }

pure def payerFor(s: IdentityHoldLedger, programme: ProgrammeKind): PayerEntity =
  if (programme == OrdinaryMonthly) s.payers.ordinaryMonthly
  else if (programme == PrizeProgramme) s.payers.prizeProgramme
  else if (programme == SecurityBounty) s.payers.securityBounty
  else s.payers.sponsorProgramme

pure def withPayer(p: PayerEntities, programme: ProgrammeKind, payer: PayerEntity): PayerEntities =
  if (programme == OrdinaryMonthly) { ...p, ordinaryMonthly: payer }
  else if (programme == PrizeProgramme) { ...p, prizeProgramme: payer }
  else if (programme == SecurityBounty) { ...p, securityBounty: payer }
  else { ...p, sponsorProgramme: payer }

pure def actorVerified(s: IdentityHoldLedger, actor: int): bool =
  s.verifications.some(v => v.actor == actor and v.status == Verified and v.formKind != NoTaxForm)

pure def requiresHold(s: IdentityHoldLedger, actor: int, programme: ProgrammeKind, amountMicro: int): bool =
  val limit = thresholdFor(s, programme)
  limit > 0 and amountMicro >= limit and (payerFor(s, programme) == PayerUnassigned or not(actorVerified(s, actor)))

pure def canObserveClock(s: IdentityHoldLedger, now: int): bool = now > s.now
pure def observeClock(s: IdentityHoldLedger, now: int): IdentityHoldLedger = { ...s, now: now }

pure def canSetThreshold(s: IdentityHoldLedger, programme: ProgrammeKind, thresholdMicro: int, by: HoldSender): bool =
  by == OperatorSender and thresholdMicro >= 0
pure def setThreshold(s: IdentityHoldLedger, programme: ProgrammeKind, thresholdMicro: int, by: HoldSender): IdentityHoldLedger =
  { ...s, thresholds: withThreshold(s.thresholds, programme, thresholdMicro),
    thresholdHistory: s.thresholdHistory.append({ programme: programme, thresholdMicro: thresholdMicro, decidedAt: s.now }) }

pure def canSetPayerEntity(s: IdentityHoldLedger, programme: ProgrammeKind, payer: PayerEntity, by: HoldSender): bool =
  by == OperatorSender and payer != PayerUnassigned
pure def setPayerEntity(s: IdentityHoldLedger, programme: ProgrammeKind, payer: PayerEntity, by: HoldSender): IdentityHoldLedger =
  { ...s, payers: withPayer(s.payers, programme, payer),
    payerHistory: s.payerHistory.append({ programme: programme, payer: payer, decidedAt: s.now }) }

pure def canRecordVerification(s: IdentityHoldLedger, actor: int, formKind: TaxFormKind, formRef: SecretTaxFormRef, by: HoldSender): bool =
  by == OperatorSender and actor > 0 and formKind != NoTaxForm
pure def recordVerification(s: IdentityHoldLedger, actor: int, formKind: TaxFormKind, formRef: SecretTaxFormRef, by: HoldSender): IdentityHoldLedger =
  val entry = { actor: actor, status: Verified, formKind: formKind, formRef: formRef, verifiedAt: s.now, revokedAt: 0 }
  if (s.verifications.some(v => v.actor == actor))
    { ...s, verifications: s.verifications.listMap(v => if (v.actor == actor) entry else v) }
  else { ...s, verifications: s.verifications.append(entry) }

pure def canRevokeVerification(s: IdentityHoldLedger, actor: int, by: HoldSender): bool =
  by == OperatorSender and s.verifications.some(v => v.actor == actor and v.status == Verified)
pure def revokeVerification(s: IdentityHoldLedger, actor: int, by: HoldSender): IdentityHoldLedger =
  { ...s, verifications: s.verifications.listMap(v =>
    if (v.actor == actor) { ...v, status: Revoked, revokedAt: s.now } else v) }
```

## Story: Gate payouts above an active threshold until verified

> As a settlement service, I want any payout at or above an active programme
> threshold to wait in a hold state until the programme has a recorded payer
> entity and the payee has a verified identity check and tax form, and to clear
> immediately when the threshold is disabled or the payout is below it.

### A payout above an active threshold waits in Held until cleared, and terminal decisions never change

Settlement or an operator evaluates each obligation once. When the programme
kind's threshold is disabled (`0`) or the payout is strictly below it, the
payout clears immediately (`Cleared`). When the payout is at or above an active
threshold, it clears only if the programme kind has an assigned payer entity and
the actor holds an active `Verified` check with a tax form; otherwise it enters
`Held`. A held payout transitions to `Released` only once `requiresHold` no
longer holds (the payer entity is assigned and the actor is verified, or the
threshold was lowered/disabled). An operator may cancel a `Held` payout without
releasing funds. Once `Cleared`, `Released` or `Cancelled`, the payout gate
record is permanent.

```quint
pure def isResolved(st: HoldStatus): bool = st == Cleared or st == Released or st == Cancelled

pure def canEvaluatePayout(s: IdentityHoldLedger, obligation: int, actor: int, programme: ProgrammeKind,
  amountMicro: int, by: HoldSender): bool =
  (by == SettlementSender or by == OperatorSender) and obligation > 0 and actor > 0 and amountMicro > 0
    and not(s.payouts.some(p => p.obligation == obligation))

pure def evaluatePayout(s: IdentityHoldLedger, obligation: int, actor: int, programme: ProgrammeKind,
  amountMicro: int, by: HoldSender): IdentityHoldLedger =
  val held = requiresHold(s, actor, programme, amountMicro)
  val record = { obligation: obligation, actor: actor, programme: programme, amountMicro: amountMicro,
    status: if (held) Held else Cleared, evaluatedAt: s.now, resolvedAt: if (held) 0 else s.now }
  { ...s, payouts: s.payouts.append(record) }

pure def canReleaseHold(s: IdentityHoldLedger, obligation: int, by: HoldSender): bool =
  (by == SettlementSender or by == OperatorSender)
    and s.payouts.some(p => p.obligation == obligation and p.status == Held
      and not(requiresHold(s, p.actor, p.programme, p.amountMicro)))

pure def releaseHold(s: IdentityHoldLedger, obligation: int, by: HoldSender): IdentityHoldLedger =
  { ...s, payouts: s.payouts.listMap(p =>
    if (p.obligation == obligation) { ...p, status: Released, resolvedAt: s.now } else p) }

pure def canCancelHold(s: IdentityHoldLedger, obligation: int, by: HoldSender): bool =
  by == OperatorSender and s.payouts.some(p => p.obligation == obligation and p.status == Held)

pure def cancelHold(s: IdentityHoldLedger, obligation: int, by: HoldSender): IdentityHoldLedger =
  { ...s, payouts: s.payouts.listMap(p =>
    if (p.obligation == obligation) { ...p, status: Cancelled, resolvedAt: s.now } else p) }
```

### Private identity checks and tax forms never appear in public reads

Only an authenticated operator may read verification records or hold status;
public visitors are unauthenticated and non-operator accounts are forbidden.
Public payout projections carry only the obligation identifier, actor, programme
kind and amount, never the verification status, tax-form kind, secret form
reference or hold status.

```quint
type HoldViewer = PublicVisitor | MemberViewer | OperatorViewer
type PrivateAccess = AccessGranted | AccessUnauthenticated | AccessForbidden
type PublicPayoutSummary = { obligation: int, actor: int, programme: ProgrammeKind, amountMicro: int }

pure def privateReadAccess(viewer: HoldViewer): PrivateAccess =
  if (viewer == OperatorViewer) AccessGranted
  else if (viewer == PublicVisitor) AccessUnauthenticated
  else AccessForbidden

pure def publicPayoutSummaries(s: IdentityHoldLedger): List[PublicPayoutSummary] =
  s.payouts.listMap(p => { obligation: p.obligation, actor: p.actor, programme: p.programme, amountMicro: p.amountMicro })

pure def lawOnlyOperatorReadsPrivateVerification(viewer: HoldViewer): bool =
  (privateReadAccess(viewer) == AccessGranted) iff (viewer == OperatorViewer)

pure def lawDisabledThresholdNeverHolds(s: IdentityHoldLedger, actor: int, programme: ProgrammeKind, amountMicro: int): bool =
  thresholdFor(s, programme) == 0 implies not(requiresHold(s, actor, programme, amountMicro))

pure def lawBelowThresholdNeverHolds(s: IdentityHoldLedger, actor: int, programme: ProgrammeKind, amountMicro: int): bool =
  amountMicro < thresholdFor(s, programme) implies not(requiresHold(s, actor, programme, amountMicro))
```

### Invariants and reachability

The ledger preserves non-negative thresholds, positive monotonic timestamps,
unique actor verification entries, unique obligation gate records, and permanent
decision and payout history. No transition ever clears or releases a payout that
currently requires a hold.

```quint
pure def alwaysLedgerWellFormed(s: IdentityHoldLedger): bool =
  s.now > 0
    and s.thresholds.ordinaryMonthly >= 0 and s.thresholds.prizeProgramme >= 0
    and s.thresholds.securityBounty >= 0 and s.thresholds.sponsorProgramme >= 0
    and s.thresholdHistory.every(d => d.thresholdMicro >= 0 and d.decidedAt > 0 and d.decidedAt <= s.now)
    and s.payerHistory.every(d => d.payer != PayerUnassigned and d.decidedAt > 0 and d.decidedAt <= s.now)
    and s.verifications.every(v => v.actor > 0 and v.formKind != NoTaxForm and v.status != Unverified
      and v.verifiedAt > 0 and v.verifiedAt <= s.now
      and (v.status == Verified implies v.revokedAt == 0)
      and (v.status == Revoked implies v.revokedAt >= v.verifiedAt and v.revokedAt <= s.now)
      and s.verifications.select(o => o.actor == v.actor).length() == 1)
    and s.payouts.every(p => p.obligation > 0 and p.actor > 0 and p.amountMicro > 0
      and p.evaluatedAt > 0 and p.evaluatedAt <= s.now
      and (p.status == Held implies p.resolvedAt == 0)
      and (isResolved(p.status) implies p.resolvedAt >= p.evaluatedAt and p.resolvedAt <= s.now)
      and s.payouts.select(o => o.obligation == p.obligation).length() == 1)

pure def stepNoUnverifiedRelease(before: IdentityHoldLedger, after: IdentityHoldLedger): bool =
  after.payouts.every(p =>
    ((p.status == Cleared or p.status == Released)
      and not(before.payouts.some(b => b.obligation == p.obligation and (b.status == Cleared or b.status == Released))))
    implies not(requiresHold(before, p.actor, p.programme, p.amountMicro)))

pure def stepHistoryPermanent(before: IdentityHoldLedger, after: IdentityHoldLedger): bool =
  after.now >= before.now
    and before.thresholdHistory.every(d => after.thresholdHistory.includes(d))
    and before.payerHistory.every(d => after.payerHistory.includes(d))
    and before.payouts.every(p => after.payouts.some(n =>
      n.obligation == p.obligation and n.actor == p.actor and n.programme == p.programme
        and n.amountMicro == p.amountMicro and n.evaluatedAt == p.evaluatedAt
        and (isResolved(p.status) implies n == p)))

pure def sometimesClearedWhenDisabled(s: IdentityHoldLedger): bool =
  s.payouts.some(p => p.status == Cleared and thresholdFor(s, p.programme) == 0)

pure def sometimesHeldAboveThreshold(s: IdentityHoldLedger): bool =
  s.payouts.some(p => p.status == Held)

pure def sometimesReleasedAfterVerification(s: IdentityHoldLedger): bool =
  s.payouts.some(p => p.status == Released) and s.verifications.some(v => v.status == Verified)

pure def sometimesCancelledWhileHeld(s: IdentityHoldLedger): bool =
  s.payouts.some(p => p.status == Cancelled)

pure def sometimesRevokedAfterVerification(s: IdentityHoldLedger): bool =
  s.verifications.some(v => v.status == Revoked)
```

### Simulation samples

```quint
pure val byValues = Set(OperatorSender, SettlementSender, PublicSender)
pure val nowValues = Set(2, 3, 4)
pure val programmeValues = Set(OrdinaryMonthly, PrizeProgramme)
pure val thresholdMicroValues = Set(-1, 0, 500, 1000)
pure val payerValues = Set(PayerUnassigned, SlopEntity, PartnerEntity)
pure val actorValues = Set(0, 1, 2)
pure val formKindValues = Set(NoTaxForm, W9, W8BEN)
pure val formRefValues = Set("ref-a", "ref-b")
pure val obligationValues = Set(0, 10, 11)
pure val amountMicroValues = Set(0, 400, 1000)
pure val viewerValues = Set(PublicVisitor, MemberViewer, OperatorViewer)
pure val sValues = Set(initial, { ...initial, thresholds: { ...noThresholds, prizeProgramme: 600 } })
pure val eval_refuse_canSetThreshold = { programme: PrizeProgramme, thresholdMicro: -1, by: PublicSender }
pure val eval_refuse_canSetPayerEntity = { programme: PrizeProgramme, payer: PayerUnassigned, by: PublicSender }
pure val eval_refuse_canRecordVerification = { actor: 1, formKind: NoTaxForm, formRef: "ref-a", by: PublicSender }
pure val eval_refuse_canEvaluatePayout = { obligation: 10, actor: 1, programme: PrizeProgramme, amountMicro: 1000, by: PublicSender }
pure val eval_witness_sometimesReleasedAfterVerification = (
  ("setThreshold", PrizeProgramme, 500, OperatorSender),
  ("evaluatePayout", 10, 1, PrizeProgramme, 1000, SettlementSender),
  ("setPayerEntity", PrizeProgramme, PartnerEntity, OperatorSender),
  ("recordVerification", 1, W9, "ref-a", OperatorSender),
  ("releaseHold", 10, SettlementSender)
)
```
