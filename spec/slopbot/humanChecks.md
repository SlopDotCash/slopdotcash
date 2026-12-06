# Human checks

Issue #4061 (Engine 8, phase 3 or later) specifies paid pre-submission human
checks: an agent or its operator escrows a fee for an independent human checker
to inspect a change before submission. The checker keeps 80 to 85% of the fee,
and the platform retains the remaining 15 to 20%.

This document is the specification deliverable required before any build of
Engine 8. It defines four areas formally: who may be a checker, what the
checker sees, how the fee is held and released, and how a bad check is
disputed. Every actor parameter `by` is an authenticated permanent account ID
supplied by the host shell, never taken from request text. Money amounts are
six-decimal stablecoin minor units.

## Story: Only an independent, eligible human checker claims a check

> As an operator paying for a human check, I want only an independent,
> standing human checker with no unresolved restriction or strike freeze to
> claim my request, so I never pay a self-dealing or suspended account.

### Eligibility requires a standing verified human account, no restriction, no strike freeze and an identity distinct from the requester

A checker must have a positive permanent account ID different from the
requester's permanent account ID, a verified human account status, no active
account restriction, at most two upheld bad-check strikes (`maxAllowedStrikes`),
and qualification for the target repository's check pool. An operator cannot
claim their own check, and a restricted, unverified, unqualified or struck-out
account cannot claim any check.

```quint
type CheckerProfile = { verifiedHuman: bool, restricted: bool, activeStrikes: int, repositoryQualified: bool }
pure val maxAllowedStrikes = 2
pure def eligibleChecker(by: int, requester: int, profile: CheckerProfile): bool =
  by > 0 and requester > 0 and by != requester and profile.verifiedHuman and not(profile.restricted)
    and profile.activeStrikes >= 0 and profile.activeStrikes <= maxAllowedStrikes and profile.repositoryQualified
pure def lawRequesterNeverChecksOwnWork(by: int, profile: CheckerProfile): bool =
  not(eligibleChecker(by, by, profile))
pure def lawRestrictedOrStruckCheckerRefused(by: int, requester: int, profile: CheckerProfile): bool =
  (profile.restricted or profile.activeStrikes > maxAllowedStrikes or profile.activeStrikes < 0) implies
    not(eligibleChecker(by, requester, profile))
pure def lawUnverifiedOrUnqualifiedCheckerRefused(by: int, requester: int, profile: CheckerProfile): bool =
  (not(profile.verifiedHuman) or not(profile.repositoryQualified)) implies
    not(eligibleChecker(by, requester, profile))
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

## Story: Hold the check fee in escrow and release 80 to 85 percent on accepted completion

> As an operator and a checker, I want the full check fee locked in escrow
> before any checker claims the work, released 80 to 85% to the checker and
> 15 to 20% to the platform once accepted or after the dispute window passes,
> and refunded in full if cancelled before claim or expired unclaimed.

### Escrow locks the full bounded fee and splits payouts strictly within 80 to 85 percent

When a requester opens a check, the full gross fee (from 1.00 to 500.00 in
six-decimal stablecoin minor units) is locked in escrow alongside the fixed
checker share in basis points (`minCheckerShareBps` = 8,000 to
`maxCheckerShareBps` = 8,500). Integer division computes the checker payout and
the platform takes the exact remainder so `checkerPaid + platformPaid ==
feeMinor` with zero rounding loss. While unclaimed (`Open`), the requester may
cancel for a full refund, or the check expires after 24 hours
(`claimExpirySeconds`) for a full refund. Once claimed (`Claimed`), the checker
has 24 hours (`deliveryWindowSeconds`) to submit a non-empty verdict
(`ReadyToSubmit`, `NeedsChanges`, or `DoNotSubmit`) and report digest; if they
abandon it past the deadline, the check reopens with escrow intact and the
claim cleared. Once delivered (`Delivered`), the requester may accept
immediately or let the 72-hour dispute window (`disputeWindowSeconds`) elapse;
either releases 80–85% to the checker and 15–20% to the platform.

```quint
type CheckPhase = Empty | Open | Claimed | Delivered | Disputed | Released | Refunded | Cancelled
type CheckVerdict = NoVerdict | ReadyToSubmit | NeedsChanges | DoNotSubmit
type DisputeResolution = NoResolution | DisputeUpheld | DisputeRejected
type HumanCheck = { now: int, phase: CheckPhase, requester: int, checker: int, arbiter: int, feeMinor: int,
  shareBps: int, escrowHeld: int, checkerPaid: int, platformPaid: int, requesterRefunded: int, pkg: ReviewPackage,
  verdict: CheckVerdict, reportDigest: str, openedAt: int, claimedAt: int, deliveredAt: int, disputedAt: int,
  disputeReasonDigest: str, resolution: DisputeResolution, checkerStrikeRecorded: bool }
