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

The facts are the amount and the locked amount of this month and of each of
the three after it (`months`), the project's `display` this month
(`poolDisplay`), last month's amount while it is still unpaid (`priorOwed`,
which is the pool funding read's `priorAmount` while `priorPending` and zero
after that), whether the owner confirmed a wallet on the project's network,
and the recorded vault: whether it has locks (its cached read carries an open
pledged total), whether it was read in a month before this one
(`startedEarlier`), its free funds and its open locked total. A project
without a vault has empty vault facts. A vault that cannot be read is not an
empty one: while a recorded vault's reading is loading, stale, failed or
missing there are no facts at all, and the page asks for nothing. While the
page reads the pool again it keeps the last current reading, so a form in use
stays where it is. A vault recorded a moment ago has no reading yet: the page
says that it is reading the new vault's balance.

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

### Only a project with a monthly pool of its own and at most one paying vault is guided

A project that only pays security reports, or only takes part in somebody
else's prize, has no monthly pool to fund here, and the page says so. One
page cannot tell which of several recorded paying vaults the money is for, so
such a project is sent to its settings. A paused project is guided like an
active one: its owner is told that it is not listed yet and may go on.

```quint
type PoolKind = OwnMonthlyPool | OnlyBounties | OutsidePrize
type Guidance = Guided | NoMonthlyPool | SeveralVaults
pure def guidanceOf(kind: PoolKind, payingVaults: int): Guidance =
  if (kind != OwnMonthlyPool) NoMonthlyPool else if (payingVaults > 1) SeveralVaults else Guided
pure def lawOnlyAnOwnPoolIsGuided(kind: PoolKind, payingVaults: int): bool =
  guidanceOf(kind, payingVaults) == Guided iff kind == OwnMonthlyPool and payingVaults <= 1
pure val kindValues = Set(OwnMonthlyPool, OnlyBounties, OutsidePrize)
pure val payingVaultsValues = Set(0, 1, 2)
```

### Saving the amount changes the reward alone

The amount step publishes a revision of the project in which only the monthly
amount, its token and its network can differ from the saved one. USDC on Base
is chosen for a project that has no reward yet. Once a vault is recorded, or
money is committed, the token and the network stay as they are. The amount
starts when a settings change would start it, and the step names that month.
While a vault creation is still being checked the amount cannot be changed,
because the vault was created for the amount the owner reviewed.

```quint
type AmountSetting = MonthlyAmountSetting | RewardTokenSetting | RewardNetworkSetting | AnyOtherSetting
pure def amountStepSets(setting: AmountSetting, assetFixed: bool, creationSaved: bool): bool =
  not(creationSaved) and match setting {
    | MonthlyAmountSetting => true
    | RewardTokenSetting => not(assetFixed)
    | RewardNetworkSetting => not(assetFixed)
    | AnyOtherSetting => false
  }
pure def lawNothingBesidesTheRewardChanges(assetFixed: bool, creationSaved: bool): bool =
  not(amountStepSets(AnyOtherSetting, assetFixed, creationSaved))
pure def lawAFundedTokenStays(creationSaved: bool): bool =
  not(amountStepSets(RewardTokenSetting, true, creationSaved)) and not(amountStepSets(RewardNetworkSetting, true, creationSaved))
pure def lawAPendingVaultKeepsItsAmount(setting: AmountSetting, assetFixed: bool): bool = not(amountStepSets(setting, assetFixed, true))
pure val settingValues = Set(MonthlyAmountSetting, RewardTokenSetting, RewardNetworkSetting, AnyOtherSetting)
pure val assetFixedValues = Set(true, false)
pure val creationSavedValues = Set(true, false)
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
type FundMonth = { cap: M::Amount, locked: M::Amount }
type VaultFacts = { exists: bool, locks: bool, startedEarlier: bool, free: M::Amount, openLocked: M::Amount }
type FundFacts = { display: P::PoolDisplay, months: List[FundMonth], priorOwed: M::Amount, walletConfirmed: bool, vault: VaultFacts }
pure val noMonth: FundMonth = { cap: M::zero, locked: M::zero }
pure def monthAt(f: FundFacts, index: int): FundMonth = f.months.nthOr(index, noMonth)
pure def targetsNow(f: FundFacts): bool =
  M::positiveAmount(monthAt(f, 0).cap) and f.display != P::PoolFunded
    and (not(f.vault.exists) or f.vault.locks or not(f.vault.startedEarlier))
pure def targetPeriodOf(f: FundFacts, period: int): int = if (targetsNow(f)) period else C::addPeriods(period, 1)
pure def targetIndex(f: FundFacts): int = if (targetsNow(f)) 0 else 1
pure def targetCap(f: FundFacts): M::Amount = monthAt(f, targetIndex(f)).cap
pure def lawAFundedMonthIsNeverTheTarget(f: FundFacts): bool = f.display == P::PoolFunded implies not(targetsNow(f))
pure def lawAMissedFirstReadAimsAtNextMonth(f: FundFacts): bool =
  (f.vault.exists and not(f.vault.locks) and f.vault.startedEarlier) implies not(targetsNow(f)) and targetCap(f) == monthAt(f, 1).cap
pure def lawALockCanStillSaveThisMonth(f: FundFacts): bool =
  (f.vault.exists and f.vault.locks and M::positiveAmount(monthAt(f, 0).cap) and f.display != P::PoolFunded) implies targetsNow(f)
```

