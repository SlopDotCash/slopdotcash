# Sponsor programmes

Issue #4054 (off-chain backend slice, no smart contract changes): a company,
foundation, or vendor funds a monthly pool on a project it does not own under
recorded rules (`rulesUrl` and `rulesSha256`) and accepted programme terms. The
programme tracks its own sponsor balance and append-only public transfer
receipts independently of the project owner, who can never withdraw sponsor
funds. When the sponsored project falls out of rotation under the
[backlog rule](./backlogRule.md), the sponsor chooses whether to reallocate the
unspent balance to another registered project or request a refund.

## Story: Set up and fund a sponsor programme under recorded rules

> As an external sponsor, I want to record a funded monthly programme on a
> project I do not own with immutable rules, signed terms, and public transfer
> receipts, so that contributors and the public can verify every dollar committed
> and disbursed.

### A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms

Each sponsor programme records the authenticated sponsor account (distinct from
the project owner), the target project, the programme duration between 1 and 36
months, the recorded 10% (`1000` basis points) off-chain programme fee rate, an
immutable HTTPS `rulesUrl` paired with its 64-hex `rulesSha256` digest, and
accepted programme terms (`termsVersion` and `termsSha256`). Deposits require
recorded rules and accepted terms and increase both the deposited balance and
the append-only public receipt count.

```quint
type SponsorActor = Sponsor | ProjectOwner | Settlement | BacklogMonitor
type IntentKind = IntentNone | IntentReallocate | IntentRefund
type ProgrammeStatus = ProgrammeActive | ProgrammeCompleted | ProgrammeReallocated | ProgrammeRefunded
type SponsorProgramme = {
  projectId: str,
  sponsorId: str,
  ownerId: str,
  months: int,
  feeBasisPoints: int,
  rulesDigestRecorded: bool,
  termsAccepted: bool,
  deposited: int,
  spent: int,
  reallocated: int,
  refunded: int,
  outOfRotation: bool,
  pendingIntentKind: IntentKind,
  pendingIntentAmount: int,
  pendingTargetProject: str,
  receiptCount: int
}
pure val sponsorFeeBasisPoints = 1000
pure val minProgrammeMonths = 1
pure val maxProgrammeMonths = 36
pure val initial: SponsorProgramme = {
  projectId: "proj-a",
  sponsorId: "sponsor-1",
  ownerId: "owner-1",
  months: 3,
  feeBasisPoints: sponsorFeeBasisPoints,
  rulesDigestRecorded: true,
  termsAccepted: true,
  deposited: 0,
  spent: 0,
  reallocated: 0,
  refunded: 0,
  outOfRotation: false,
  pendingIntentKind: IntentNone,
  pendingIntentAmount: 0,
  pendingTargetProject: "",
  receiptCount: 1
}
pure def availableBalance(p: SponsorProgramme): int =
  p.deposited - p.spent - p.reallocated - p.refunded
pure def unreservedBalance(p: SponsorProgramme): int =
  availableBalance(p) - p.pendingIntentAmount
pure def programmeStatus(p: SponsorProgramme): ProgrammeStatus =
  if (p.reallocated > 0 and availableBalance(p) == 0) ProgrammeReallocated
  else if (p.refunded > 0 and availableBalance(p) == 0) ProgrammeRefunded
  else if (p.spent > 0 and availableBalance(p) == 0) ProgrammeCompleted
  else ProgrammeActive
pure def monthsValid(months: int): bool =
  months >= minProgrammeMonths and months <= maxProgrammeMonths
pure def canDeposit(p: SponsorProgramme, amount: int, by: SponsorActor): bool =
  by == Sponsor and p.rulesDigestRecorded and p.termsAccepted and amount > 0
pure def deposit(p: SponsorProgramme, amount: int, by: SponsorActor): SponsorProgramme =
  { ...p, deposited: p.deposited + amount, receiptCount: p.receiptCount + 1 }
pure def canRecordMonthlyPayout(p: SponsorProgramme, amount: int, by: SponsorActor): bool =
  by == Settlement and amount > 0 and amount <= unreservedBalance(p)
pure def recordMonthlyPayout(p: SponsorProgramme, amount: int, by: SponsorActor): SponsorProgramme =
  { ...p, spent: p.spent + amount, receiptCount: p.receiptCount + 1 }
pure def alwaysTermsAndRulesImmutable(p: SponsorProgramme): bool =
  p.rulesDigestRecorded and p.termsAccepted and monthsValid(p.months)
    and p.feeBasisPoints == sponsorFeeBasisPoints and p.sponsorId != p.ownerId
pure def alwaysNonNegativeCounters(p: SponsorProgramme): bool =
  p.deposited >= 0 and p.spent >= 0 and p.reallocated >= 0 and p.refunded >= 0
    and p.pendingIntentAmount >= 0 and p.receiptCount >= 1
pure def alwaysBalanceConserved(p: SponsorProgramme): bool =
  p.spent + p.reallocated + p.refunded + p.pendingIntentAmount <= p.deposited
    and availableBalance(p) >= 0 and unreservedBalance(p) >= 0
pure def stepReceiptsMonotonic(before: SponsorProgramme, after: SponsorProgramme): bool =
  after.receiptCount >= before.receiptCount
pure def sometimesPayoutRecorded(p: SponsorProgramme): bool =
  p.spent > 0 and p.receiptCount >= 3
```