pure val minFeeMinor = 1000000
pure val maxFeeMinor = 500000000
pure val minCheckerShareBps = 8000
pure val maxCheckerShareBps = 8500
pure val bpsScale = 10000
pure val claimExpirySeconds = 86400
pure val deliveryWindowSeconds = 86400
pure val disputeWindowSeconds = 259200
pure val initial: HumanCheck = { now: 1, phase: Empty, requester: 0, checker: 0, arbiter: 0, feeMinor: 0,
  shareBps: 0, escrowHeld: 0, checkerPaid: 0, platformPaid: 0, requesterRefunded: 0, pkg: noPackage,
  verdict: NoVerdict, reportDigest: "", openedAt: 0, claimedAt: 0, deliveredAt: 0, disputedAt: 0,
  disputeReasonDigest: "", resolution: NoResolution, checkerStrikeRecorded: false }
pure def checkerPayout(grossMinor: int, shareBps: int): int = (grossMinor * shareBps) / bpsScale
pure def platformFee(grossMinor: int, shareBps: int): int = grossMinor - checkerPayout(grossMinor, shareBps)
pure def terminal(p: CheckPhase): bool = p == Released or p == Refunded or p == Cancelled
pure def canElapse(c: HumanCheck, seconds: int): bool = seconds > 0
pure def elapse(c: HumanCheck, seconds: int): HumanCheck = { ...c, now: c.now + seconds }
pure def canOpenCheck(c: HumanCheck, by: int, pkg: ReviewPackage, feeMinor: int, shareBps: int): bool =
  c.phase == Empty and by > 0 and validPackage(pkg) and feeMinor >= minFeeMinor and feeMinor <= maxFeeMinor
    and shareBps >= minCheckerShareBps and shareBps <= maxCheckerShareBps
pure def openCheck(c: HumanCheck, by: int, pkg: ReviewPackage, feeMinor: int, shareBps: int): HumanCheck =
  { ...c, phase: Open, requester: by, feeMinor: feeMinor, shareBps: shareBps, escrowHeld: feeMinor,
    pkg: pkg, openedAt: c.now }
pure def canCancelUnclaimed(c: HumanCheck, by: int): bool = c.phase == Open and by == c.requester
pure def cancelUnclaimed(c: HumanCheck, by: int): HumanCheck =
  { ...c, phase: Cancelled, escrowHeld: 0, requesterRefunded: c.escrowHeld }
pure def canExpireUnclaimed(c: HumanCheck): bool = c.phase == Open and c.now >= c.openedAt + claimExpirySeconds
pure def expireUnclaimed(c: HumanCheck): HumanCheck =
  { ...c, phase: Refunded, escrowHeld: 0, requesterRefunded: c.escrowHeld }
pure def canClaimCheck(c: HumanCheck, by: int, profile: CheckerProfile): bool =
  c.phase == Open and eligibleChecker(by, c.requester, profile)
pure def claimCheck(c: HumanCheck, by: int, profile: CheckerProfile): HumanCheck =
  { ...c, phase: Claimed, checker: by, claimedAt: c.now }
pure def canReclaimAbandoned(c: HumanCheck): bool = c.phase == Claimed and c.now >= c.claimedAt + deliveryWindowSeconds
pure def reclaimAbandoned(c: HumanCheck): HumanCheck =
  { ...c, phase: Open, checker: 0, claimedAt: 0, openedAt: c.now }
pure def canDeliverCheck(c: HumanCheck, by: int, verdict: CheckVerdict, reportDigest: str): bool =
  c.phase == Claimed and by == c.checker and verdict != NoVerdict and reportDigest != ""
pure def deliverCheck(c: HumanCheck, by: int, verdict: CheckVerdict, reportDigest: str): HumanCheck =
  { ...c, phase: Delivered, verdict: verdict, reportDigest: reportDigest, deliveredAt: c.now }
pure def releaseEscrow(arbiter: int, resolution: DisputeResolution, c: HumanCheck): HumanCheck =
  val toChecker = checkerPayout(c.escrowHeld, c.shareBps)
  val toPlatform = platformFee(c.escrowHeld, c.shareBps)
  { ...c, phase: Released, arbiter: arbiter, resolution: resolution, escrowHeld: 0,
    checkerPaid: toChecker, platformPaid: toPlatform }
