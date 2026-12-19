# Slopbot GitHub Marketplace and gate-only mode

Issue #4053 adds a GitHub Marketplace listing (free plan first, then paid
organization plans once the listing reaches 100 active installs — GitHub's own
threshold for paid Marketplace plans), a `marketplace_purchase` webhook
handler, and a gate-only mode so repositories that are not registered pool
projects can enforce the refundable submission deposit and receive the review
screen without a pool or Points payout.

This unit owns one GitHub account's Marketplace subscription row (keyed by
permanent GitHub account ID, never mutable login), the `marketplace_purchase`
delivery IDs committed against it, and the derivation of gate-only authority
from the subscription, the [installation](./installation.md), the
[repository scope](./repositoryScope.md), and the bounded
[submission fee setting](../backend/submissionFeeSettings.md). Signature
verification, byte bounds and strict JSON object decoding happen at the
[webhook](./webhookDelivery.md) ingress boundary before this unit runs.

Gate-only repositories do not undergo the pool admission scan because they have
no pool, no public listing, no Points payout and no automatic closure. Instead,
gate-only mode requires an active Marketplace subscription, an active
installation whose token reads the repository, a plan covering the repository's
visibility, a valid enabled submission fee setting, no account restriction, and
no pool registration. If the repository is registered as a pool project, normal
pool admission and registry scope take precedence.

## Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order

> As a maintainer installing Slopbot from GitHub Marketplace, I want my
> account's free or paid plan changes and cancellations to apply in GitHub's
> order without stale deliveries reviving a cancelled plan.

### Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only

The Marketplace listing offers a free plan for public repositories immediately
and unlocks paid organization plans (covering private organization repositories
as well as public ones) only once active Marketplace installs reach at least
100 (`paidPlanInstallThreshold`). Paid plans are restricted to organization
accounts; user accounts stay on the free plan.

```quint
import repositoryScope as RS from "./repositoryScope"
import installation as I from "./installation"
import submissionFeeSettings as S from "../backend/submissionFeeSettings"
type AccountKind = UserAccount | OrgAccount
type PurchaseAction = Purchased | Changed | PendingChange | PendingChangeCancelled | Cancelled | OtherPurchaseAction
type PurchaseEvent = { delivery: int, kind: PurchaseAction, plan: RS::MarketplacePlan,
  pendingPlan: RS::MarketplacePlan, accountType: AccountKind, effectiveAt: int, hasAccount: bool, validTime: bool }
type Subscription = { known: bool, activePlan: RS::MarketplacePlan, pendingPlan: RS::MarketplacePlan,
  accountType: AccountKind, cancelled: bool, effectiveAt: int, pendingEffectiveAt: int, processed: List[int], failures: int }
pure val paidPlanInstallThreshold = 100
pure val initial: Subscription = { known: false, activePlan: RS::NoPlan, pendingPlan: RS::NoPlan,
  accountType: UserAccount, cancelled: false, effectiveAt: 0, pendingEffectiveAt: 0, processed: List(), failures: 0 }
pure def paidPlansOfferable(activeInstalls: int): bool = activeInstalls >= paidPlanInstallThreshold
pure def planPermitted(plan: RS::MarketplacePlan, accountType: AccountKind, activeInstalls: int): bool =
  if (plan == RS::NoPlan or plan == RS::FreePlan) true
  else accountType == OrgAccount and paidPlansOfferable(activeInstalls)
pure def lawPaidPlanNeedsHundredInstalls(accountType: AccountKind, activeInstalls: int): bool =
  activeInstalls < paidPlanInstallThreshold implies not(planPermitted(RS::PaidOrgPlan, accountType, activeInstalls))
pure def lawPaidPlanNeedsOrganization(activeInstalls: int): bool =
  not(planPermitted(RS::PaidOrgPlan, UserAccount, activeInstalls))
pure def lawFreePlanAlwaysPermitted(accountType: AccountKind, activeInstalls: int): bool =
  planPermitted(RS::FreePlan, accountType, activeInstalls)
```

### An older or tied purchase webhook cannot revive a cancelled plan

