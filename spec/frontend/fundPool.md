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
(`startedEarlier`), whether this month's first reading exists (`startRead`),
its free funds and its open locked total. A project without a vault has empty
vault facts. A vault that cannot be read is not an empty one: while a recorded
vault's reading is loading, stale, failed or missing there are no facts at
all, and the page asks for nothing. While the page reads the pool again it
keeps the last current reading, so a form in use stays where it is. A vault
recorded a moment ago has no reading yet: the page says that it is reading the
new vault's balance.

## Story: Fund a pool one step at a time

> As a project owner, I want one page that always shows the next thing to do
> and how much by when, so that a month counts without my asking anybody.

### The owner sees every step, a sponsor only a deposit into an active project's vault

Whoever may manage the vault gets the whole page, whatever the project's
state. Anybody else may deposit only once the project is active and its vault
is recorded, since a deposit cannot be taken back by the person who sent it.
Otherwise the page takes no money. None of this depends on the project being
[on Slop](../backend/listing.md#story-show-only-projects-that-pay): the page reads the owner's own record
or the funding record when the public read answers not found.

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
such a project is sent to its settings. A vault may also stand on a network
where pools are not paid, as Ethereum's are not today (`networkPays`): the page
says so and points to the settings, where its owner can withdraw the money. A
paused project is guided like an active one: its owner is told that it is not
listed yet and may go on.

```quint
type PoolKind = OwnMonthlyPool | OnlyBounties | OutsidePrize
type Guidance = Guided | NoMonthlyPool | SeveralVaults | UnpaidVault
pure def guidanceOf(kind: PoolKind, payingVaults: int, unpaidVaults: int): Guidance =
  if (kind != OwnMonthlyPool) NoMonthlyPool else if (payingVaults > 1) SeveralVaults
  else if (payingVaults == 0 and unpaidVaults > 0) UnpaidVault else Guided
pure def lawOnlyAnOwnPoolIsGuided(kind: PoolKind, payingVaults: int, unpaidVaults: int): bool =
  guidanceOf(kind, payingVaults, unpaidVaults) == Guided
    iff kind == OwnMonthlyPool and payingVaults <= 1 and (payingVaults != 0 or unpaidVaults <= 0)
pure def lawAnUnpaidVaultIsNeverFilled(kind: PoolKind, unpaidVaults: int): bool =
  unpaidVaults > 0 implies guidanceOf(kind, 0, unpaidVaults) != Guided
pure val kindValues = Set(OwnMonthlyPool, OnlyBounties, OutsidePrize)
pure val payingVaultsValues = Set(0, 1, 2)
pure val unpaidVaultsValues = Set(0, 1, 2)
```

### Saving the amount changes the reward alone

The amount step publishes a revision of the project in which only the monthly
amount, its token and its network can differ from the saved one. USDC on Base
is chosen for a project that has no reward yet. Once a vault is recorded, or
money is committed, the token and the network stay as they are. The amount
starts when a settings change would start it, and the step names that month.
While a vault creation is still being checked the amount cannot be changed,
because the vault was created for the amount the owner reviewed. A save that
is refused because someone else changed the project meanwhile keeps the typed
amount beside the message, and the next save is made against the new revision.

This step, the settings and the form for a new project offer a monthly pool
only the networks where pools are paid (`networkPays`), so nobody is led to a
vault that cannot pay. A project saved earlier on another network, as Ethereum,
still loads, and its other settings can still be saved. While it has no vault,
an amount on such a network counts as no amount here: the page starts at the
amount step, says that pools are not paid on that network, and saves only once
the owner has chosen another. A private bounty keeps the networks it has.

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
pure def countedCap(savedCap: M::Amount, networkPaid: bool): M::Amount = if (networkPaid) savedCap else M::zero
pure def lawAnUnpaidNetworkHasNoAmount(savedCap: M::Amount): bool = countedCap(savedCap, false) == M::zero
pure def lawAPaidNetworkKeepsItsAmount(savedCap: M::Amount): bool = countedCap(savedCap, true) == savedCap
pure def lawAPendingVaultKeepsItsAmount(setting: AmountSetting, assetFixed: bool): bool = not(amountStepSets(setting, assetFixed, true))
pure val settingValues = Set(MonthlyAmountSetting, RewardTokenSetting, RewardNetworkSetting, AnyOtherSetting)
pure val assetFixedValues = Set(true, false)
pure val creationSavedValues = Set(true, false)
pure val savedCapValues = Set(M::zero, List(500))
pure val networkPaidValues = Set(true, false)
```

### A project that is not on Slop tells its owner what is missing and anybody else only that it is not here

A project that is [not on Slop](../backend/listing.md#story-show-only-projects-that-pay)
has no public page: its address says "This project isn't on Slop." and asks
whether it is the reader's, with no name, amount, prompt or work, and is never
indexed. Its manage page and this page still open for its owner, from the
owner's own record, and this page still opens for a signed-out payer who holds
its link once its vault is recorded. Both pages tell the owner what is missing
(`slopStanding`): before the rule starts, the date and that the project comes
off the site unless it is funded; once it runs, that the project is not on Slop
because this month's pool is not in its vault and it has no open paid security
program. They say nothing while the project stays or while its funding cannot
be read. The form for a new project says the same rule before anything is
created, because a new project starts off Slop.

```quint
import poolListing as L from "./poolListing"
import listing as BL from "../backend/listing"
type SlopStanding = StaysOnSlop | ComesOffSlop | NotOnSlop
pure val notOnSlopTitle = "This project isn't on Slop."
pure val notOnSlopOwnerText = "This project isn't on Slop: this month's pool is not in its vault, and it has no open paid security program. It shows on the site by itself once its month is funded."
pure val comesOffSlopOwnerText = "a project is on Slop only while this month's pool is in its vault, or its paid security program is open. Fund this one and it stays."
pure val newProjectOwnerText = "A project is on Slop only while this month's pool is in its vault, its paid security program is open, or it has an outside prize. A new one shows on the site by itself once that is true. Until then only you can open it here."
pure def slopStanding(facts: L::ListingFacts, now: int): SlopStanding =
  val notice = BL::onSlopNotice(facts, now, true)
  if (notice == BL::ComingOffNotice) ComesOffSlop
  else if (notice == BL::CameOffNotice) NotOnSlop else StaysOnSlop
pure def lawAProjectThatPaysHearsNothing(facts: L::ListingFacts, now: int): bool =
  BL::paysThisMonth(facts) implies slopStanding(facts, now) == StaysOnSlop
pure def lawNotOnSlopIsSaidOnlyOnceTheRuleRuns(facts: L::ListingFacts, now: int): bool =
  slopStanding(facts, now) == NotOnSlop implies BL::onSlopRuleRuns(now)
pure def lawUnreadFundingSaysNothing(facts: L::ListingFacts, now: int): bool =
  not(L::fundingUsable(facts.pool)) implies slopStanding(facts, now) == StaysOnSlop
pure val factsValues = BL::factsValues
pure val nowValues = BL::nowValues
```

### Every way into a pool leads to this page

An owner can start from four places, and each of them opens this page.
Settings shows "Set up a paid pool" above its form while no vault is recorded,
to whoever may create the vault. Anybody else who can open Settings reads the
server's sentence naming who can. The setup summary has "Fund pool" beside
"No paid pool" or the monthly amount: before a vault is recorded only for
somebody who may create it, afterwards only while an amount is saved. The
screen after a project is created has one "Fund pool" button once an amount is
saved, and its setup summary then does not repeat it. The project's navigation
has "Fund pool", for its maintainers alone. The public project page shows that
navigation only to the account the project is listed under, which it already
knows, and asks nothing about anybody else's access. A project that only pays security reports, or only takes part in
somebody else's prize, is offered none of them.

Settings has no setup steps and no creation form of its own, so there is one
way to do it: the form that creates a vault or recovers an existing one is on
this page. Once a vault is recorded, Settings keeps what only it does:
withdrawing, locking months and changing the automatic payment.

```quint
pure def startsPool(kind: PoolKind, vaultRecorded: bool): bool = kind == OwnMonthlyPool and not(vaultRecorded)
pure def navigatesToPool(kind: PoolKind, maintains: bool): bool = kind == OwnMonthlyPool and maintains
pure def setupLinksToPool(kind: PoolKind, vaultRecorded: bool, amountSaved: bool, mayCreate: bool): bool =
  kind == OwnMonthlyPool and (if (vaultRecorded) amountSaved else mayCreate)
pure def showsNavigation(onProjectPage: bool, listedAccount: bool): bool = not(onProjectPage) or listedAccount
pure def lawARecordedVaultIsNotStartedAgain(kind: PoolKind): bool = not(startsPool(kind, true))
pure def lawOnlyAnOwnPoolHasAWayIn(kind: PoolKind, vaultRecorded: bool, maintains: bool): bool =
  (startsPool(kind, vaultRecorded) or navigatesToPool(kind, maintains)) implies kind == OwnMonthlyPool
pure def lawSetupNeverOffersARefusedStart(kind: PoolKind, vaultRecorded: bool, amountSaved: bool): bool =
  setupLinksToPool(kind, vaultRecorded, amountSaved, false) implies vaultRecorded and amountSaved
pure def lawAVaultWithoutAnAmountIsNotOfferedAgain(kind: PoolKind, mayCreate: bool): bool = not(setupLinksToPool(kind, true, false, mayCreate))
pure def lawTheProjectPageShowsVisitorsNoNavigation(listedAccount: bool): bool = showsNavigation(true, listedAccount) == listedAccount
pure def lawVisitorsGetNoFundPoolLink(kind: PoolKind): bool = not(navigatesToPool(kind, false))
pure val vaultRecordedValues = Set(true, false)
pure val maintainsValues = Set(true, false)
pure val amountSavedValues = Set(true, false)
pure val mayCreateValues = Set(true, false)
pure val listedAccountValues = Set(true, false)
```

### Funding aims at this month only while it can still count, and otherwise at the next one

This month is the target while it has an amount, is not funded, and money or
a lock can still make it count. From January 2027 a month counts once the vault
holds it ([pool funding](./projections.md), `holdsThisMonth`), so every
unfunded month is the target (`onHolding`): in a vault without locks for the
whole of January, whose money counts from 12 January, and in a vault with locks
from that day, until when its lock is what counts. A vault not made yet counts as
one with locks, because nobody knows which it will be. Before that, this month is
the target before there is a vault, in a vault with locks, and in a vault
without locks that was not there before the month began; one that was there
earlier was judged by its first read of the 1st, so the target was the next
month.

```quint
import projections as P from "./projections"
import calendar as C from "../settlement/calendar"
import money as M from "../settlement/money"
type FundMonth = { cap: M::Amount, locked: M::Amount }
type VaultFacts = { exists: bool, locks: bool, startedEarlier: bool, startRead: bool, free: M::Amount, openLocked: M::Amount }
type FundFacts = { display: P::PoolDisplay, months: List[FundMonth], priorOwed: M::Amount, walletConfirmed: bool, vault: VaultFacts, onHolding: bool }
pure def countsOnHolding(hour: int, period: int, locks: bool): bool =
  hour >= P::heldMonthStartsAtHours or (not(locks) and period >= 202701)
pure val noMonth: FundMonth = { cap: M::zero, locked: M::zero }
pure def monthAt(f: FundFacts, index: int): FundMonth = f.months.nthOr(index, noMonth)
pure def targetsNow(f: FundFacts): bool =
  M::positiveAmount(monthAt(f, 0).cap) and f.display != P::PoolFunded
    and (f.onHolding or not(f.vault.exists) or f.vault.locks or not(f.vault.startedEarlier))
pure def targetPeriodOf(f: FundFacts, period: int): int = if (targetsNow(f)) period else C::addPeriods(period, 1)
pure def targetIndex(f: FundFacts): int = if (targetsNow(f)) 0 else 1
pure def targetCap(f: FundFacts): M::Amount = monthAt(f, targetIndex(f)).cap
pure def lawAFundedMonthIsNeverTheTarget(f: FundFacts): bool = f.display == P::PoolFunded implies not(targetsNow(f))
pure def lawAMissedFirstReadAimsAtNextMonth(f: FundFacts): bool =
  (not(f.onHolding) and f.vault.exists and not(f.vault.locks) and f.vault.startedEarlier) implies not(targetsNow(f)) and targetCap(f) == monthAt(f, 1).cap
pure def lawAnUnfundedMonthIsTheTargetOnceHoldingCounts(f: FundFacts): bool =
  (f.onHolding and M::positiveAmount(monthAt(f, 0).cap) and f.display != P::PoolFunded) implies targetsNow(f)
pure val hourValues = Set(0).union(Set(P::heldMonthStartsAtHours))
pure def lawEveryMonthCountsOnHoldingFromTheStart(period: int): bool =
  countsOnHolding(P::heldMonthStartsAtHours, period, true) and countsOnHolding(P::heldMonthStartsAtHours, period, false)
pure def lawALockCanStillSaveThisMonth(f: FundFacts): bool =
  (f.vault.exists and f.vault.locks and M::positiveAmount(monthAt(f, 0).cap) and f.display != P::PoolFunded) implies targetsNow(f)
```

### A balance known to be old asks for nothing

Two reads carry the vault's free funds: the pool read, which the amounts come
from, and the vault's own totals, which refresh sooner. While the totals show
another balance, or the site marks them stale because it could not refresh
them, the page knows that its reading is behind: it says that the balance is
being read, shows no step and asks for no money. A deposit form a person has
already connected a wallet to stays open with what they typed. Until the
balance is read it opens no new review, not even the one that follows a token
approval, and a review that is open cannot be sent. If the balance read
later is above both what the page showed when the review opened and what the
review showed, money came in: the review closes, says how much, and the
amounts are read again. A page balance that was already above the review's is
an older reading, for example from before a withdrawal, and closes nothing.
After a deposit made here is final the page waits for the pool read to count it. It remembers in the tab the balance
the pool read showed when the deposit was sent, so a reload does not suggest
the deposit again. A deposit that became final here without such a record, for
example one sent from the setup form or from Settings, waits too. When the
page can read the vault itself as the deposit becomes final, the wait ends
once the pool read shows at least that balance; otherwise it ends once the
pool read shows another balance than when the deposit was sent. Either way it
also ends when the pool read agrees with totals, not stale, that were observed
after the deposit was final. The server's clock and the browser's are never
compared: how old an observation was when it was served comes from the server's
own two times, and the page takes that age, and the time an answer may have
been kept on the way, from the moment its own read began. A withdrawal starts
no such wait.

A deposit that is in a block but not final yet is in neither read. The page
therefore also reads the vault's latest totals
([vault observations](../settlement/vaultSnapshots.md)) before it shows an
amount, and again whenever the pool is read again. When a deposit has arrived
([owner vault](./ownerVault.md), `arriving`), the owner's page and the sponsor's
page say how much, that it is waiting to be final and that nothing needs to be
sent now, in place of the steps, the amount and the deposit form, and offer to
check again. Only a request this tab already asked the wallet for keeps its
form, so that it can be checked. An arrived deposit makes no month ready or
funded. When the finalized funds of that read are above the pool read's, the
pool read is behind, as when the totals differ. When it cannot be read the page
shows what it knows, and the check before the wallet is asked still stops a
second deposit.

```quint
type PoolReading = { current: bool, totalsStale: bool, totalsDiffer: bool, depositJustFinal: bool, depositArriving: bool }
pure def readingUsable(r: PoolReading): bool = r.current and not(r.totalsStale) and not(r.totalsDiffer) and not(r.depositJustFinal)
  and not(r.depositArriving)
pure def lawAnOldBalanceAsksForNothing(r: PoolReading): bool = (r.totalsStale or r.totalsDiffer) implies not(readingUsable(r))
pure def lawAFinalDepositIsNotSuggestedAfterAReload(r: PoolReading): bool = r.depositJustFinal implies not(readingUsable(r))
pure def lawAnArrivedDepositIsNotAskedForAgain(r: PoolReading): bool = r.depositArriving implies not(readingUsable(r))
pure def keepsForm(depositArriving: bool, depositSaved: bool, inUse: bool): bool = depositSaved or (inUse and not(depositArriving))
pure def lawAnArrivedDepositClosesAFormNobodySentFrom(depositArriving: bool, inUse: bool): bool = depositArriving implies not(keepsForm(depositArriving, false, inUse))
pure def awaitsCount(depositFinal: bool, sentFree: M::Amount, rowFree: M::Amount, readSince: bool): bool =
  depositFinal and not(readSince) and M::compareAmounts(sentFree, rowFree) == 0
pure def lawAMovedBalanceEndsTheWait(depositFinal: bool, sentFree: M::Amount, rowFree: M::Amount, readSince: bool): bool =
  M::compareAmounts(sentFree, rowFree) != 0 implies not(awaitsCount(depositFinal, sentFree, rowFree, readSince))
pure def lawAReadSinceTheDepositEndsTheWait(depositFinal: bool, sentFree: M::Amount, rowFree: M::Amount): bool =
  not(awaitsCount(depositFinal, sentFree, rowFree, true))
pure def awaitsLive(liveFree: M::Amount, rowFree: M::Amount, readSince: bool): bool = not(readSince) and M::compareAmounts(rowFree, liveFree) < 0
pure def lawABalanceThatHoldsTheDepositEndsTheWait(liveFree: M::Amount, rowFree: M::Amount, readSince: bool): bool =
  M::compareAmounts(rowFree, liveFree) >= 0 implies not(awaitsLive(liveFree, rowFree, readSince))
pure def lawAShortBalanceIsWaitedFor(liveFree: M::Amount, rowFree: M::Amount): bool =
  M::compareAmounts(rowFree, liveFree) < 0 implies awaitsLive(liveFree, rowFree, false)
pure def cameInSince(openedCounted: M::Amount, openedFree: M::Amount, countedNow: M::Amount): bool =
  M::compareAmounts(countedNow, openedCounted) > 0 and M::compareAmounts(countedNow, openedFree) > 0
pure def lawAnUnmovedPageBalanceClosesNothing(openedCounted: M::Amount, openedFree: M::Amount): bool =
  not(cameInSince(openedCounted, openedFree, openedCounted))
pure def lawABalanceTheReviewShowedClosesNothing(openedCounted: M::Amount, openedFree: M::Amount): bool =
  not(cameInSince(openedCounted, openedFree, openedFree))
pure def observedAfter(startedAt: int, ageMs: int, keptMs: int, finalAt: int): bool = startedAt - ageMs - keptMs >= finalAt
pure def lawAReadBegunBeforeTheDepositEndsNoWait(startedAt: int, ageMs: int, keptMs: int, finalAt: int): bool =
  (ageMs >= 0 and keptMs >= 0 and startedAt < finalAt) implies not(observedAfter(startedAt, ageMs, keptMs, finalAt))
pure def lawAnOldObservationEndsNoWait(startedAt: int, ageMs: int, keptMs: int, finalAt: int): bool =
  (keptMs >= 0 and ageMs > startedAt - finalAt) implies not(observedAfter(startedAt, ageMs, keptMs, finalAt))
pure val openedCountedValues = Set(M::zero, List(500), List(0, 1))
pure val openedFreeValues = Set(M::zero, List(500))
pure val countedNowValues = Set(M::zero, List(500), List(0, 1))
pure val startedAtValues = Set(0, 100, 200)
pure val ageMsValues = Set(0, 50, 150)
pure val keptMsValues = Set(0, 60)
pure val finalAtValues = Set(0, 100)
pure val depositFinalValues = Set(true, false)
pure val readSinceValues = Set(true, false)
pure val sentFreeValues = Set(M::zero, List(500))
pure val rowFreeValues = Set(M::zero, List(500))
pure val freshReading: PoolReading = { current: true, totalsStale: false, totalsDiffer: false, depositJustFinal: false, depositArriving: false }
pure val rValues = Set(freshReading, { ...freshReading, current: false }, { ...freshReading, totalsStale: true },
  { ...freshReading, totalsDiffer: true }, { ...freshReading, depositJustFinal: true },
  { ...freshReading, depositArriving: true })
pure val depositArrivingValues = Set(true, false)
pure val inUseValues = Set(true, false)
```

### A deposit review opens only for the month and the balance the amount was made for

A suggested amount belongs to one month and one balance. The page reads the
time again whenever it reads the pool, when the person returns to the tab and
before a deposit review opens. When the month has changed, an open review
closes, the amounts are worked out again and the page says that a new month
has started, until the person changes something or opens a review. The review
also reads the vault's live free funds, again after a token approval, and
compares them with the balance the page counts from at that moment. When the
vault holds more than the balance the page counted from, for example because
the deposit was made in another tab, no review opens: the page says what the
vault already holds and reads the pool again.

```quint
type ReviewAnswer = ReviewOpens | MonthChanged | AlreadyHeld
pure def reviewAnswer(countedPeriod: int, periodNow: int, countedFree: M::Amount, liveFree: M::Amount): ReviewAnswer =
  if (countedPeriod != periodNow) MonthChanged
  else if (M::compareAmounts(liveFree, countedFree) > 0) AlreadyHeld else ReviewOpens
pure def lawAnotherMonthOpensNoReview(countedPeriod: int, periodNow: int, countedFree: M::Amount, liveFree: M::Amount): bool =
  countedPeriod != periodNow implies reviewAnswer(countedPeriod, periodNow, countedFree, liveFree) != ReviewOpens
pure def lawMoneyAlreadyInIsNotSentAgain(countedPeriod: int, periodNow: int, countedFree: M::Amount, liveFree: M::Amount): bool =
  M::compareAmounts(liveFree, countedFree) > 0 implies reviewAnswer(countedPeriod, periodNow, countedFree, liveFree) != ReviewOpens
pure def lawAVaultWithNothingNewOpensTheReview(countedPeriod: int, countedFree: M::Amount, liveFree: M::Amount): bool =
  M::compareAmounts(liveFree, countedFree) <= 0 implies reviewAnswer(countedPeriod, countedPeriod, countedFree, liveFree) == ReviewOpens
pure val countedPeriodValues = Set(202612, 202701)
pure val periodNowValues = Set(202612, 202701)
pure val countedFreeValues = Set(M::zero, List(500))
pure val liveFreeValues = Set(M::zero, List(500), List(0, 1))
```

### The amount to deposit covers what the vault must hold for the month to count

The page asks for 1 to 3 months (`count`) from the target month on, each at
its own amount, so a month without an amount asks for nothing. In a vault
with locks a month asks only for the part of its amount not yet locked, one
month's lock covers no other month, and the funds already locked for any
month stay where they are. While the target is the next month, this month
keeps its money too: in a vault without locks its whole amount, and in a vault
with locks the part of its amount not yet locked. A vault without locks, and
any vault once holding counts (`onHolding`), also keeps last month's amount
while it is unpaid, less what is locked for it: until last month's cutoff the free funds still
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
pure def keptBesides(f: FundFacts): M::Amount =
  if (f.vault.locks and f.onHolding) M::addAmounts(f.vault.openLocked, f.priorOwed) else if (f.vault.locks) f.vault.openLocked else f.priorOwed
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
  (validFacts(f) and count >= 1 and count <= 3 and (f.onHolding or not(f.vault.locks))) implies M::compareAmounts(required(f, count), f.priorOwed) >= 0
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
page hands it its suggestions, named after the months they pay for, such as
"January" and "January to March", each with the amount that is missing. The form shows the first one filled in and offers the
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
then needs the target month locked at its amount, unless holding counts
(`onHolding`), when no lock is needed. Only then is the page
complete, which says that the month is ready and never that it is funded.
The page says so when the owner's saved wallets cannot be read, and offers to
read them again: it does not fall back to the wallet step. The number of
steps is given once it is known whether the vault has locks: from the vault
itself, or before it exists from the network when every new vault there has
them. Until then the page counts the step alone. Once holding counts a vault
with locks has the steps of one without, and the page counts the step alone
until there is a vault.

```quint
type NewVaults = NewVaultsHaveLocks | NewVaultsUnknown
pure def totalSteps(vaultMade: bool, withLocks: bool, newVaults: NewVaults): int =
  if (vaultMade) (if (withLocks) 5 else 4) else if (newVaults == NewVaultsHaveLocks) 5 else 0
pure def lawAnUnknownTotalIsNotShown(withLocks: bool): bool = totalSteps(false, withLocks, NewVaultsUnknown) == 0
pure def lawTheVaultDecidesItsSteps(withLocks: bool, newVaults: NewVaults): bool = totalSteps(true, withLocks, newVaults) == (if (withLocks) 5 else 4)
pure val vaultMadeValues = Set(true, false)
pure val withLocksValues = Set(true, false)
pure val newVaultsValues = Set(NewVaultsHaveLocks, NewVaultsUnknown)
type FundStep = StepAmount | StepWallet | StepVault | StepDeposit | StepLock | StepComplete
pure def needsLock(f: FundFacts): bool = f.vault.locks and not(f.onHolding)
pure def nextStep(f: FundFacts): FundStep =
  if (not(M::positiveAmount(targetCap(f)))) StepAmount
  else if (not(f.vault.exists)) (if (f.walletConfirmed) StepVault else StepWallet)
  else if (M::positiveAmount(missing(f, 1))) StepDeposit
  else if (needsLock(f) and M::compareAmounts(monthAt(f, targetIndex(f)).locked, targetCap(f)) < 0) StepLock
  else StepComplete
pure def lawNoMoneyBeforeAVault(f: FundFacts): bool =
  (nextStep(f) == StepDeposit or nextStep(f) == StepLock or nextStep(f) == StepComplete) implies f.vault.exists
pure def lawADepositIsAskedOnlyWhenMoneyIsMissing(f: FundFacts): bool =
  nextStep(f) == StepDeposit implies M::positiveAmount(missing(f, 1))
pure def lawALockIsAskedOnlyOfAVaultWithLocks(f: FundFacts): bool = nextStep(f) == StepLock implies needsLock(f)
pure def lawCompleteMeansCoveredAndLocked(f: FundFacts): bool =
  nextStep(f) == StepComplete implies M::positiveAmount(targetCap(f)) and not(M::positiveAmount(missing(f, 1)))
    and (needsLock(f) implies M::compareAmounts(monthAt(f, targetIndex(f)).locked, targetCap(f)) >= 0)
pure val emptyVault: VaultFacts = { exists: true, locks: false, startedEarlier: true, startRead: true, free: M::zero, openLocked: M::zero }
pure val fullMonth: FundMonth = { cap: List(0, 1), locked: M::zero }
pure val lockedMonth: FundMonth = { cap: List(0, 1), locked: List(0, 1) }
pure val nextMonthPool: FundFacts = { display: P::PointsOnly, months: List(noMonth, fullMonth, fullMonth, fullMonth), priorOwed: M::zero,
  walletConfirmed: true, vault: emptyVault, onHolding: false }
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
  { ...startingPool, onHolding: true },
  { ...startingPool, onHolding: true, priorOwed: List(0, 1), vault: { ...emptyVault, locks: true, free: List(200), openLocked: List(50) } },
  { ...startingPool, onHolding: true, vault: { ...emptyVault, locks: true, free: List(200) } },
  { ...runningPool, onHolding: true, vault: { ...emptyVault, locks: true, free: List(0, 2) } },
  { ...startingPool, vault: { ...emptyVault, startedEarlier: false, free: List(50) } },
  { ...startingPool, vault: { ...emptyVault, locks: true, free: List(200) } },
  { ...startingPool, vault: { ...emptyVault, startedEarlier: false, startRead: false, free: List(200) } },
  { ...startingPool, vault: { ...emptyVault, startRead: false, free: List(200) } },
  { ...runningPool, vault: { ...emptyVault, free: List(738) } },
  { ...runningPool, priorOwed: List(0, 1), vault: { ...emptyVault, free: List(0, 2) } },
  { ...runningPool, priorOwed: List(0, 1), vault: { ...emptyVault, free: List(0, 3) } },
  { ...runningPool, months: List(lockedMonth, lockedMonth, lockedMonth, lockedMonth), vault: { ...emptyVault, locks: true, free: List(0, 4), openLocked: List(0, 4) } })
