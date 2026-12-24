# Fund your pool

PRD section 6. One page takes a project's owner from no monthly amount to a
vault that holds, and where the vault has locks also locks, the next month
that can count. A sponsor sees the same page with the deposit alone. This
library decides who sees what, which month the money is for, how much is
missing and which step comes next (operator decision, 24 December 2026). It
changes no contract, no fee, no date on which an amount starts and nothing
about what counts as funded: [pool funding](./projections.md) alone says that
a month is funded, and the page says no more than that read does. The
[owner vault](./ownerVault.md), the [vault month locks](./vaultLocks.md) and
the [wallet registration](./walletConsent.md) keep their own rules for every
transaction and signature.

The facts are this month's and next month's amounts, the project's `display`
this month (`poolDisplay`), whether the owner confirmed a wallet on the
project's network, and the recorded vault: whether it has locks (its cached
read carries an open pledged total), whether it was read in a month before
this one (`startedEarlier`), its free funds, its open locked total, and what
is locked for this month (`lockedNow`) and for the month the page aims at
(`lockedTarget`). A project without a vault has empty vault facts.

## Story: Fund a pool one step at a time

> As a project owner, I want one page that always shows the next thing to do
> and how much by when, so that a month counts without my asking anybody.

### The owner sees every step, a sponsor only a deposit into an active project's vault

Whoever may manage the vault gets the whole page, whatever the project's
state. Anybody else may deposit only once the project is active and its vault
is recorded, since a deposit cannot be taken back by the person who sent it.
Otherwise the page takes no money.

```quint
type FundViewer = FundOwner | FundSponsor | FundClosed
pure def viewerOf(mayOwn: bool, active: bool, vaultExists: bool): FundViewer =
  if (mayOwn) FundOwner else if (active and vaultExists) FundSponsor else FundClosed
pure def lawOwnerSeesThePage(mayOwn: bool, active: bool, vaultExists: bool): bool =
  mayOwn iff viewerOf(mayOwn, active, vaultExists) == FundOwner
pure def lawSponsorNeedsAnActiveProjectAndAVault(mayOwn: bool, active: bool, vaultExists: bool): bool =
  viewerOf(mayOwn, active, vaultExists) == FundSponsor implies active and vaultExists
```

### Funding aims at this month only while it can still count, and otherwise at the next one

This month is the target while it has an amount, is not funded, and money or
a lock can still make it count: before there is a vault, in a vault with
locks, and in a vault without locks that was not there before the month
began. A vault without locks that was there earlier is judged by its first
read of the 1st, so nothing sent now makes this month count and the target is
the next month.

```quint
import projections as P from "./projections"
import calendar as C from "../settlement/calendar"
import money as M from "../settlement/money"
type VaultFacts = { exists: bool, locks: bool, startedEarlier: bool, free: M::Amount, openLocked: M::Amount,
  lockedNow: M::Amount, lockedTarget: M::Amount }
type FundFacts = { display: P::PoolDisplay, capNow: M::Amount, capNext: M::Amount, walletConfirmed: bool, vault: VaultFacts }
pure def targetsNow(f: FundFacts): bool =
  M::positiveAmount(f.capNow) and f.display != P::PoolFunded
    and (not(f.vault.exists) or f.vault.locks or not(f.vault.startedEarlier))
pure def targetPeriodOf(f: FundFacts, period: int): int = if (targetsNow(f)) period else C::addPeriods(period, 1)
pure def targetCap(f: FundFacts): M::Amount = if (targetsNow(f)) f.capNow else f.capNext
pure def lawAFundedMonthIsNeverTheTarget(f: FundFacts): bool = f.display == P::PoolFunded implies not(targetsNow(f))
pure def lawAMissedFirstReadAimsAtNextMonth(f: FundFacts): bool =
  (f.vault.exists and not(f.vault.locks) and f.vault.startedEarlier) implies not(targetsNow(f)) and targetCap(f) == f.capNext
pure def lawALockCanStillSaveThisMonth(f: FundFacts): bool =
  (f.vault.exists and f.vault.locks and M::positiveAmount(f.capNow) and f.display != P::PoolFunded) implies targetsNow(f)
```

### The amount to deposit covers what the vault must hold for the month to count

The page asks for 1 or 3 months at the target month's amount (`months`, from
0 through 999, is the count the arithmetic keeps exact). In a vault without
locks a next month counts only if the first read of the 1st also holds this
month's whole amount, so that amount is added. In a vault with locks the
funds already locked for any month stay where they are; the months asked for
are added, less what the target month already has locked, and so is any part
of this month's amount not yet locked. What is missing is that total less the
vault's free funds, which include the locked ones, and never less than
nothing.