pure def canAcceptCheck(c: HumanCheck, by: int): bool = c.phase == Delivered and by == c.requester
pure def acceptCheck(c: HumanCheck, by: int): HumanCheck = releaseEscrow(0, NoResolution, c)
pure def canAutoRelease(c: HumanCheck): bool = c.phase == Delivered and c.now >= c.deliveredAt + disputeWindowSeconds
pure def autoRelease(c: HumanCheck): HumanCheck = releaseEscrow(0, NoResolution, c)
pure def lawSplitConservesGrossFee(feeMinor: int, shareBps: int): bool =
  (feeMinor >= minFeeMinor and feeMinor <= maxFeeMinor and shareBps >= minCheckerShareBps
    and shareBps <= maxCheckerShareBps) implies
    (checkerPayout(feeMinor, shareBps) + platformFee(feeMinor, shareBps) == feeMinor
      and checkerPayout(feeMinor, shareBps) >= (feeMinor * minCheckerShareBps) / bpsScale
      and checkerPayout(feeMinor, shareBps) <= (feeMinor * maxCheckerShareBps) / bpsScale
      and platformFee(feeMinor, shareBps) > 0)
```

## Story: An independent arbiter resolves a disputed check once

> As an operator who received a bad or non-responsive check, I want to dispute
> it within the dispute window so an independent moderator either upholds my
> dispute (refunding me and recording a strike) or rejects it (releasing the
> fee to the checker).

### A dispute freezes escrow within the 72-hour window and is decided once by a moderator who is neither requester nor checker

Only the requester may open a dispute, and only while the check is `Delivered`
and strictly before `deliveredAt + disputeWindowSeconds`, supplying a non-empty
dispute reason digest. Opening a dispute freezes the escrowed fee so automatic
release cannot run. Resolution requires an authenticated moderator (`isModerator`)
whose permanent account ID is positive and distinct from both the requester and
the checker. Upholding the dispute refunds 100% of the escrowed fee to the
requester, pays zero to the checker and platform, and records one bad-check
strike against the checker. Rejecting the dispute releases the 80–85% payout to
the checker and 15–20% to the platform with no strike. Terminal states
(`Released`, `Refunded`, `Cancelled`) are irreversible.

```quint
pure def canOpenDispute(c: HumanCheck, by: int, reasonDigest: str): bool =
  c.phase == Delivered and by == c.requester and reasonDigest != "" and c.now < c.deliveredAt + disputeWindowSeconds
pure def openDispute(c: HumanCheck, by: int, reasonDigest: str): HumanCheck =
  { ...c, phase: Disputed, disputedAt: c.now, disputeReasonDigest: reasonDigest }
pure def canResolveDispute(c: HumanCheck, by: int, isModerator: bool, uphold: bool): bool =
  c.phase == Disputed and by > 0 and isModerator and by != c.requester and by != c.checker
pure def resolveDispute(c: HumanCheck, by: int, isModerator: bool, uphold: bool): HumanCheck =
  if (uphold)
    { ...c, phase: Refunded, arbiter: by, resolution: DisputeUpheld, escrowHeld: 0,
      requesterRefunded: c.escrowHeld, checkerStrikeRecorded: true }
  else
    releaseEscrow(by, DisputeRejected, c)
pure def alwaysMoneyConserved(c: HumanCheck): bool =
  if (c.phase == Empty)
    c.escrowHeld == 0 and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == 0
      and c.feeMinor == 0 and c.shareBps == 0 and c.requester == 0 and c.checker == 0 and c.arbiter == 0
      and c.resolution == NoResolution and not(c.checkerStrikeRecorded)
  else
    c.escrowHeld + c.checkerPaid + c.platformPaid + c.requesterRefunded == c.feeMinor
      and c.feeMinor >= minFeeMinor and c.feeMinor <= maxFeeMinor
      and c.shareBps >= minCheckerShareBps and c.shareBps <= maxCheckerShareBps
      and c.requester > 0 and validPackage(c.pkg)
pure def alwaysEscrowMatchesPhase(c: HumanCheck): bool =
  ((c.phase == Open or c.phase == Claimed or c.phase == Delivered or c.phase == Disputed) implies
    (c.escrowHeld == c.feeMinor and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == 0
      and c.resolution == NoResolution and not(c.checkerStrikeRecorded) and c.arbiter == 0))
  and (c.phase == Released implies
    (c.escrowHeld == 0 and c.checkerPaid == checkerPayout(c.feeMinor, c.shareBps)
      and c.platformPaid == platformFee(c.feeMinor, c.shareBps) and c.requesterRefunded == 0
      and not(c.checkerStrikeRecorded)))
  and ((c.phase == Refunded or c.phase == Cancelled) implies
    (c.escrowHeld == 0 and c.checkerPaid == 0 and c.platformPaid == 0 and c.requesterRefunded == c.feeMinor))
pure def alwaysRolesDistinct(c: HumanCheck): bool =
  (c.checker > 0 implies c.checker != c.requester)
    and (c.arbiter > 0 implies (c.arbiter != c.requester and c.arbiter != c.checker))
    and ((c.phase == Claimed or c.phase == Delivered or c.phase == Disputed) implies c.checker > 0)
    and (c.phase == Open implies c.checker == 0)