```

### A sponsor's link carries a number of months, and the page works the amount out

The owner can copy a link for somebody else who pays. It names the project
and one or three months, never an amount: the page works the amount out from
the pool as it is when the link is opened, with the same reading, the same
waits and the same review as the owner's own deposit. Any other number reads
as one month. The page shows the project, its monthly amount, the wallet that
owns the vault, the deadline and one deposit form, with the no-refund
disclosure above it. It shows nothing that only concerns the owner: no steps,
no saved wallet, no automatic payment and no lock.

The page names only months that have an amount. It gives the deadline only
while the first month itself is short. When that month is covered and a later
one is not, it says which months are covered and which ones the money is for,
and gives no deadline. When it asks for more than the months it names cost,
one line says how much more and what that keeps covered: this month's amount,
last month's unpaid amount, or both. After a deposit is final the page also
shows its transaction with a link to the network's explorer, after a reload
too.

When the months of the link are covered the page suggests no amount and says
that a sponsor can still add to the pool. While the month the money would be
for has no amount, the page takes no money, except to finish a deposit that a
wallet was already asked for. In a vault with locks, until holding counts, it adds that the owner
still has to lock the month before it counts, for as long as a month of the
link is not locked at its amount. After a deposit is final the page says
thanks and that the pool holds the money, and offers another deposit only once
the balance has been read again. It never says that the deposit funded a month:
the pool funding read alone says that.

```quint
pure def linkMonths(linked: int): int = if (linked == 3) 3 else 1
type SponsorAsk = SponsorPays | SponsorCovered | SponsorNoAmount
pure def sponsorAsk(f: FundFacts, linked: int): SponsorAsk =
  if (not(M::positiveAmount(targetCap(f)))) SponsorNoAmount
    else if (M::positiveAmount(missing(f, linkMonths(linked)))) SponsorPays else SponsorCovered