```quint
pure def lessOrZero(a: M::Amount, b: M::Amount): M::Amount =
  if (M::compareAmounts(a, b) > 0) M::subtractAmounts(a, b) else M::zero
pure def monthsAt(cap: M::Amount, months: int): M::Amount = if (months <= 0) M::zero else M::multiplySmall(cap, months)
pure def keptForThisMonth(f: FundFacts): M::Amount =
  if (targetsNow(f)) M::zero else if (f.vault.locks) lessOrZero(f.capNow, f.vault.lockedNow) else f.capNow
pure def alreadyLocked(f: FundFacts): M::Amount = if (f.vault.locks) f.vault.openLocked else M::zero
pure def lockedForTarget(f: FundFacts): M::Amount = if (f.vault.locks) f.vault.lockedTarget else M::zero
pure def required(f: FundFacts, months: int): M::Amount =
  M::addAmounts(lessOrZero(M::addAmounts(alreadyLocked(f), monthsAt(targetCap(f), months)), lockedForTarget(f)), keptForThisMonth(f))
pure def missing(f: FundFacts, months: int): M::Amount = lessOrZero(required(f, months), f.vault.free)
pure def validFacts(f: FundFacts): bool = M::validAmount(f.capNow) and M::validAmount(f.capNext) and M::validAmount(f.vault.free)
  and M::validAmount(f.vault.openLocked) and M::validAmount(f.vault.lockedNow) and M::validAmount(f.vault.lockedTarget)
pure def lawACoveredVaultMissesNothing(f: FundFacts, months: int): bool =
  M::compareAmounts(required(f, months), f.vault.free) <= 0 implies missing(f, months) == M::zero
pure def lawTheDepositReachesTheRequiredAmount(f: FundFacts, months: int): bool =
  (validFacts(f) and months >= 0 and months < 1000 and M::compareAmounts(required(f, months), f.vault.free) > 0)
    implies M::equalAmounts(M::addAmounts(missing(f, months), f.vault.free), required(f, months))
pure def lawThisMonthAsksForNoOther(f: FundFacts): bool = targetsNow(f) implies keptForThisMonth(f) == M::zero
pure def lawTheFirstReadAlsoHoldsThisMonth(f: FundFacts): bool =
  (not(targetsNow(f)) and not(f.vault.locks)) implies keptForThisMonth(f) == f.capNow
pure val monthsValues = Set(0, 1, 3)
```

### The page shows the first unfinished step

The step follows from the facts alone, so a reload or another device lands on
the same one. Without an amount for the target month the step is the amount.
Without a vault it is the wallet until one is confirmed, then the vault. A
vault that misses money for one month needs a deposit, and one with locks
then needs the target month locked at its amount. Only then is the page
complete, which says that the month is ready and never that it is funded.

```quint
type FundStep = StepAmount | StepWallet | StepVault | StepDeposit | StepLock | StepComplete
pure def nextStep(f: FundFacts): FundStep =
  if (not(M::positiveAmount(targetCap(f)))) StepAmount
  else if (not(f.vault.exists)) (if (f.walletConfirmed) StepVault else StepWallet)
  else if (M::positiveAmount(missing(f, 1))) StepDeposit
  else if (f.vault.locks and M::compareAmounts(f.vault.lockedTarget, targetCap(f)) < 0) StepLock
  else StepComplete
pure def lawNoMoneyBeforeAVault(f: FundFacts): bool =
  (nextStep(f) == StepDeposit or nextStep(f) == StepLock or nextStep(f) == StepComplete) implies f.vault.exists
pure def lawADepositIsAskedOnlyWhenMoneyIsMissing(f: FundFacts): bool =
  nextStep(f) == StepDeposit implies M::positiveAmount(missing(f, 1))
pure def lawALockIsAskedOnlyOfAVaultWithLocks(f: FundFacts): bool = nextStep(f) == StepLock implies f.vault.locks
pure def lawCompleteMeansCoveredAndLocked(f: FundFacts): bool =
  nextStep(f) == StepComplete implies M::positiveAmount(targetCap(f)) and not(M::positiveAmount(missing(f, 1)))
    and (f.vault.locks implies M::compareAmounts(f.vault.lockedTarget, targetCap(f)) >= 0)
pure val emptyVault: VaultFacts = { exists: true, locks: false, startedEarlier: true, free: M::zero, openLocked: M::zero,
  lockedNow: M::zero, lockedTarget: M::zero }
pure val nextMonthPool: FundFacts = { display: P::PointsOnly, capNow: M::zero, capNext: List(0, 1), walletConfirmed: true, vault: emptyVault }
pure val fValues = Set(
  nextMonthPool,
  { ...nextMonthPool, capNext: M::zero },
  { ...nextMonthPool, walletConfirmed: false, vault: { ...emptyVault, exists: false } },
  { ...nextMonthPool, vault: { ...emptyVault, exists: false } },
  { ...nextMonthPool, vault: { ...emptyVault, free: List(0, 1) } },
  { ...nextMonthPool, vault: { ...emptyVault, locks: true, free: List(0, 1) } },
  { ...nextMonthPool, vault: { ...emptyVault, locks: true, free: List(0, 1), openLocked: List(0, 1), lockedTarget: List(0, 1) } },
  { ...nextMonthPool, capNow: List(200) },
  { ...nextMonthPool, capNow: List(200), vault: { ...emptyVault, startedEarlier: false, free: List(50) } },
  { ...nextMonthPool, capNow: List(200), vault: { ...emptyVault, locks: true, free: List(200) } },
  { ...nextMonthPool, display: P::PoolFunded, capNow: List(0, 1), vault: { ...emptyVault, free: List(738) } },
  { ...nextMonthPool, display: P::PoolFunded, capNow: List(500),
    vault: { ...emptyVault, locks: true, free: List(900), openLocked: List(900), lockedNow: List(500), lockedTarget: List(400) } })
```

### A deadline is midnight UTC on the 1st, told in the viewer's own time

Money for a month that has not begun has to be in the vault, and locked where
the vault has locks, when that month begins at 00:00 UTC on the 1st. The page
writes that instant as a day and hour in the viewer's time zone. While this
month can still count there is no such deadline: funds in a vault without
locks count as soon as they arrive, and a vault with locks needs this month
locked. An owner whose money is in, but whose next month cannot be locked
before it begins, is told when to come back. The month named is always the
target, this month or the one right after it.

```quint
pure def lawTheTargetIsThisMonthOrTheNext(f: FundFacts, period: int): bool =
  targetPeriodOf(f, period) == period or targetPeriodOf(f, period) == C::addPeriods(period, 1)
pure def lawAMonthWithADeadlineIsTheNext(f: FundFacts, period: int): bool =
  not(targetsNow(f)) implies targetPeriodOf(f, period) == C::addPeriods(period, 1)
pure val periodValues = Set(202612, 202701)
```
