# EVM human-check deposits

This specification owns the on-chain state of `HumanCheckDeposits` in
`packages/contracts/evm/src/HumanCheckDeposits.sol`, a contract that is not
upgradeable and holds the fee of a paid [human check](../slopbot/humanChecks.md)
(PRD section 5, "Paid human checks", HC-05 to HC-09, and section 6, "Service
signer boundaries"). It records the owner decision of 11 December 2026: the
requester deposits the fee in USDC on Base from their own wallet and can
revoke it for a full refund until the work is delivered on chain; after
delivery the requester releases it or disputes it within 72 hours; with no
dispute anyone may collect the split; and one dispute-resolver key settles a
disputed deposit to one of two fixed outcomes. The owner's words were "fees
are deposited by the requester and can be revoked or unpaid if the work is
not finished" and "We should auto-moderate disputes, if its obvious the user
is being scammed or ripped off one way or the other, we should auto-adjudicate
the decision, if its complicated and our bot is unsure, should email us for a
human moderation review".

One state holds the contract and one deposit; every other deposit has the
same rules under its own identifier. A deposit's identifier is
`keccak256(abi.encode(depositor, checkId))`, so a stranger who learns a
check's identifier can neither take it nor use it up: their deposit gets a
different identifier, and the website admits only the deposit of the
requester's bound wallet. Addresses are strings, the empty string is the zero
address and `"contract"` is the contract's own address. A token transfer
either lands exactly or is refused by the token (for example a blacklisted
address); a refused payout is credited to its payee in the contract and
never lost. The contract copies the exact-balance and token-call patterns of
`SubmissionDeposits`, which has had an AI-assisted internal review and no
independent audit (`docs/submission-deposits-ai-review-2026-11-18.md`).

## Story: Deploy paused with the fee wallet and the dispute resolver fixed apart from the owner

### Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused

The constructor fixes the token and the fee wallet for ever, names the
owner's own wallet as owner and a separate dispute-resolver address, and
starts with deposits paused. The fee wallet is neither the contract nor the
owner nor the resolver. Unpausing deposits is the owner's activation of paid
checks on that network; until then nobody can deposit.

```quint
type DepositState = None | Open | Assigned | Delivered | Disputed | Released | Collected | Revoked | Expired
  | Refunded | Split
type Deposits = { deployed: bool, now: int, token: str, feeWallet: str, owner: str, pendingOwner: str, resolver: str,
  depositsPaused: bool, state: DepositState, requester: str, checkId: str, checker: str, amount: int, shareBps: int,
  openedAt: int, assignedAt: int, deliveredAt: int, reportDigest: str, reasonDigest: str, checkerPaid: int,
  platformPaid: int, requesterRefunded: int, balance: int, requesterCredit: int, checkerCredit: int, feeOwed: int,
  withdrawn: int, swept: int, requesterBlocked: bool, checkerBlocked: bool, feeWalletBlocked: bool }
pure val minFee = 1000000
pure val maxFee = 500000000
pure val minShareBps = 8000
pure val maxShareBps = 8500
pure val bpsScale = 10000
pure val expiryDelay = 172800
pure val deliveryWindow = 86400
pure val disputeWindow = 259200
pure val initial: Deposits = { deployed: false, now: 1, token: "", feeWallet: "", owner: "", pendingOwner: "",
  resolver: "", depositsPaused: true, state: None, requester: "", checkId: "", checker: "", amount: 0, shareBps: 0,
  openedAt: 0, assignedAt: 0, deliveredAt: 0, reportDigest: "", reasonDigest: "", checkerPaid: 0, platformPaid: 0,
  requesterRefunded: 0, balance: 0, requesterCredit: 0, checkerCredit: 0, feeOwed: 0, withdrawn: 0, swept: 0,
  requesterBlocked: false, checkerBlocked: false, feeWalletBlocked: false }
pure def canDeploy(d: Deposits, token: str, feeWallet: str, owner: str, resolver: str): bool =
  not(d.deployed) and token != "" and token != "contract" and feeWallet != "" and feeWallet != "contract"
    and owner != "" and owner != "contract" and resolver != "" and resolver != "contract"
    and resolver != owner and feeWallet != owner and feeWallet != resolver
pure def deploy(d: Deposits, token: str, feeWallet: str, owner: str, resolver: str): Deposits =
  { ...d, deployed: true, token: token, feeWallet: feeWallet, owner: owner, resolver: resolver, depositsPaused: true }
pure def canTick(d: Deposits, timestamp: int): bool = timestamp > d.now
pure def tick(d: Deposits, timestamp: int): Deposits = { ...d, now: timestamp }
pure def alwaysClockStarted(d: Deposits): bool = d.now > 0
pure def alwaysStartsPaused(d: Deposits): bool = not(d.deployed) implies (d.depositsPaused and d.state == None)
pure def lawDeployedPaused(d: Deposits, token: str, feeWallet: str, owner: str, resolver: str): bool =
  canDeploy(d, token, feeWallet, owner, resolver) implies deploy(d, token, feeWallet, owner, resolver).depositsPaused
```

### Only the owner pauses and unpauses new deposits, rotates the resolver and hands over ownership, and none of these moves a deposit

`setDepositsPaused` stops or allows new deposits only; revoking, expiring,
assigning, delivering, releasing, disputing, collecting, resolving and
withdrawing a credit all work while paused. The owner may replace the
resolver, for example after a lost key, with an address that is not the
owner, the pending owner or the fee wallet. Ownership passes in two steps,
and the resolver can never become owner. No owner function reads or writes
a deposit's money. A disputed deposit leaves its Disputed state only by the
resolver's `resolve`, and a rotation takes effect at once, so the owner can
in effect decide any dispute, within the same two outcomes, by naming a
resolver it controls. That is also the recovery path for a dispute stuck by a
lost resolver key or by `HUMAN_CHECKS_MODE` staying off: the owner names a new
resolver, which settles the deposit to its recorded decision.

```quint
pure def canSetDepositsPaused(d: Deposits, paused: bool, by: str): bool = d.deployed and by == d.owner
pure def setDepositsPaused(d: Deposits, paused: bool, by: str): Deposits = { ...d, depositsPaused: paused }
pure def canSetResolver(d: Deposits, resolver: str, by: str): bool =
  d.deployed and by == d.owner and resolver != "" and resolver != "contract" and resolver != d.owner
    and resolver != d.pendingOwner and resolver != d.feeWallet
pure def setResolver(d: Deposits, resolver: str, by: str): Deposits = { ...d, resolver: resolver }
pure def canTransferOwnership(d: Deposits, newOwner: str, by: str): bool =
  d.deployed and by == d.owner and newOwner != d.resolver and newOwner != d.feeWallet and newOwner != "contract"
pure def transferOwnership(d: Deposits, newOwner: str, by: str): Deposits = { ...d, pendingOwner: newOwner }
pure def canAcceptOwnership(d: Deposits, by: str): bool =
  d.deployed and d.pendingOwner != "" and by == d.pendingOwner and by != d.resolver
pure def acceptOwnership(d: Deposits, by: str): Deposits = { ...d, owner: by, pendingOwner: "" }
pure def alwaysRolesApart(d: Deposits): bool =
  d.deployed implies (d.resolver != "" and d.resolver != d.owner and d.feeWallet != "" and d.feeWallet != d.resolver
    and d.feeWallet != "contract" and d.resolver != "contract")
pure def stepOwnerMovesNoMoney(before: Deposits, via: str, after: Deposits): bool =
  (via == "setDepositsPaused" or via == "setResolver" or via == "transferOwnership" or via == "acceptOwnership") implies
    (after.state == before.state and after.balance == before.balance and after.checkerPaid == before.checkerPaid
      and after.platformPaid == before.platformPaid and after.requesterRefunded == before.requesterRefunded)
```

## Story: Hold one requester's fee and pay it only to the requester, the assigned checker or the fee wallet

### A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused

`deposit` and `depositWithPermit` take the check's identifier, an amount from
1.00 to 500.00 USDC (six decimals) and the checker's share from 8,000 to
8,500 basis points; the published default is 8,500. The contract's balance
must rise by exactly the amount, so a fee-on-transfer or rebasing token is
refused. `depositWithPermit` tries the permit and, when someone has already
used it, goes on with the allowance it set, so copying a permit from the
mempool cannot block the deposit. The depositor becomes the requester.

```quint
pure def allowanceAfterPermit(permitApplied: bool, allowance: int, amount: int): int =
  if (permitApplied) amount else allowance
pure def canDeposit(d: Deposits, checkId: str, amount: int, shareBps: int, allowance: int, received: int, by: str): bool =
  d.deployed and not(d.depositsPaused) and d.state == None and checkId != "" and by != "" and by != "contract"
    and amount >= minFee and amount <= maxFee and shareBps >= minShareBps and shareBps <= maxShareBps
    and allowance >= amount and received == amount
pure def deposit(d: Deposits, checkId: str, amount: int, shareBps: int, allowance: int, received: int, by: str): Deposits =
  { ...d, state: Open, requester: by, checkId: checkId, checker: "", amount: amount, shareBps: shareBps,
    openedAt: d.now, assignedAt: 0, deliveredAt: 0, reportDigest: "", reasonDigest: "", checkerPaid: 0,
    platformPaid: 0, requesterRefunded: 0, balance: d.balance + amount }
pure def canDepositWithPermit(d: Deposits, checkId: str, amount: int, shareBps: int, permitApplied: bool, allowance: int,
  received: int, by: str): bool =
  canDeposit(d, checkId, amount, shareBps, allowanceAfterPermit(permitApplied, allowance, amount), received, by)
pure def depositWithPermit(d: Deposits, checkId: str, amount: int, shareBps: int, permitApplied: bool, allowance: int,
  received: int, by: str): Deposits =
  deposit(d, checkId, amount, shareBps, allowanceAfterPermit(permitApplied, allowance, amount), received, by)
pure def lawPausedRefusesDeposits(d: Deposits, checkId: str, amount: int, shareBps: int, allowance: int, received: int,
  by: str): bool =
  d.depositsPaused implies not(canDeposit(d, checkId, amount, shareBps, allowance, received, by))
pure def lawInexactDepositRefused(d: Deposits, checkId: str, amount: int, shareBps: int, allowance: int, received: int,
  by: str): bool =
  received != amount implies not(canDeposit(d, checkId, amount, shareBps, allowance, received, by))
pure def lawCopiedPermitStillDeposits(d: Deposits, checkId: str, amount: int, shareBps: int, received: int, by: str): bool =
  canDepositWithPermit(d, checkId, amount, shareBps, true, 0, received, by)
    iff canDepositWithPermit(d, checkId, amount, shareBps, false, amount, received, by)
```

### A payout lands with its payee, or is credited to that payee when the token refuses it

The checker's share is `amount * shareBps / 10000`, rounded down, and the
fee wallet takes the exact remainder. Each payout is pushed to its fixed
payee. When the token refuses a transfer to the requester or the checker,
the amount is credited to that address, which may later withdraw its credit
to an address it names. When it refuses the fee wallet, the platform share is
owed to the fee wallet and anyone may sweep it there later. A refused payout
never blocks the other one and never stays with the contract's own funds.

```quint
pure def checkerShare(amount: int, shareBps: int): int = (amount * shareBps) / bpsScale
pure def platformShare(amount: int, shareBps: int): int = amount - checkerShare(amount, shareBps)
pure def refundRequester(refund: int, d: Deposits): Deposits =
  if (d.requesterBlocked) { ...d, requesterRefunded: refund, requesterCredit: d.requesterCredit + refund }
  else { ...d, requesterRefunded: refund, balance: d.balance - refund }
pure def payChecker(share: int, d: Deposits): Deposits =
  if (d.checkerBlocked) { ...d, checkerPaid: share, checkerCredit: d.checkerCredit + share }
  else { ...d, checkerPaid: share, balance: d.balance - share }
pure def payPlatform(share: int, d: Deposits): Deposits =
  if (d.feeWalletBlocked) { ...d, platformPaid: share, feeOwed: d.feeOwed + share }
  else { ...d, platformPaid: share, balance: d.balance - share }
pure def splitPaid(amount: int, d: Deposits): Deposits =
  payPlatform(platformShare(amount, d.shareBps), payChecker(checkerShare(amount, d.shareBps), d))
pure def lawSplitConservesAmount(amount: int, shareBps: int): bool =
  (amount >= minFee and amount <= maxFee and shareBps >= minShareBps and shareBps <= maxShareBps) implies
    (checkerShare(amount, shareBps) + platformShare(amount, shareBps) == amount
      and checkerShare(amount, shareBps) >= (amount * minShareBps) / bpsScale
      and checkerShare(amount, shareBps) <= (amount * maxShareBps) / bpsScale
      and platformShare(amount, shareBps) > 0)
pure def canSetBlocked(d: Deposits, who: str, blocked: bool, by: str): bool =
  d.deployed and by == "token" and (who == "requester" or who == "checker" or who == "feeWallet")
pure def setBlocked(d: Deposits, who: str, blocked: bool, by: str): Deposits =
  if (who == "requester") { ...d, requesterBlocked: blocked }
  else if (who == "checker") { ...d, checkerBlocked: blocked }
  else { ...d, feeWalletBlocked: blocked }
pure def canWithdrawCredit(d: Deposits, payee: str, by: str): bool =
  d.deployed and payee != "" and payee != "contract" and by != ""
    and ((by == d.requester and d.requesterCredit > 0) or (by == d.checker and by != d.requester and d.checkerCredit > 0))
pure def withdrawCredit(d: Deposits, payee: str, by: str): Deposits =
  if (by == d.requester) { ...d, withdrawn: d.withdrawn + d.requesterCredit, balance: d.balance - d.requesterCredit,
    requesterCredit: 0 }
  else { ...d, withdrawn: d.withdrawn + d.checkerCredit, balance: d.balance - d.checkerCredit, checkerCredit: 0 }
pure def canSweepFees(d: Deposits, by: str): bool = d.deployed and d.feeOwed > 0 and not(d.feeWalletBlocked)
pure def sweepFees(d: Deposits, by: str): Deposits =
  { ...d, swept: d.swept + d.feeOwed, balance: d.balance - d.feeOwed, feeOwed: 0 }
```

### Before delivery the requester assigns a checker and may revoke at once for the whole fee

From `Open` the requester's wallet assigns (`assignChecker`) the checker's wallet, which is
not empty, the contract, the requester, the fee wallet or the resolver.
Until a delivery lands the requester may `revoke` and take the whole fee
back. A checker who has not delivered within 24 hours of assignment loses
it: anyone may `reopen` the deposit, which starts a new offer. A deposit left
unassigned for 48 hours after it opened or reopened may be returned whole to
its requester by anyone (`expire`).

```quint
pure def held(s: DepositState): bool = s == Open or s == Assigned or s == Delivered or s == Disputed
pure def canAssignChecker(d: Deposits, checker: str, by: str): bool =
  d.state == Open and by == d.requester and checker != "" and checker != "contract" and checker != d.requester
    and checker != d.feeWallet and checker != d.resolver
pure def assignChecker(d: Deposits, checker: str, by: str): Deposits = { ...d, state: Assigned, checker: checker, assignedAt: d.now }
pure def canReopen(d: Deposits, by: str): bool = d.state == Assigned and d.now >= d.assignedAt + deliveryWindow
pure def reopen(d: Deposits, by: str): Deposits = { ...d, state: Open, checker: "", assignedAt: 0, openedAt: d.now }
pure def canRevoke(d: Deposits, by: str): bool = (d.state == Open or d.state == Assigned) and by == d.requester
pure def revoke(d: Deposits, by: str): Deposits = { ...refundRequester(d.amount, d), state: Revoked }
pure def canExpire(d: Deposits, by: str): bool = d.state == Open and d.now >= d.openedAt + expiryDelay
pure def expire(d: Deposits, by: str): Deposits = { ...refundRequester(d.amount, d), state: Expired }
pure def canDeliver(d: Deposits, reportDigest: str, by: str): bool =
  d.state == Assigned and by == d.checker and reportDigest != "" and d.now < d.assignedAt + deliveryWindow
pure def deliver(d: Deposits, reportDigest: str, by: str): Deposits =
  { ...d, state: Delivered, reportDigest: reportDigest, deliveredAt: d.now }
pure def alwaysRevocableOnlyBeforeDelivery(d: Deposits): bool =
  (d.state == Open or d.state == Assigned) implies (d.deliveredAt == 0 and d.reportDigest == "")
```

### After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split

`release` by the requester pays the split at once. `dispute` by the
requester, with a non-empty reason digest and strictly before 72 hours after
delivery, holds the fee for the resolver. From 72 hours after delivery with
no dispute anyone may `collect`, which pays the same split to the same
payees.

```quint
pure def canRelease(d: Deposits, by: str): bool = d.state == Delivered and by == d.requester
pure def release(d: Deposits, by: str): Deposits = { ...splitPaid(d.amount, d), state: Released }
pure def canDispute(d: Deposits, reasonDigest: str, by: str): bool =
  d.state == Delivered and by == d.requester and reasonDigest != "" and d.now < d.deliveredAt + disputeWindow
pure def dispute(d: Deposits, reasonDigest: str, by: str): Deposits = { ...d, state: Disputed, reasonDigest: reasonDigest }
pure def canCollect(d: Deposits, by: str): bool = d.state == Delivered and d.now >= d.deliveredAt + disputeWindow
pure def collect(d: Deposits, by: str): Deposits = { ...splitPaid(d.amount, d), state: Collected }
pure def lawDisputeOnlyInWindowByRequester(d: Deposits, reasonDigest: str, by: str): bool =
  canDispute(d, reasonDigest, by) implies (by == d.requester and d.now < d.deliveredAt + disputeWindow)
pure def lawCollectOnlyAfterUndisputedWindow(d: Deposits, by: str): bool =
  canCollect(d, by) implies (d.state == Delivered and d.now >= d.deliveredAt + disputeWindow)
```

### The resolver settles only a disputed deposit, and only to a whole refund or the fixed split

`resolve` is the only function the resolver can call. It applies only to a
`Disputed` deposit and takes one choice: refund the whole fee to the
requester, or pay the fixed split to the assigned checker and the fee wallet.
It names no amount and no address, cannot touch a deposit in any other
state, and cannot withdraw. Nobody else can resolve.

```quint
pure def canResolve(d: Deposits, refund: bool, by: str): bool = d.state == Disputed and by == d.resolver
pure def resolve(d: Deposits, refund: bool, by: str): Deposits =
  if (refund) { ...refundRequester(d.amount, d), state: Refunded } else { ...splitPaid(d.amount, d), state: Split }
pure def lawResolverTouchesOnlyDisputed(d: Deposits, refund: bool, by: str): bool =
  d.state != Disputed implies not(canResolve(d, refund, by))
pure def lawOnlyResolverResolves(d: Deposits, refund: bool, by: str): bool =
  by != d.resolver implies not(canResolve(d, refund, by))
pure def lawResolverHasNoOtherPower(d: Deposits, checker: str, reportDigest: str, payee: str, paused: bool): bool =
  (d.resolver != d.requester and d.resolver != d.checker and d.resolver != d.owner and d.resolver != d.pendingOwner) implies
    (not(canAssignChecker(d, checker, d.resolver)) and not(canDeliver(d, reportDigest, d.resolver))
      and not(canRevoke(d, d.resolver)) and not(canRelease(d, d.resolver)) and not(canDispute(d, reportDigest, d.resolver))
      and not(canSetResolver(d, payee, d.resolver)) and not(canAcceptOwnership(d, d.resolver))
      and not(canSetDepositsPaused(d, paused, d.resolver)) and not(canWithdrawCredit(d, payee, d.resolver)))
pure def lawResolutionIsOneOfTwoOutcomes(d: Deposits, refund: bool, by: str): bool =
  canResolve(d, refund, by) implies
    (if (refund) resolve(d, refund, by).requesterRefunded == d.amount and resolve(d, refund, by).checkerPaid == d.checkerPaid
      and resolve(d, refund, by).platformPaid == d.platformPaid and resolve(d, refund, by).state == Refunded
    else resolve(d, refund, by).requesterRefunded == d.requesterRefunded and resolve(d, refund, by).state == Split
      and resolve(d, refund, by).checkerPaid == checkerShare(d.amount, d.shareBps)
      and resolve(d, refund, by).platformPaid == platformShare(d.amount, d.shareBps))
```

### Every token stays accounted for and each deposit ends once

The contract's balance always equals the fee it holds plus the credits it
owes the requester and the checker and the share it owes the fee wallet. A
held deposit has paid nothing; a refunded one paid the whole fee to the
requester; a split one paid exactly the checker's and the platform's shares.
Released, collected, revoked, expired, refunded and split are final.

```quint
pure def heldAmount(d: Deposits): int = if (held(d.state)) d.amount else 0
pure def refunded(s: DepositState): bool = s == Revoked or s == Expired or s == Refunded
pure def splitState(s: DepositState): bool = s == Released or s == Collected or s == Split
pure def terminal(s: DepositState): bool = refunded(s) or splitState(s)
pure def alwaysBalanceCovered(d: Deposits): bool =
  d.balance == heldAmount(d) + d.requesterCredit + d.checkerCredit + d.feeOwed
    and d.requesterCredit >= 0 and d.checkerCredit >= 0 and d.feeOwed >= 0
    and d.amount == heldAmount(d) + d.requesterRefunded + d.checkerPaid + d.platformPaid
    and d.withdrawn >= 0 and d.swept >= 0
pure def alwaysAmountsMatchState(d: Deposits): bool =
  (d.state == None implies (d.amount == 0 and d.requester == "" and d.balance == 0))
    and (d.state != None implies (d.amount >= minFee and d.amount <= maxFee and d.shareBps >= minShareBps
      and d.shareBps <= maxShareBps and d.requester != "" and d.deployed))
    and (held(d.state) implies (d.requesterRefunded == 0 and d.checkerPaid == 0 and d.platformPaid == 0))
    and (refunded(d.state) implies (d.requesterRefunded == d.amount and d.checkerPaid == 0 and d.platformPaid == 0))
    and (splitState(d.state) implies (d.requesterRefunded == 0 and d.checkerPaid == checkerShare(d.amount, d.shareBps)
      and d.platformPaid == platformShare(d.amount, d.shareBps)))
pure def alwaysCheckerAssignedFromAssignment(d: Deposits): bool =
  ((d.state == Assigned or d.state == Delivered or d.state == Disputed or splitState(d.state)) implies
    (d.checker != "" and d.checker != d.requester))
    and (d.state == Open implies d.checker == "")
    and ((d.state == Delivered or d.state == Disputed or splitState(d.state)) implies d.reportDigest != "")
    and ((d.reasonDigest != "") iff (d.state == Disputed or d.state == Refunded or d.state == Split))
pure def stepTerminalIsFinal(before: Deposits, after: Deposits): bool =
  terminal(before.state) implies
    (after.state == before.state and after.requesterRefunded == before.requesterRefunded
      and after.checkerPaid == before.checkerPaid and after.platformPaid == before.platformPaid)
pure def sometimesReleased(d: Deposits): bool = d.state == Released and d.checkerPaid > 0
pure def sometimesCollectedAfterWindow(d: Deposits): bool = d.state == Collected and d.now >= d.deliveredAt + disputeWindow
pure def sometimesDisputeRefunded(d: Deposits): bool = d.state == Refunded and d.requesterRefunded == d.amount
pure def sometimesDisputeSplit(d: Deposits): bool = d.state == Split and d.checkerPaid > 0
pure def sometimesRevokedAfterAssignment(d: Deposits): bool = d.state == Revoked and d.checker != ""
pure def sometimesExpiredToRequester(d: Deposits): bool = d.state == Expired and d.requesterRefunded == d.amount
pure def sometimesBlockedCheckerWithdraws(d: Deposits): bool = d.state == Collected and d.withdrawn > 0 and d.checkerCredit == 0
pure def sometimesOwedFeeSwept(d: Deposits): bool = d.state == Released and d.swept > 0 and d.feeOwed == 0
```

### Simulation samples cover the roles, the bounds and refused tokens

These input sets bound simulation only.

```quint
pure val byValues = Set("owner", "requester", "checker", "resolver", "stranger", "token")
pure val tokenValues = Set("usdc", "")
pure val feeWalletValues = Set("feeWallet", "contract")
pure val ownerValues = Set("owner", "resolver")
pure val resolverValues = Set("resolver", "owner", "feeWallet")
pure val newOwnerValues = Set("owner2", "resolver", "")
pure val checkIdValues = Set("check-1", "")
pure val amountValues = Set(1000000, 10000000, 500000000, 999999)
pure val shareBpsValues = Set(8000, 8500, 8501)
pure val allowanceValues = Set(0, 10000000, 500000000)
pure val receivedValues = Set(10000000, 9900000)
pure val checkerValues = Set("checker", "requester", "feeWallet", "resolver", "")
pure val reportDigestValues = Set("report-sha", "")
pure val reasonDigestValues = Set("reason-sha", "")
pure val payeeValues = Set("payee", "contract")
pure val whoValues = Set("requester", "checker", "feeWallet")
pure val timestampValues = Set(90000, 200000, 400000, 800000)
pure val eval_witness_sometimesReleased = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("release", "requester"))
pure val eval_witness_sometimesCollectedAfterWindow = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("tick", 400000, "stranger"),
  ("collect", "stranger"))
pure val eval_witness_sometimesDisputeRefunded = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8000, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("dispute", "reason-sha", "requester"),
  ("resolve", true, "resolver"))
pure val eval_witness_sometimesDisputeSplit = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("dispute", "reason-sha", "requester"),
  ("resolve", false, "resolver"))
pure val eval_witness_sometimesRevokedAfterAssignment = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("depositWithPermit", "check-1", 10000000, 8500, true, 0, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("revoke", "requester"))
pure val eval_witness_sometimesExpiredToRequester = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 1000000, 8000, 10000000, 1000000, "requester"),
  ("tick", 200000, "stranger"),
  ("expire", "stranger"))
pure val eval_witness_sometimesBlockedCheckerWithdraws = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("setBlocked", "checker", true, "token"),
  ("tick", 400000, "stranger"),
  ("collect", "stranger"),
  ("withdrawCredit", "payee", "checker"))
pure val eval_witness_sometimesOwedFeeSwept = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("deliver", "report-sha", "checker"),
  ("setBlocked", "feeWallet", true, "token"),
  ("release", "requester"),
  ("setBlocked", "feeWallet", false, "token"),
  ("sweepFees", "stranger"))
pure val eval_witness_canReopen = (
  ("deploy", "usdc", "feeWallet", "owner", "resolver", "owner"),
  ("setDepositsPaused", false, "owner"),
  ("deposit", "check-1", 10000000, 8500, 10000000, 10000000, "requester"),
  ("assignChecker", "checker", "requester"),
  ("tick", 90000, "stranger"),
  ("reopen", "stranger"))
```