pure def takesSponsorMoney(f: FundFacts, linked: int, depositSaved: bool): bool = depositSaved or sponsorAsk(f, linked) != SponsorNoAmount
pure def monthNamed(f: FundFacts, linked: int, offset: int): bool =
  offset < linkMonths(linked) and M::positiveAmount(monthAt(f, targetIndex(f) + offset).cap)
pure def monthShort(f: FundFacts, linked: int, offset: int): bool =
  monthNamed(f, linked, offset) and M::positiveAmount(missing(f, offset + 1))
pure def monthCovered(f: FundFacts, linked: int, offset: int): bool =
  monthNamed(f, linked, offset) and not(M::positiveAmount(missing(f, offset + 1)))
pure def showsDeadline(f: FundFacts, linked: int): bool = sponsorAsk(f, linked) == SponsorPays and monthShort(f, linked, 0)
pure def asksBesides(f: FundFacts, linked: int): M::Amount = lessOrZero(missing(f, linkMonths(linked)), monthsAsked(f, linkMonths(linked)))
pure def keepsThisMonth(f: FundFacts): bool = M::positiveAmount(keptForThisMonth(f))
pure def keepsLastMonth(f: FundFacts): bool = (f.onHolding or not(f.vault.locks)) and M::positiveAmount(f.priorOwed)
pure def lawAMonthWithoutAnAmountIsNotNamed(f: FundFacts, linked: int, offset: int): bool =
  not(M::positiveAmount(monthAt(f, targetIndex(f) + offset).cap)) implies not(monthNamed(f, linked, offset))