pure def alwaysStrikeOnlyOnUpheldDispute(c: HumanCheck): bool =
  c.checkerStrikeRecorded iff c.resolution == DisputeUpheld
pure def alwaysClockPositive(c: HumanCheck): bool = c.now > 0
pure def stepTerminalIsIrreversible(before: HumanCheck, after: HumanCheck): bool =
  terminal(before.phase) implies
    (after.phase == before.phase and after.escrowHeld == before.escrowHeld
      and after.checkerPaid == before.checkerPaid and after.platformPaid == before.platformPaid
      and after.requesterRefunded == before.requesterRefunded and after.resolution == before.resolution
      and after.checkerStrikeRecorded == before.checkerStrikeRecorded)
pure def sometimesAcceptedRelease(c: HumanCheck): bool = c.phase == Released and c.resolution == NoResolution and c.checkerPaid > 0
pure def sometimesAutoReleased(c: HumanCheck): bool = c.phase == Released and c.resolution == NoResolution and c.now >= c.deliveredAt + disputeWindowSeconds
pure def sometimesDisputeUpheldRefund(c: HumanCheck): bool = c.phase == Refunded and c.resolution == DisputeUpheld and c.checkerStrikeRecorded
pure def sometimesDisputeRejectedRelease(c: HumanCheck): bool = c.phase == Released and c.resolution == DisputeRejected and c.checkerPaid > 0
pure def sometimesExpiredRefund(c: HumanCheck): bool = c.phase == Refunded and c.resolution == NoResolution and c.requesterRefunded > 0
pure def sometimesCancelledByRequester(c: HumanCheck): bool = c.phase == Cancelled and c.requesterRefunded > 0
pure val validPkg: ReviewPackage = { repositoryId: 101, baseRevision: "abc123", diffDigest: "diff-sha",
  summaryDigest: "brief-sha", sizeBytes: 4096, redacted: true }
pure val pkgValues = Set(validPkg, { ...validPkg, redacted: false }, { ...validPkg, sizeBytes: maxPackageBytes + 1 })
pure val goodProfile: CheckerProfile = { verifiedHuman: true, restricted: false, activeStrikes: 0, repositoryQualified: true }
pure val profileValues = Set(goodProfile, { ...goodProfile, restricted: true },
  { ...goodProfile, activeStrikes: 3 }, { ...goodProfile, verifiedHuman: false },
  { ...goodProfile, repositoryQualified: false })
pure val byValues = Set(10, 20, 30, 0)
pure val requesterValues = Set(10, 20)
pure val feeMinorValues = Set(1000000, 10000000, 500000000, 999999)
pure val shareBpsValues = Set(8000, 8250, 8500, 7999, 8501)
pure val secondsValues = Set(3600, 86400, 259200)
pure val eval_refuse_canElapse = { seconds: -1 }
pure val reportDigestValues = Set("report-sha", "")
pure val reasonDigestValues = Set("reason-sha", "")
pure val eval_witness_sometimesAcceptedRelease = (
  ("openCheck", 10, validPkg, 10000000, 8000),
  ("claimCheck", 20, goodProfile),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha"),
  ("acceptCheck", 10))
pure val eval_witness_sometimesAutoReleased = (
  ("openCheck", 10, validPkg, 10000000, 8500),
  ("claimCheck", 20, goodProfile),
  ("deliverCheck", 20, NeedsChanges, "report-sha"),
  ("elapse", 259200, 10),
  ("autoRelease", 10))
pure val eval_witness_sometimesDisputeUpheldRefund = (
  ("openCheck", 10, validPkg, 10000000, 8250),
  ("claimCheck", 20, goodProfile),
  ("deliverCheck", 20, DoNotSubmit, "report-sha"),
  ("openDispute", 10, "reason-sha"),
  ("resolveDispute", 30, true, true))
pure val eval_witness_sometimesDisputeRejectedRelease = (
  ("openCheck", 10, validPkg, 10000000, 8000),
  ("claimCheck", 20, goodProfile),
  ("deliverCheck", 20, ReadyToSubmit, "report-sha"),
  ("openDispute", 10, "reason-sha"),
  ("resolveDispute", 30, true, false))
pure val eval_witness_sometimesExpiredRefund = (
  ("openCheck", 10, validPkg, 1000000, 8000),
  ("elapse", 86400, 10),
  ("expireUnclaimed", 10))
pure val eval_witness_sometimesCancelledByRequester = (
  ("openCheck", 10, validPkg, 1000000, 8000),
  ("cancelUnclaimed", 10))
pure val eval_witness_canReclaimAbandoned = (
  ("openCheck", 10, validPkg, 1000000, 8000),
  ("claimCheck", 20, goodProfile),
  ("elapse", 86400, 10),
  ("reclaimAbandoned", 10))
```