### The project owner can never withdraw or redirect a sponsor's balance

Sponsor funds are tracked in the sponsor's own balance. No transition admits
`ProjectOwner`: the project owner cannot deposit on the sponsor's behalf,
cannot request a refund or reallocation, cannot execute or cancel an intent,
and cannot reduce the sponsor's unspent balance.

```quint
pure def canObserveRotation(p: SponsorProgramme, out: bool, by: SponsorActor): bool =
  by == BacklogMonitor and out != p.outOfRotation
pure def observeRotation(p: SponsorProgramme, out: bool, by: SponsorActor): SponsorProgramme =
  { ...p, outOfRotation: out, receiptCount: if (out) p.receiptCount + 1 else p.receiptCount }
pure def canRequestReallocate(p: SponsorProgramme, amount: int, targetProject: str, by: SponsorActor): bool =
  by == Sponsor and p.outOfRotation and p.pendingIntentKind == IntentNone
    and amount > 0 and amount <= availableBalance(p)
    and targetProject != "" and targetProject != p.projectId
pure def requestReallocate(p: SponsorProgramme, amount: int, targetProject: str, by: SponsorActor): SponsorProgramme =
  {
    ...p,
    pendingIntentKind: IntentReallocate,
    pendingIntentAmount: amount,
    pendingTargetProject: targetProject,
    receiptCount: p.receiptCount + 1
  }
pure def canRequestRefund(p: SponsorProgramme, amount: int, by: SponsorActor): bool =
  by == Sponsor and p.outOfRotation and p.pendingIntentKind == IntentNone
    and amount > 0 and amount <= availableBalance(p)
pure def requestRefund(p: SponsorProgramme, amount: int, by: SponsorActor): SponsorProgramme =
  {
    ...p,
    pendingIntentKind: IntentRefund,
    pendingIntentAmount: amount,
    pendingTargetProject: "",
    receiptCount: p.receiptCount + 1
  }
pure def canCancelIntent(p: SponsorProgramme, by: SponsorActor): bool =
  by == Sponsor and p.pendingIntentKind != IntentNone
pure def cancelIntent(p: SponsorProgramme, by: SponsorActor): SponsorProgramme =
  { ...p, pendingIntentKind: IntentNone, pendingIntentAmount: 0, pendingTargetProject: "" }
pure def canExecuteIntent(p: SponsorProgramme, by: SponsorActor): bool =
  (by == Sponsor or by == Settlement) and p.pendingIntentKind != IntentNone
    and p.pendingIntentAmount > 0 and p.pendingIntentAmount <= availableBalance(p)
pure def executeIntent(p: SponsorProgramme, by: SponsorActor): SponsorProgramme =
  if (p.pendingIntentKind == IntentReallocate)
    {
      ...p,
      reallocated: p.reallocated + p.pendingIntentAmount,
      pendingIntentKind: IntentNone,
      pendingIntentAmount: 0,
      pendingTargetProject: "",
      receiptCount: p.receiptCount + 1
    }
  else
    {
      ...p,
      refunded: p.refunded + p.pendingIntentAmount,
      pendingIntentKind: IntentNone,
      pendingIntentAmount: 0,
      pendingTargetProject: "",
      receiptCount: p.receiptCount + 1
    }
pure def lawOwnerNeverWithdraws(p: SponsorProgramme, amount: int, targetProject: str): bool =
  not(canDeposit(p, amount, ProjectOwner))
    and not(canRecordMonthlyPayout(p, amount, ProjectOwner))
    and not(canObserveRotation(p, true, ProjectOwner))
    and not(canRequestReallocate(p, amount, targetProject, ProjectOwner))
    and not(canRequestRefund(p, amount, ProjectOwner))
    and not(canCancelIntent(p, ProjectOwner))
    and not(canExecuteIntent(p, ProjectOwner))
```