### The amount to deposit covers what the vault must hold for the month to count

The page asks for 1 to 3 months (`count`) from the target month on, each at
its own amount, so a month without an amount asks for nothing. In a vault
with locks a month asks only for the part of its amount not yet locked, one
month's lock covers no other month, and the funds already locked for any
month stay where they are. While the target is the next month, this month
keeps its money too: in a vault without locks its whole amount, because the
first read of the 1st must hold both, and in a vault with locks the part of
its amount not yet locked. A vault without locks also keeps last month's
amount while it is unpaid: until last month's cutoff the free funds still
hold the money that is about to be reserved for its payout, so counting it
for a coming month would leave that month short. What is missing is the total
less the vault's free funds, which include the locked ones, and never less
than nothing.

```quint
pure def lessOrZero(a: M::Amount, b: M::Amount): M::Amount =
  if (M::compareAmounts(a, b) > 0) M::subtractAmounts(a, b) else M::zero
pure def unlockedPart(m: FundMonth, locks: bool): M::Amount = if (locks) lessOrZero(m.cap, m.locked) else m.cap
pure def askedFor(f: FundFacts, count: int, offset: int): M::Amount =
  if (offset < count) unlockedPart(monthAt(f, targetIndex(f) + offset), f.vault.locks) else M::zero
pure def monthsAsked(f: FundFacts, count: int): M::Amount =
  M::addAmounts(M::addAmounts(askedFor(f, count, 0), askedFor(f, count, 1)), askedFor(f, count, 2))
pure def keptForThisMonth(f: FundFacts): M::Amount = if (targetsNow(f)) M::zero else unlockedPart(monthAt(f, 0), f.vault.locks)
pure def keptBesides(f: FundFacts): M::Amount = if (f.vault.locks) f.vault.openLocked else f.priorOwed
pure def required(f: FundFacts, count: int): M::Amount =
  M::addAmounts(M::addAmounts(monthsAsked(f, count), keptForThisMonth(f)), keptBesides(f))
pure def missing(f: FundFacts, count: int): M::Amount = lessOrZero(required(f, count), f.vault.free)
pure def validMonth(m: FundMonth): bool = M::validAmount(m.cap) and M::validAmount(m.locked)
pure def validFacts(f: FundFacts): bool = validMonth(monthAt(f, 0)) and validMonth(monthAt(f, 1)) and validMonth(monthAt(f, 2))
  and validMonth(monthAt(f, 3)) and M::validAmount(f.priorOwed) and M::validAmount(f.vault.free) and M::validAmount(f.vault.openLocked)
pure def lawACoveredVaultMissesNothing(f: FundFacts, count: int): bool =
  M::compareAmounts(required(f, count), f.vault.free) <= 0 implies missing(f, count) == M::zero
pure def lawTheDepositReachesTheRequiredAmount(f: FundFacts, count: int): bool =
  (validFacts(f) and count >= 1 and count <= 3 and M::compareAmounts(required(f, count), f.vault.free) > 0)
    implies M::equalAmounts(M::addAmounts(missing(f, count), f.vault.free), required(f, count))
pure def lawLastMonthsUnpaidAmountIsKept(f: FundFacts, count: int): bool =
  (validFacts(f) and count >= 1 and count <= 3 and not(f.vault.locks)) implies M::compareAmounts(required(f, count), f.priorOwed) >= 0
pure def lawLockedFundsAreKept(f: FundFacts, count: int): bool =
  (validFacts(f) and count >= 1 and count <= 3 and f.vault.locks) implies M::compareAmounts(required(f, count), f.vault.openLocked) >= 0
pure def lawALockedMonthAsksNothing(m: FundMonth): bool =
  M::compareAmounts(m.cap, m.locked) <= 0 implies unlockedPart(m, true) == M::zero
pure def lawThisMonthAsksForNoOther(f: FundFacts): bool = targetsNow(f) implies keptForThisMonth(f) == M::zero
pure def lawTheFirstReadAlsoHoldsThisMonth(f: FundFacts): bool =
  (not(targetsNow(f)) and not(f.vault.locks)) implies keptForThisMonth(f) == monthAt(f, 0).cap
pure val countValues = Set(1, 2, 3)
pure val mValues = Set(noMonth, { cap: List(500), locked: List(0) }, { cap: List(500), locked: List(400) }, { cap: List(500), locked: List(900) })
```