`purchased` and `changed` activate the named plan (clearing cancellation and
any pending change) only when the event's GitHub effective time is strictly
later than the stored effective time, the plan is not `NoPlan`, and a paid
organization plan names an organization account. The one tied exception is a
`changed` delivery naming the recorded pending plan at its scheduled effective
time on a subscription that is not cancelled: that is the scheduled change
taking effect, not a stale delivery. `cancelled` clears the active
and pending plans and marks the subscription cancelled when its effective time
is newer, or at an equal time if not already cancelled, so cancellation wins a
tie. `pending_change` records a scheduled future plan change while keeping the
current active plan untouched (only on an active subscription at an equal or
later effective time, and only with a plan permitted for the account type).
A delayed `pending_change` naming the plan already active at that same
effective time records nothing: the scheduled change has already taken
effect, whichever delivery arrived first. `pending_change_cancelled` clears
a pending change while keeping the current active plan untouched, only when
the plan it names is the recorded pending plan: a delayed cancellation of an
older pending change does not clear a newer pending change recorded since.
A pending change's effective time is the future date it takes effect, so it is recorded
alongside the pending plan as its scheduled time and recording or cancelling
it does not move the stored effective time: that time stays the active plan's,
and an immediate purchase, change or pending-change cancellation before the
scheduled date still applies. A tied `changed` naming the pending plan applies
only at that scheduled time, never at the active plan's time, and clearing the
pending plan clears its scheduled time with it. A delivery missing an account completes without
modifying the subscription. A delivery whose effective time is missing or
invalid fails without marking the delivery processed, so GitHub's redelivery
may retry it.

```quint
pure def newer(s: Subscription, e: PurchaseEvent): bool = not(s.known) or e.effectiveAt > s.effectiveAt
pure def tie(s: Subscription, e: PurchaseEvent): bool = s.known and e.effectiveAt == s.effectiveAt
pure def planFitsAccount(plan: RS::MarketplacePlan, accountType: AccountKind): bool =
  plan != RS::NoPlan and (plan != RS::PaidOrgPlan or accountType == OrgAccount)
pure def applies(s: Subscription, e: PurchaseEvent): bool =
  if (e.kind == Purchased or e.kind == Changed)
    (newer(s, e) or (e.kind == Changed and tie(s, e) and not(s.cancelled) and s.pendingPlan == e.plan and s.pendingEffectiveAt == e.effectiveAt))
      and planFitsAccount(e.plan, e.accountType)
  else if (e.kind == Cancelled)
    newer(s, e) or (tie(s, e) and not(s.cancelled))
  else if (e.kind == PendingChange)
    s.known and not(s.cancelled) and e.effectiveAt >= s.effectiveAt and e.effectiveAt >= s.pendingEffectiveAt and planFitsAccount(e.pendingPlan, s.accountType)
      and not(tie(s, e) and s.activePlan == e.pendingPlan)
  else if (e.kind == PendingChangeCancelled)
    s.known and not(s.cancelled) and e.effectiveAt >= s.effectiveAt and s.pendingPlan != RS::NoPlan and s.pendingPlan == e.pendingPlan
  else false
pure def changedBy(e: PurchaseEvent, s: Subscription): Subscription =
  if (not(applies(s, e))) s
  else if (e.kind == Purchased or e.kind == Changed)
    { ...s, known: true, activePlan: e.plan, pendingPlan: RS::NoPlan, accountType: e.accountType,
      cancelled: false, effectiveAt: e.effectiveAt, pendingEffectiveAt: 0 }
  else if (e.kind == Cancelled)
    { ...s, known: true, activePlan: RS::NoPlan, pendingPlan: RS::NoPlan,
      accountType: if (s.known) s.accountType else e.accountType, cancelled: true, effectiveAt: e.effectiveAt, pendingEffectiveAt: 0 }
  else if (e.kind == PendingChange)
    { ...s, pendingPlan: e.pendingPlan, pendingEffectiveAt: e.effectiveAt }
  else
    { ...s, pendingPlan: RS::NoPlan, pendingEffectiveAt: 0 }
pure def canDeliver(s: Subscription, e: PurchaseEvent): bool =
  e.delivery > 0 and not(s.processed.includes(e.delivery)) and e.effectiveAt >= 0
pure def deliver(s: Subscription, e: PurchaseEvent): Subscription =
  if (not(e.hasAccount)) { ...s, processed: s.processed.append(e.delivery) }
  else if (not(e.validTime)) { ...s, failures: s.failures + 1 }
  else { ...changedBy(e, s), processed: s.processed.append(e.delivery) }
pure def alwaysUnknownSubscriptionIsEmpty(s: Subscription): bool =
  not(s.known) implies (s.activePlan == RS::NoPlan and s.pendingPlan == RS::NoPlan and not(s.cancelled) and s.effectiveAt == 0)
pure def alwaysCancelledHasNoPlan(s: Subscription): bool =
  s.cancelled implies (s.activePlan == RS::NoPlan and s.pendingPlan == RS::NoPlan)
pure def alwaysPaidPlanBelongsToOrg(s: Subscription): bool =
  (s.activePlan == RS::PaidOrgPlan or s.pendingPlan == RS::PaidOrgPlan) implies s.accountType == OrgAccount
pure def alwaysCountersNonNegative(s: Subscription): bool = s.effectiveAt >= 0 and s.failures >= 0
pure def alwaysPendingScheduleIsConsistent(s: Subscription): bool =
  s.pendingEffectiveAt >= 0 and (s.pendingPlan == RS::NoPlan implies s.pendingEffectiveAt == 0)
pure def stepEffectiveTimeNeverRewinds(before: Subscription, after: Subscription): bool =
  (before.known implies (after.known and after.effectiveAt >= before.effectiveAt))
    and before.processed.every(d => after.processed.includes(d))
    and after.failures >= before.failures
pure def lawOlderPurchaseIgnored(s: Subscription, e: PurchaseEvent): bool =
  (s.known and e.effectiveAt < s.effectiveAt) implies changedBy(e, s) == s
pure def lawTieCancelWins(s: Subscription, e: PurchaseEvent): bool =
  (tie(s, e) and s.cancelled and e.kind != Cancelled) implies changedBy(e, s).cancelled
pure def lawPendingChangeKeepsActivePlan(s: Subscription, e: PurchaseEvent): bool =
  (e.kind == PendingChange or e.kind == PendingChangeCancelled) implies changedBy(e, s).activePlan == s.activePlan
pure def lawPendingCancellationNamesRecordedPlan(s: Subscription, e: PurchaseEvent): bool =
  (e.kind == PendingChangeCancelled and s.pendingPlan != e.pendingPlan) implies changedBy(e, s) == s
pure def lawOtherPurchaseActionChangesNothing(s: Subscription, e: PurchaseEvent): bool =
  e.kind == OtherPurchaseAction implies changedBy(e, s) == s
pure def sometimesFreeActive(s: Subscription): bool = s.known and not(s.cancelled) and s.activePlan == RS::FreePlan
pure def sometimesPaidOrgActive(s: Subscription): bool = s.known and not(s.cancelled) and s.activePlan == RS::PaidOrgPlan
pure def sometimesPendingChange(s: Subscription): bool = s.known and not(s.cancelled) and s.pendingPlan != RS::NoPlan
pure def sometimesCancelled(s: Subscription): bool = s.known and s.cancelled and s.activePlan == RS::NoPlan
pure def sometimesInvalidTimeRetryable(s: Subscription): bool = s.failures > 0 and not(s.processed.includes(9))
```