pure def lawANamedMonthIsShortOrCovered(f: FundFacts, linked: int, offset: int): bool =
  monthNamed(f, linked, offset) iff (monthShort(f, linked, offset) or monthCovered(f, linked, offset))
pure def lawACoveredFirstMonthHasNoDeadline(f: FundFacts, linked: int): bool =
  not(M::positiveAmount(missing(f, 1))) implies not(showsDeadline(f, linked))
pure val offsetValues = Set(0, 1, 2)
pure def monthUnlocked(f: FundFacts, linked: int, offset: int): bool =
  offset < linkMonths(linked) and M::positiveAmount(unlockedPart(monthAt(f, targetIndex(f) + offset), true))
pure def awaitsLock(f: FundFacts, linked: int): bool =
  needsLock(f) and (monthUnlocked(f, linked, 0) or monthUnlocked(f, linked, 1) or monthUnlocked(f, linked, 2))
pure def lawALinkIsForOneOrThreeMonths(linked: int): bool = linkMonths(linked) == 1 or linkMonths(linked) == 3
pure def lawAnyOtherNumberReadsAsOne(linked: int): bool = linked != 3 implies linkMonths(linked) == 1
pure def lawACoveredLinkSuggestsNothing(f: FundFacts, linked: int): bool =
  sponsorAsk(f, linked) == SponsorCovered implies not(M::positiveAmount(missing(f, linkMonths(linked))))