### The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed

A deposit cannot be taken back, so the form says which amount it holds. The
page hands it its suggestions, such as "1 month" and "3 months", each with the
amount that is missing. The form shows the first one filled in and offers the
others and "Another amount" beside it. The amount stays a plain field: typing
in it chooses "Another amount". When the page reads the pool again a suggested
amount follows the new value. An amount the person typed does not, and
neither does a reviewed one while its review is open or its approval or
deposit is still pending, so the wallet is asked for what was reviewed. A
finished approval opens the review of a deposit of the same amount, unless
the person changed it meanwhile. Changing the choice or the amount closes the
review. Each approval sent opens at most one such review: a second result of
the same approval opens nothing and brings no amount back. A finished
transfer leaves the amount empty, so a deposit just made is not suggested
again: the form stays empty until the person picks or types an amount, or
the page suggests other amounts. A suggestion fills in a deposit only, never a
withdrawal. Without suggestions the form is the ordinary one with an empty
amount. The deposit form of a vault whose creation is not final behaves the
same.

The form is also already connected to the wallet the person connected
elsewhere on the page, when that wallet still shares its account. Finding out
opens nothing in the wallet and asks for no signature. If the wallet does not
share one, the form keeps its connect buttons.

```quint
type DepositChoice = DepositUntouched | DepositSuggested | DepositTyped | DepositFinished
type AmountSource = FromSuggestion | FromPerson | FromReview | FromNobody
pure def amountSource(choice: DepositChoice, reviewHeld: bool): AmountSource =
  if (reviewHeld) FromReview else if (choice == DepositTyped) FromPerson
    else if (choice == DepositFinished) FromNobody else FromSuggestion
pure def lawATypedAmountIsNeverReplaced(reviewHeld: bool): bool = amountSource(DepositTyped, reviewHeld) != FromSuggestion
pure def lawAReviewedAmountStays(choice: DepositChoice): bool = amountSource(choice, true) == FromReview
pure def lawOnlyAnOpenReviewStopsASuggestion(choice: DepositChoice): bool =
  (choice == DepositUntouched or choice == DepositSuggested) implies amountSource(choice, false) == FromSuggestion
pure def lawAFinishedDepositIsNotSuggestedAgain(reviewHeld: bool): bool = amountSource(DepositFinished, reviewHeld) != FromSuggestion
pure val choiceValues = Set(DepositUntouched, DepositSuggested, DepositTyped, DepositFinished)
pure val reviewHeldValues = Set(true, false)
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
  else if (f.vault.locks and M::compareAmounts(monthAt(f, targetIndex(f)).locked, targetCap(f)) < 0) StepLock
  else StepComplete
pure def lawNoMoneyBeforeAVault(f: FundFacts): bool =
  (nextStep(f) == StepDeposit or nextStep(f) == StepLock or nextStep(f) == StepComplete) implies f.vault.exists
pure def lawADepositIsAskedOnlyWhenMoneyIsMissing(f: FundFacts): bool =
  nextStep(f) == StepDeposit implies M::positiveAmount(missing(f, 1))
pure def lawALockIsAskedOnlyOfAVaultWithLocks(f: FundFacts): bool = nextStep(f) == StepLock implies f.vault.locks
pure def lawCompleteMeansCoveredAndLocked(f: FundFacts): bool =
  nextStep(f) == StepComplete implies M::positiveAmount(targetCap(f)) and not(M::positiveAmount(missing(f, 1)))
    and (f.vault.locks implies M::compareAmounts(monthAt(f, targetIndex(f)).locked, targetCap(f)) >= 0)
pure val emptyVault: VaultFacts = { exists: true, locks: false, startedEarlier: true, free: M::zero, openLocked: M::zero }
pure val fullMonth: FundMonth = { cap: List(0, 1), locked: M::zero }
pure val lockedMonth: FundMonth = { cap: List(0, 1), locked: List(0, 1) }
pure val nextMonthPool: FundFacts = { display: P::PointsOnly, months: List(noMonth, fullMonth, fullMonth, fullMonth), priorOwed: M::zero,
  walletConfirmed: true, vault: emptyVault }
pure val runningPool: FundFacts = { ...nextMonthPool, display: P::PoolFunded, months: List(fullMonth, fullMonth, fullMonth, fullMonth) }
pure val startingPool: FundFacts = { ...nextMonthPool, months: List({ cap: List(200), locked: M::zero }, fullMonth, fullMonth, fullMonth) }
pure val fValues = Set(
  nextMonthPool,
  { ...nextMonthPool, months: List(noMonth, noMonth, noMonth, noMonth) },
  { ...nextMonthPool, months: List(noMonth, fullMonth, noMonth, noMonth) },
  { ...nextMonthPool, walletConfirmed: false, vault: { ...emptyVault, exists: false } },
  { ...nextMonthPool, vault: { ...emptyVault, exists: false } },
  { ...nextMonthPool, vault: { ...emptyVault, free: List(0, 1) } },
  { ...nextMonthPool, vault: { ...emptyVault, locks: true, free: List(0, 1) } },
  { ...nextMonthPool, months: List(noMonth, lockedMonth, fullMonth, fullMonth), vault: { ...emptyVault, locks: true, free: List(0, 1), openLocked: List(0, 1) } },
  startingPool,
  { ...startingPool, vault: { ...emptyVault, startedEarlier: false, free: List(50) } },
  { ...startingPool, vault: { ...emptyVault, locks: true, free: List(200) } },
  { ...runningPool, vault: { ...emptyVault, free: List(738) } },
  { ...runningPool, priorOwed: List(0, 1), vault: { ...emptyVault, free: List(0, 2) } },
  { ...runningPool, priorOwed: List(0, 1), vault: { ...emptyVault, free: List(0, 3) } },
  { ...runningPool, months: List(lockedMonth, lockedMonth, lockedMonth, lockedMonth), vault: { ...emptyVault, locks: true, free: List(0, 4), openLocked: List(0, 4) } })
```