## Story: Gate outside pull requests for unregistered Marketplace repositories without a pool or Points

> As a maintainer on a Marketplace plan, I want an unregistered repository with
> gate-only mode enabled to hold outside pull requests for the refundable
> submission deposit using existing deposit contracts, with no pool or Points.

### A gate-only repository uses bounded submission fee settings and requires an active plan, active installation and no pool registration

The effective Marketplace plan of a subscription is `activePlan` only when the
subscription is known and not cancelled, else `NoPlan`. Gate-only scope derives
directly from [repositoryScope](./repositoryScope.md): a cancelled
subscription, a disabled or out-of-range submission fee setting, an inactive
installation, an unreadable or restricted account, or a private repository on
the free plan never activates gate-only mode. An active gate-only repository
enforces the refundable submission deposit (`mayGateFee`) and review screen
(`mayReviewScreen`) without pool participation (`mayParticipateInPool`) or
Points scoring (`mayScorePoints`).

```quint
pure def effectivePlan(s: Subscription): RS::MarketplacePlan =
  if (s.known and not(s.cancelled)) s.activePlan else RS::NoPlan
pure def gateOnlyScope(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): RS::EffectiveScope =
  RS::effectiveScope({ registry: registry, install: install, tokenReadsRepository: tokenReadsRepository,
    visibility: visibility, plan: effectivePlan(s), gateEnabled: S::feeSettingOn(feeSetting),
    orgAccount: s.accountType == OrgAccount, accountRestricted: accountRestricted })
pure def gateOnlyRequiresDeposit(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): bool =
  gateOnlyScope(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted) == RS::ScopeGateOnly
pure def lawCancelledSubscriptionNeverGates(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): bool =
  s.cancelled implies
    not(gateOnlyRequiresDeposit(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted))
pure def lawDisabledSettingNeverGates(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): bool =
  not(S::feeSettingOn(feeSetting)) implies
    not(gateOnlyRequiresDeposit(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted))
pure def lawGateOnlyNeverScoresPoints(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): bool =
  gateOnlyRequiresDeposit(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted) implies
    (not(RS::mayScorePoints(gateOnlyScope(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted)))
      and not(RS::mayParticipateInPool(gateOnlyScope(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted))))
pure def lawGateOnlyExcludesPrivateOnFreePlan(s: Subscription, registry: RS::RegistryObservation, install: I::Installation,
  tokenReadsRepository: bool, feeSetting: S::StoredFeeSetting, accountRestricted: bool): bool =
  (effectivePlan(s) == RS::FreePlan) implies
    not(gateOnlyRequiresDeposit(s, registry, install, tokenReadsRepository, RS::PrivateRepo, feeSetting, accountRestricted))
pure def lawGateOnlyNeverOverridesRegisteredProject(s: Subscription, registry: RS::RegistryObservation,
  install: I::Installation, tokenReadsRepository: bool, visibility: RS::Visibility, feeSetting: S::StoredFeeSetting,
  accountRestricted: bool): bool =
  RS::slopbotScope(registry) != RS::Unregistered implies
    not(gateOnlyRequiresDeposit(s, registry, install, tokenReadsRepository, visibility, feeSetting, accountRestricted))
pure val eValues = Set(
  { delivery: 1, kind: Purchased, plan: RS::FreePlan, pendingPlan: RS::NoPlan, accountType: UserAccount, effectiveAt: 1, hasAccount: true, validTime: true },
  { delivery: 2, kind: Purchased, plan: RS::PaidOrgPlan, pendingPlan: RS::NoPlan, accountType: OrgAccount, effectiveAt: 2, hasAccount: true, validTime: true },
  { delivery: 3, kind: PendingChange, plan: RS::NoPlan, pendingPlan: RS::FreePlan, accountType: OrgAccount, effectiveAt: 3, hasAccount: true, validTime: true },
  { delivery: 4, kind: PendingChangeCancelled, plan: RS::NoPlan, pendingPlan: RS::FreePlan, accountType: OrgAccount, effectiveAt: 3, hasAccount: true, validTime: true },
  { delivery: 5, kind: Changed, plan: RS::FreePlan, pendingPlan: RS::NoPlan, accountType: OrgAccount, effectiveAt: 4, hasAccount: true, validTime: true },
  { delivery: 6, kind: Cancelled, plan: RS::NoPlan, pendingPlan: RS::NoPlan, accountType: OrgAccount, effectiveAt: 4, hasAccount: true, validTime: true },
  { delivery: 7, kind: Purchased, plan: RS::FreePlan, pendingPlan: RS::NoPlan, accountType: OrgAccount, effectiveAt: 4, hasAccount: true, validTime: true },
  { delivery: 8, kind: Purchased, plan: RS::PaidOrgPlan, pendingPlan: RS::NoPlan, accountType: UserAccount, effectiveAt: 5, hasAccount: true, validTime: true },
  { delivery: 9, kind: Cancelled, plan: RS::NoPlan, pendingPlan: RS::NoPlan, accountType: OrgAccount, effectiveAt: 6, hasAccount: true, validTime: false },
  { delivery: 10, kind: OtherPurchaseAction, plan: RS::NoPlan, pendingPlan: RS::NoPlan, accountType: UserAccount, effectiveAt: 6, hasAccount: false, validTime: true })
pure val sValues = Set(initial,
  { ...initial, known: true, activePlan: RS::FreePlan, accountType: UserAccount, effectiveAt: 1 },
  { ...initial, known: true, activePlan: RS::PaidOrgPlan, accountType: OrgAccount, effectiveAt: 2 },
  { ...initial, known: true, activePlan: RS::PaidOrgPlan, pendingPlan: RS::FreePlan, accountType: OrgAccount, effectiveAt: 2, pendingEffectiveAt: 3 },
  { ...initial, known: true, cancelled: true, accountType: OrgAccount, effectiveAt: 4 })
pure val registryValues = Set(RS::unregisteredObservation, RS::activeObservation,
  { ...RS::activeObservation, rowActive: false })
pure val installValues = Set(RS::activeInstall, I::initial, { ...RS::activeInstall, suspended: true })
pure val feeSettingValues = Set(S::feeSettingAbsent, S::enabledDefault, { ...S::enabledDefault, enabled: false })
pure val activeInstallsValues = Set(0, 99, 100, 150)
```