pure def lawAMonthWithoutAnAmountTakesNoMoney(f: FundFacts, linked: int): bool =
  not(M::positiveAmount(targetCap(f))) implies not(takesSponsorMoney(f, linked, false))
pure def lawOnlyAVaultWithLocksAwaitsOne(f: FundFacts, linked: int): bool = awaitsLock(f, linked) implies needsLock(f)
pure val linkedValues = Set(0, 1, 2, 3, 12)
```

### A vault creation stops before the wallet opens when the wallet cannot pay the network fee

Creating the vault costs a network fee in the network's own coin. When the
wallet's balance of it is below the estimated fee, the page says which coin
is missing and the wallet is not asked. A balance or an estimate that cannot
be read stops nothing: the wallet then decides. The balance that counts is the
one on the vault's network, so the wallet is brought there first. A wallet
that does not go there is told to switch, and nothing is said about the fee.

```quint
type CreationStop = WalletElsewhere | FeeMissing | NothingStops
pure def creationStop(onNetwork: bool, short: bool): CreationStop =
  if (not(onNetwork)) WalletElsewhere else if (short) FeeMissing else NothingStops
pure def lawAnotherNetworksBalanceIsNotJudged(short: bool): bool = creationStop(false, short) == WalletElsewhere
pure val onNetworkValues = Set(true, false)
pure val shortValues = Set(true, false)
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
the step back or forward, since the step follows from the facts. A request
opens the form only for the account that saved it. One saved while signed out
belongs to the tab, and opens for whoever uses it. A sponsor's saved request
keeps its panel on a project that has been paused or closed since: the page
says that the project is not open for funding, and the panel gives the status
of what was sent and takes no new deposit.