## Story: Reallocate or refund unspent funds when a project falls out of rotation

> As a sponsor whose funded project fell out of rotation, I want to reallocate
> the unspent balance to another registered project or request a refund, with
> every intent and transfer recorded as a public receipt.

### Only an out-of-rotation project unlocks a sponsor reallocation or refund intent

While the project stays in rotation, the sponsor cannot request a reallocation
or refund. Once the project is observed out of rotation, the sponsor may open
at most one pending intent at a time for an amount up to the available balance:
either a reallocation to a different registered project, or a refund. The
sponsor may cancel a pending intent before execution, or it may execute and
record an immutable receipt.

```quint
pure def alwaysPendingIntentWellFormed(p: SponsorProgramme): bool =
  (p.pendingIntentKind == IntentNone implies (p.pendingIntentAmount == 0 and p.pendingTargetProject == ""))
    and (p.pendingIntentKind == IntentReallocate implies (p.pendingIntentAmount > 0 and p.pendingTargetProject != "" and p.pendingTargetProject != p.projectId))
    and (p.pendingIntentKind == IntentRefund implies (p.pendingIntentAmount > 0 and p.pendingTargetProject == ""))
pure def stepIntentRequiresOutOfRotation(before: SponsorProgramme, via: str, after: SponsorProgramme): bool =
  (via == "requestReallocate" or via == "requestRefund") implies before.outOfRotation
pure def sometimesReallocatedOutOfRotation(p: SponsorProgramme): bool =
  p.reallocated > 0
pure def sometimesRefundedOutOfRotation(p: SponsorProgramme): bool =
  p.refunded > 0
pure def sometimesIntentCancelled(p: SponsorProgramme): bool =
  p.outOfRotation and p.deposited > 0 and p.pendingIntentKind == IntentNone and p.receiptCount >= 4
pure val amountValues = Set(-1, 0, 1, 2, 5)
pure val targetProjectValues = Set("", "proj-a", "proj-b")
pure val byValues = Set(Sponsor, ProjectOwner, Settlement, BacklogMonitor)
pure val eval_witness_sometimesPayoutRecorded = (
  ("deposit", 5, Sponsor),
  ("recordMonthlyPayout", 2, Settlement)
)
pure val eval_witness_sometimesReallocatedOutOfRotation = (
  ("deposit", 5, Sponsor),
  ("observeRotation", true, BacklogMonitor),
  ("requestReallocate", 2, "proj-b", Sponsor),
  ("executeIntent", Settlement)
)
pure val eval_witness_sometimesRefundedOutOfRotation = (
  ("deposit", 5, Sponsor),
  ("observeRotation", true, BacklogMonitor),
  ("requestRefund", 2, Sponsor),
  ("executeIntent", Sponsor)
)
pure val eval_witness_sometimesIntentCancelled = (
  ("deposit", 5, Sponsor),
  ("observeRotation", true, BacklogMonitor),
  ("requestRefund", 2, Sponsor),
  ("cancelIntent", Sponsor)
)
```