### A vault creation stops before the wallet opens when the wallet cannot pay the network fee

Creating the vault costs a network fee in the network's own coin. When the
wallet's balance of it is below the estimated fee, the page says which coin
is missing and the wallet is not asked. A balance or an estimate that cannot
be read stops nothing: the wallet then decides.

```quint
pure def feeStops(read: bool, balance: M::Amount, fee: M::Amount): bool = read and M::compareAmounts(balance, fee) < 0
pure def lawAnUnreadBalanceStopsNothing(balance: M::Amount, fee: M::Amount): bool = not(feeStops(false, balance, fee))
pure def lawAWalletThatCanPayIsAsked(read: bool, balance: M::Amount, fee: M::Amount): bool =
  M::compareAmounts(balance, fee) >= 0 implies not(feeStops(read, balance, fee))
pure val readValues = Set(true, false)
pure val balanceValues = Set(M::zero, List(400), List(0, 1))
pure val feeValues = Set(List(1), List(500))
```

### A saved deposit request keeps its form open whatever the step

The page opens the form of the first unfinished step and no other. A request
that a wallet was asked for is an exception: until its result is settled the
deposit form stays open beside the current step, says that the deposit was
sent and need not be sent again, and offers no new deposit. It never moves
the step back or forward, since the step follows from the facts.