```quint
pure def requestIsMine(savedBy: int, account: int): bool = savedBy == account or savedBy == 0
pure def lawAnotherAccountsRequestOpensNothing(savedBy: int, account: int): bool =
  (savedBy != 0 and savedBy != account) implies not(requestIsMine(savedBy, account))
pure val savedByValues = Set(0, 1, 2)
pure val accountValues = Set(0, 1, 2)
pure def opensForm(f: FundFacts, asked: FundStep, depositSaved: bool): bool =
  asked == nextStep(f) or (asked == StepDeposit and depositSaved and f.vault.exists)
pure def lawTheFirstUnfinishedStepIsOpen(f: FundFacts, depositSaved: bool): bool = opensForm(f, nextStep(f), depositSaved)
pure def lawOnlyASavedDepositOpensAnother(f: FundFacts, asked: FundStep, depositSaved: bool): bool =
  (opensForm(f, asked, depositSaved) and asked != nextStep(f)) implies asked == StepDeposit and depositSaved
pure val askedValues = Set(StepAmount, StepWallet, StepVault, StepDeposit, StepLock, StepComplete)
pure val depositSavedValues = Set(true, false)
```

### A month is called ready when nothing is missing, and funded only when pool funding says so

A complete page says that the coming month is ready, what happens when it
begins, and in a vault without locks that withdrawing before then would undo
it. It says that this month is funded only while the pool funding read says
so, and says it of no other month. A running month is never called ready.
While its money is in but the pool funding read does not count it yet, as
before the first reading of the month, the page says that the month is being
checked. Until 12 January 2027 the page says that January counts from that day.