```quint
pure def opensForm(f: FundFacts, asked: FundStep, depositSaved: bool): bool =
  asked == nextStep(f) or (asked == StepDeposit and depositSaved and f.vault.exists)
pure def lawTheFirstUnfinishedStepIsOpen(f: FundFacts, depositSaved: bool): bool = opensForm(f, nextStep(f), depositSaved)
pure def lawOnlyASavedDepositOpensAnother(f: FundFacts, asked: FundStep, depositSaved: bool): bool =
  (opensForm(f, asked, depositSaved) and asked != nextStep(f)) implies asked == StepDeposit and depositSaved
pure val askedValues = Set(StepAmount, StepWallet, StepVault, StepDeposit, StepLock, StepComplete)
pure val depositSavedValues = Set(true, false)
```

### A month is called ready when nothing is missing, and funded only when pool funding says so

A complete page says that the target month is ready, and in a vault without
locks that withdrawing before the month begins would undo it. It says that
this month is funded only while the pool funding read says so, and says it of
no other month.

```quint
pure def saysReady(f: FundFacts): bool = nextStep(f) == StepComplete
pure def saysFunded(f: FundFacts): bool = f.display == P::PoolFunded
pure def lawFundedIsThePoolReadsWord(f: FundFacts): bool = saysFunded(f) iff f.display == P::PoolFunded
pure def lawAReadyMonthIsNotTheFundedOne(f: FundFacts): bool = (saysReady(f) and saysFunded(f)) implies not(targetsNow(f))
```

### A deadline is midnight UTC on the 1st, told in the viewer's own time

Money for a month that has not begun has to be in the vault, and locked where
the vault has locks, when that month begins at 00:00 UTC on the 1st. The page
writes that instant as a day and hour in the viewer's time zone. While this
month can still count there is no such deadline: in a vault without locks it
counts as soon as the full amount is in, a vault with locks needs this month
locked, and before there is a vault the page says only that this month can
still count, because the vault may turn out to have locks. An owner whose money is in, but whose next month cannot be locked
before it begins, is told when to come back. The month named is always the
target, this month or the one right after it.

```quint
pure def lawTheTargetIsThisMonthOrTheNext(f: FundFacts, period: int): bool =
  targetPeriodOf(f, period) == period or targetPeriodOf(f, period) == C::addPeriods(period, 1)
pure def lawAMonthWithADeadlineIsTheNext(f: FundFacts, period: int): bool =
  not(targetsNow(f)) implies targetPeriodOf(f, period) == C::addPeriods(period, 1)
pure val periodValues = Set(202612, 202701)
```