A funded month, or one being checked, comes first on the page. What is left
to do is then for the next month alone. The page names that month everywhere
and says that the owner can stop here and until when they can come back, so
that a finished payment does not look like a failed one.

```quint
pure def heldForThisMonth(f: FundFacts): bool = not(f.vault.locks) and not(f.vault.startRead)
  and M::compareAmounts(f.vault.free, M::addAmounts(monthAt(f, 0).cap, f.priorOwed)) >= 0
pure def saysChecking(f: FundFacts): bool = f.vault.exists and f.display != P::PoolFunded and M::positiveAmount(monthAt(f, 0).cap)
  and ((nextStep(f) == StepComplete and targetsNow(f)) or heldForThisMonth(f))
pure def saysReady(f: FundFacts): bool = nextStep(f) == StepComplete and not(targetsNow(f))
pure def mayStopHere(f: FundFacts): bool = (saysFunded(f) or saysChecking(f)) and nextStep(f) != StepComplete
pure def lawARunningMonthIsNeverReady(f: FundFacts): bool = targetsNow(f) implies not(saysReady(f))
pure def lawACheckedMonthIsNotCalledFunded(f: FundFacts): bool = saysChecking(f) implies not(saysFunded(f))
pure def lawACompletePageSaysSomething(f: FundFacts): bool = nextStep(f) == StepComplete implies (saysReady(f) or saysChecking(f))
pure def lawStoppingHereLeavesThisMonthDone(f: FundFacts): bool = (mayStopHere(f) and saysFunded(f)) implies not(targetsNow(f))
pure def saysFunded(f: FundFacts): bool = f.display == P::PoolFunded
pure def lawFundedIsThePoolReadsWord(f: FundFacts): bool = saysFunded(f) iff f.display == P::PoolFunded
pure def lawAReadyMonthIsNotTheFundedOne(f: FundFacts): bool = (saysReady(f) and saysFunded(f)) implies not(targetsNow(f))
```

### A deadline is midnight UTC on the 1st, told in the viewer's own time

Money for a month that has not begun has to be in the vault when that month
begins at 00:00 UTC on the 1st, so that it counts from its first day. Until
holding counts, where the vault has locks the month can be
locked only from that instant on, so the owner is told to deposit by then and
to come back then. The page writes the instant as a day and hour in the
viewer's time zone. While this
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
