# Card gate deposits

Operator decision, 24 December 2026: a contributor the
[card gate](./cardGate.md) asks for a card may pay a refundable US$5.00
deposit in a stablecoin instead. Merged work gets all of it back. Rejected work
loses it seven days after the notice. Slop keeps it and, when the project gets
part, is to pay it 75% afterwards from its own money. The [card service](../cards/charges.md) and its terms are
not part of this: the seller of the deposit is Slop Cash.

Operator decision, 26 December 2026: until then the ask named the project's
wallet and the contract paid the project at once. Every new ask names Slop's fee
wallet instead. A row asked before keeps its address and settles as it was
asked. [Paying the projects](../fees/projectPayments.md)
is switched to record only, and no page names a day for it.

Operator decision, 28 December 2026: on a listed project with the
[fixed fee](../backend/submissionFeeSettings.md) the deposit may be SLOP worth
half as much. A repository without a project never reads about SLOP.

Slopbot owns `card_wallets`. In `card_deposits` it writes the row, the address
the deposit is kept to, whether the project gets part of it, and the two due
outcomes. The [submission-fee Worker](../fees/cardDeposits.md) reads the chains
and alone writes that a deposit was paid and what became of it. While no split
contract is published there is no row, no comment names a deposit, and the gate
does what it did before.

## Story: Pay a refundable stablecoin deposit instead of saving a card

> As a contributor without a card I want to put down $5 that comes back unless
> a maintainer rejects my work, and as a maintainer I want part of a kept one to
> reach my project, so that nobody is left out and nobody is charged twice.

### A live ask fixes where a kept deposit goes, and says so

The row is written in the same batch as an ask in the live mode, never in
another: the chains hold real money. It names the pull request's item and one
address for good, which is always Slop's fee wallet. The row also fixes whether
the project gets part (`shared`): only when the repository
[earns](../cards/shares.md) by an answer read now, has a wallet, and this UTC
month's kept parts and those of deposits now paid come to less than $100. A
kept deposit [on hold](../fees/cardDeposits.md) does not count.
Otherwise the project gets nothing. This limit is
apart from the one on card shares. The comment offers both choices, says what
each costs and where a kept deposit goes, to Slop Cash, which plans to pay
the project part of it once payouts start, or all of it to Slop Cash, and links
the deposit page. An ask that finds a saved card offers none, and neither does one
closed over the limit. A pull request asked again after its card was lost is
offered one. A row is never rewritten, and a pull request whose deposit was once
paid is not offered another. An ask that was given up before its comment takes
an unpaid row with it.

```quint
import cardGate as G from "./cardGate"
import shares as S from "../cards/shares"
import cardDeposits as F from "../fees/cardDeposits"
pure val depositCents = F::cardDepositMinor / 10000
pure val projectPartCents = depositCents * F::cardDepositBps / 10000
pure def offersDeposit(mode: G::CardMode, published: int, ask: G::AskState, paidOnce: bool): bool =
  mode == G::CardLive and published > 0 and (ask == G::Asked or ask == G::ClosedForCard) and not(paidOnce)
pure def projectGetsPart(earning: S::Earning, wallet: bool, monthCents: int): bool =
  S::tellsShare(earning, depositCents) and wallet and monthCents < S::monthlyShareCents
pure def lawOnlyLiveAsksOfferADeposit(mode: G::CardMode, published: int, ask: G::AskState, paidOnce: bool): bool =
  offersDeposit(mode, published, ask, paidOnce) implies (mode == G::CardLive and published > 0)
pure def lawNoContractOffersNothing(mode: G::CardMode, ask: G::AskState, paidOnce: bool): bool = not(offersDeposit(mode, 0, ask, paidOnce))
pure def lawNoWalletSharesNothing(earning: S::Earning, monthCents: int): bool = not(projectGetsPart(earning, false, monthCents))
pure def lawAFullMonthSharesNothing(earning: S::Earning, wallet: bool, monthCents: int): bool =
  monthCents >= S::monthlyShareCents implies not(projectGetsPart(earning, wallet, monthCents))
pure def lawThePartsAreThreeQuarters(published: int): bool = depositCents == G::rejectionCents and projectPartCents == 375
```

### A listed project's contributor may pay the deposit in SLOP at half the price

The ask then names an exact amount of SLOP beside the US$5.00: what US$2.50 buys
at the [rate](../backend/submissionFeeTerms.md) in force, rounded as every SLOP
fee is. The amount is written in the row with the ask and never changes, so a
later rate changes nothing for that pull request. It is payable on Robinhood
Chain, into the same contract, and comes back by the same rules. With no rate in
force, or while that chain's ledger is not offered, no SLOP is offered. A
repository without a project is never offered any, also when it was listed before.

A SLOP deposit counts toward the month's limit as a stablecoin one does. The
project's three quarters are paid in SLOP, and its last quarter is burned.

```quint
pure def offersSlop(depositOffered: bool, listed: bool, rateInForce: bool, chainOffered: bool): bool =
  depositOffered and listed and rateInForce and chainOffered
pure def lawOnlyAListedProjectOffersSlop(depositOffered: bool, rateInForce: bool, chainOffered: bool): bool =
  not(offersSlop(depositOffered, false, rateInForce, chainOffered))
pure def lawNoRateOffersNoSlop(depositOffered: bool, listed: bool, chainOffered: bool): bool =
  not(offersSlop(depositOffered, listed, false, chainOffered))
pure def lawSlopNeverComesAlone(listed: bool, rateInForce: bool, chainOffered: bool): bool =
  not(offersSlop(false, listed, rateInForce, chainOffered))
```

### A project can ask for cards only

Operator decision, 26 December 2026: someone with write access can turn the
deposit off for their repository, so that its contributors are only asked for a
card and never read about a stablecoin. It is on unless they turn it off. They
choose when they turn the gate on or at any time after, by the same request, and
one that does not name the choice leaves it as it was. Turning the gate off and
on again keeps it. The choice is read when Slopbot asks, so it applies to new
asks only: a deposit already offered can still be paid, and one already paid is
sent back or kept as before.

```quint
pure def offersNewDeposit(cardsOnly: bool, mode: G::CardMode, published: int, ask: G::AskState, paidOnce: bool): bool =
  not(cardsOnly) and offersDeposit(mode, published, ask, paidOnce)
pure def lawCardsOnlyOffersNoDeposit(mode: G::CardMode, published: int, ask: G::AskState, paidOnce: bool): bool =
  not(offersNewDeposit(true, mode, published, ask, paidOnce))
pure def lawTheChoiceOnlyTakesAway(mode: G::CardMode, published: int, ask: G::AskState, paidOnce: bool): bool =
  offersNewDeposit(false, mode, published, ask, paidOnce) == offersDeposit(mode, published, ask, paidOnce)
```

### A paid deposit stands in for a card on its own pull request only

While a deposit is paid and undecided its pull request counts as carded. The
ask it answers is marked, a pull request closed for want of a card is reopened
within the same limits, and the advisory review runs. The five-minute run finds
a newly paid one. It says nothing about the author's other pull requests. A pull
request is not charged to a card while its deposit is held, due back, or kept:
the [card service](../cards/charges.md) checks that when it claims and again
before it sends. Once the chain has shown the deposit back with its payer, a
card saved for that pull request can be charged for a later rejection, one that
closed after the return. A close that came too early for that gets no card
notice and ends unclear, so no comment names a charge that cannot be made.
Removing a card during the notice of a pull request that cannot be charged locks
nobody.

```quint
type DepositPaid = NotPaid | PaidWaiting | PaidDecided | PaidKept
pure def covers(paid: DepositPaid): bool = paid == PaidWaiting
pure def paidOnceOf(paid: DepositPaid): bool = paid != NotPaid
pure def holds(card: bool, paid: DepositPaid): bool = card or covers(paid)
pure def lawADecidedDepositCoversNothing(paid: DepositPaid): bool = (paid == PaidDecided or paid == PaidKept) implies not(covers(paid))
pure def lawADepositNeedsNoCard(card: bool): bool = holds(card, PaidWaiting)
```

### A deposit is kept only after a seven-day notice of its own

The notice names the day the deposit will be kept, at least seven days after the
comment. A deposit paid while a card's three-day notice runs takes the card's
place: the run ends that notice, the comment is rewritten, and seven new days
begin. A notice stands for a deposit only when it ends seven days or more after
the deposit was recorded as paid. A confirmation that a shorter notice led to
counts for nothing, and the rejection goes back to pending.

```quint
pure def noticeStands(paidAt: int, noticeEnds: int): bool = noticeEnds >= paidAt + G::depositNoticeSeconds
pure def lawACardNoticeNeverKeepsADeposit(paidAt: int, givenAt: int): bool =
  givenAt <= paidAt implies not(noticeStands(paidAt, G::noticeEnd(givenAt, false)))
pure def lawADepositNoticeStands(paidAt: int, givenAt: int): bool =
  givenAt >= paidAt implies noticeStands(paidAt, G::noticeEnd(givenAt, true))
```

### Every paid deposit gets one outcome, kept only for a confirmed rejection, and every doubt refunds

One function decides from what is stored, for every paid deposit without an
outcome, every five minutes, in every mode but off. It decides only a deposit
the chain has made final: one that a reorganisation takes away has no outcome,
and pays nothing. Paused still sends deposits back, and keeps none: a keep
cannot be undone, so it waits until the gate is live again, and one that waits
until its 42 days are over goes back.

It is kept only while the rejection is freshly confirmed after its own notice,
by the same fifteen minutes a charge has, no card was charged for the pull
request, the repository still uses the gate and Slopbot is still installed, and
the author is not on its trusted list. It goes back when the rejection was
waived, landed, unclear or expired, when the ask was settled without a
rejection, which is how a merge, an author's or a bot's close, a take-back and a
gate turned off end it, and when the pull request was already merged or closed
as it was paid. It goes back when the author is trusted, the repository left or
nobody decided for 30 days. A reopened pull request is undecided again and
keeps its deposit until then. A deposit in a notice goes back 42 days after the
ask at the latest, before its payer could reclaim it after 45.

A repository that went private ends its notice unclear, and an undecided one
waits out the 30 days. A second deposit for the same pull request never reaches
this function: the [chain reader](../fees/cardDeposits.md) refuses it. When a
card's charge was already made as the deposit was paid, the charge stands and
the deposit goes back. While one is being sent the deposit waits. A payment that
Stripe shows only after the deposit was kept goes back.

The outcome is written by one statement that repeats the facts it rests on, and
only where none is set. Nothing changes it afterwards. A waive, a merge or a
reopen after a deposit was kept cannot bring it back, and the comment says so. A
kept rejection is not read again, starts no new notice, and its pull request is
not asked again.

```quint
type Ruling = NoRuling | Ruled({ mark: G::RejectionMark })
type DepositOutcome = LeaveDeposit | RefundDeposit | KeepDeposit
type DepositFacts = { paid: bool, decided: bool, ask: G::AskState, ruling: Ruling, charge: G::ChargeHeld, final: bool, live: bool, repositoryOn: bool,
  trusted: bool, noticed: bool, noticeEnds: int, confirmedAt: int, askedAt: int, paidAt: int, now: int }
pure val depositHoldSeconds = 3628800
pure val reclaimSeconds = 3888000
pure def ruledAs(ruling: Ruling, mark: G::RejectionMark): bool = match ruling { | Ruled(held) => held.mark == mark | NoRuling => false }
pure def keepsDeposit(deposit: DepositFacts): bool =
  ruledAs(deposit.ruling, G::Confirmed) and deposit.noticed and noticeStands(deposit.paidAt, deposit.noticeEnds)
    and deposit.now >= deposit.paidAt + G::depositNoticeSeconds
    and deposit.confirmedAt <= deposit.now and deposit.now < deposit.confirmedAt + G::confirmationSeconds
pure def depositOutcome(deposit: DepositFacts): DepositOutcome =
  if (not(deposit.paid) or not(deposit.final) or deposit.decided) LeaveDeposit
  else if (deposit.charge == G::Decided or deposit.now >= deposit.askedAt + depositHoldSeconds) RefundDeposit
  else if (not(deposit.repositoryOn) or deposit.trusted) RefundDeposit
  else if (ruledAs(deposit.ruling, G::Waived) or ruledAs(deposit.ruling, G::Landed) or ruledAs(deposit.ruling, G::Unclear)
    or ruledAs(deposit.ruling, G::Expired)) RefundDeposit
  else if (ruledAs(deposit.ruling, G::Pending) or ruledAs(deposit.ruling, G::Confirmed))
    (if (deposit.live and deposit.charge == G::NotClaimed and keepsDeposit(deposit)) KeepDeposit else LeaveDeposit)
  else if (deposit.now >= deposit.askedAt + G::undecidedSeconds) RefundDeposit
  else if (deposit.ruling == NoRuling and (deposit.ask == G::Settled or deposit.ask == G::NoAsk)) RefundDeposit
  else LeaveDeposit
pure def lawAnOutcomeNeverChanges(deposit: DepositFacts): bool = deposit.decided implies depositOutcome(deposit) == LeaveDeposit
pure def lawAnUnpaidDepositHasNoOutcome(deposit: DepositFacts): bool = not(deposit.paid) implies depositOutcome(deposit) == LeaveDeposit
pure def lawADepositTheChainMayDropHasNoOutcome(deposit: DepositFacts): bool = not(deposit.final) implies depositOutcome(deposit) == LeaveDeposit
pure def lawPausedKeepsNothing(deposit: DepositFacts): bool = not(deposit.live) implies depositOutcome(deposit) != KeepDeposit
pure def lawKeptOnlyForAConfirmedRejection(deposit: DepositFacts): bool =
  depositOutcome(deposit) == KeepDeposit implies
    (ruledAs(deposit.ruling, G::Confirmed) and deposit.noticed and deposit.charge == G::NotClaimed and deposit.repositoryOn
      and not(deposit.trusted) and deposit.now >= deposit.paidAt + G::depositNoticeSeconds)
pure def lawEveryDoubtRefunds(deposit: DepositFacts): bool =
  (deposit.paid and deposit.final and not(deposit.decided) and (not(deposit.repositoryOn) or deposit.trusted or ruledAs(deposit.ruling, G::Unclear)
    or ruledAs(deposit.ruling, G::Expired) or ruledAs(deposit.ruling, G::Waived) or ruledAs(deposit.ruling, G::Landed)))
    implies depositOutcome(deposit) == RefundDeposit
pure def lawNoDepositWaitsForItsReclaim(deposit: DepositFacts): bool =
  (deposit.paid and deposit.final and not(deposit.decided) and deposit.now >= deposit.askedAt + depositHoldSeconds) implies depositOutcome(deposit) == RefundDeposit
pure def lawTheHoldEndsBeforeTheReclaim(paidAt: int, askedAt: int): bool =
  paidAt >= askedAt implies askedAt + depositHoldSeconds < paidAt + reclaimSeconds
pure def lawAChargedPullNeverLosesItsDepositToo(deposit: DepositFacts): bool =
  deposit.charge != G::NotClaimed implies depositOutcome(deposit) != KeepDeposit
```

### An admin sets the wallet a project's part goes to, and a new owner clears it

Setting it needs admin access read from GitHub at that moment and the current
[maintainer terms](../cards/shares.md) accepted for this owner. The address must
be written with the capital letters of its checksum, so a mistyped one is
refused. The zero address, the burn address, Slop's fee wallet, a listed token
and any of Slop's deposit contracts are refused, because money sent there is
lost or is Slop's. US sanctions law stops Slop from paying some people, so
setting a wallet is refused from a [blocked place](../cards/places.md), and so is
an address on the [US sanctions list](../fees/cardDeposits.md), looked up once
nothing else is wrong. When the list gives no answer nothing is stored and the
admin is asked to try again. An admin can clear the wallet at any time, from
anywhere. Every
part is paid to the wallet set when [it is paid](../fees/projectPayments.md), and
only once that wallet has been set for 7 days, so a change also moves parts that
are not paid yet. When another admin saves the address that is already set, they
become the one who set it. That counts as clearing it and setting it again: the
history gets both lines, and the 7 days start again, because payments then depend
on another person. The same admin saving it again changes nothing. A deposit whose own ask names a project's wallet keeps that
address. When the repository's owner account changes the wallet is
cleared with the opt-in. Each of these changes adds a line to a history that is
never rewritten: when, who, the old address and the new one. A clearing that
came with a new owner names nobody. Someone with write access sees the wallet, and what the
project's part of kept deposits comes to this UTC month and in total, counted
once the chain has shown the deposit kept, and each payment already made. The
wallet stays on the page while a deposit that offers a part still waits, even
when the project asks for cards only.

```quint
pure val standingContract = "0x446604d5c3Cc99c60CCE3d5C4357BC60f5b45993"
type WalletFacts = { admin: bool, accepted: bool, clearing: bool, checksummed: bool, reserved: bool, placeBlocked: bool, listing: F::ListRead }
type WalletStep = RecordWallet | ClearWallet | WalletNotAdmin | WalletPlaceBlocked | WalletTermsNeeded | WalletMistyped | WalletReserved | WalletBarred | WalletUnread
pure def walletStep(asked: WalletFacts): WalletStep =
  if (not(asked.admin)) WalletNotAdmin
  else if (asked.clearing) ClearWallet
  else if (asked.placeBlocked) WalletPlaceBlocked
  else if (not(asked.accepted)) WalletTermsNeeded
  else if (not(asked.checksummed)) WalletMistyped
  else if (asked.reserved) WalletReserved
  else if (F::screened(asked.listing) == F::ScreenHold) WalletBarred
  else if (F::screened(asked.listing) == F::ScreenWait) WalletUnread
  else RecordWallet
pure def savesWallet(sameAddress: bool, sameAdmin: bool): bool = not(sameAddress and sameAdmin)
pure def lawAnotherAdminCanTakeTheWalletOver(sameAddress: bool): bool = savesWallet(sameAddress, false)
pure def lawOnlyAnAdminMovesTheWallet(asked: WalletFacts): bool =
  (walletStep(asked) == RecordWallet or walletStep(asked) == ClearWallet) implies asked.admin
pure def lawAWalletIsNeverSlops(asked: WalletFacts): bool =
  walletStep(asked) == RecordWallet implies (asked.accepted and asked.checksummed and not(asked.reserved))
pure def lawNoBarredWalletIsRecorded(asked: WalletFacts): bool =
  walletStep(asked) == RecordWallet implies (not(asked.placeBlocked) and asked.listing == F::ListedNo)
pure def lawAWalletCanAlwaysBeCleared(asked: WalletFacts): bool =
  (asked.admin and asked.clearing) implies walletStep(asked) == ClearWallet
```

### Just before a payment, Slopbot says whether the wallet's owner and admin still stand

The Worker that [pays projects](../fees/projectPayments.md) cannot read GitHub,
so it asks Slopbot right before it signs. Slopbot reads the repository by its ID
and the access of the person who set the wallet, live, and stores nothing. They
stand when the repository still belongs to the owner account its opt-in names and
that person is an admin there now. Any other owner or access does not stand. When
GitHub does not answer in full, when Slopbot is no longer installed or when the
project has no opt-in, the answer is unread, and the payment waits. Only a Worker
bound to Slopbot can ask.

```quint
type StandingRead = { ownerRead: bool, sameOwner: bool, accessRead: bool, admin: bool }
type Standing = Stands | Gone | StandingUnread
pure def standingOf(standing: StandingRead): Standing =
  if (not(standing.ownerRead)) StandingUnread
  else if (not(standing.sameOwner)) Gone
  else if (not(standing.accessRead)) StandingUnread
  else if (standing.admin) Stands else Gone
pure def lawOnlyAnAdminUnderTheSameOwnerStands(standing: StandingRead): bool =
  standingOf(standing) == Stands iff (standing.ownerRead and standing.sameOwner and standing.accessRead and standing.admin)
pure val standingValues = tuples(Set(true, false), Set(true, false), Set(true, false), Set(true, false))
  .map(((ownerSeen, same, accessSeen, isAdmin)) => { ownerRead: ownerSeen, sameOwner: same, accessRead: accessSeen, admin: isAdmin })
```

### Samples cover each deposit, ruling and wallet

```quint
pure val publishedValues = Set(0, 1, 2)
pure val monthCentsValues = Set(0, 375, 9999, 10000, 10125)
pure val paidAtValues = Set(1000000)
pure val givenAtValues = Set(740800, 999999, 1000000, 1100000)
pure val askedAtValues = Set(900000, 1000000)
pure val rulingValues = Set(NoRuling, Ruled({ mark: G::Pending }), Ruled({ mark: G::Confirmed }), Ruled({ mark: G::Waived }), Ruled({ mark: G::Reopened }),
  Ruled({ mark: G::Landed }), Ruled({ mark: G::Unclear }), Ruled({ mark: G::Expired }))
pure val depositBase: DepositFacts = { paid: true, decided: false, ask: G::Settled, ruling: Ruled({ mark: G::Confirmed }), charge: G::NotClaimed,
  final: true, live: true, repositoryOn: true, trusted: false, noticed: true, noticeEnds: 1700000, confirmedAt: 1700000, askedAt: 900000, paidAt: 1000000, now: 1700100 }
pure val depositValues = rulingValues.map(ruling => { ...depositBase, ruling: ruling })
  .union(rulingValues.map(ruling => { ...depositBase, ruling: ruling, now: 4528800 }))
  .union(Set({ ...depositBase, paid: false }, { ...depositBase, final: false }, { ...depositBase, final: false, now: 4528800 }, { ...depositBase, live: false }, { ...depositBase, live: false, now: 4528800 }, { ...depositBase, decided: true }, { ...depositBase, charge: G::BeingSent }, { ...depositBase, charge: G::Decided },
    { ...depositBase, repositoryOn: false }, { ...depositBase, trusted: true }, { ...depositBase, noticed: false }, { ...depositBase, noticeEnds: 1604799 },
    { ...depositBase, now: 1700900 }, { ...depositBase, now: 1604799, confirmedAt: 1604700 }, { ...depositBase, ruling: NoRuling, ask: G::Asked },
    { ...depositBase, ruling: NoRuling, ask: G::Carded }, { ...depositBase, ruling: NoRuling, ask: G::ClosedForCard }, { ...depositBase, ruling: NoRuling, ask: G::NoAsk },
    { ...depositBase, ruling: NoRuling, ask: G::Carded, now: 3492000 }, { ...depositBase, ruling: Ruled({ mark: G::Reopened }), ask: G::Carded, now: 3492000 },
    { ...depositBase, ruling: Ruled({ mark: G::Pending }), now: 3492000 }))
pure val walletBase: WalletFacts = { admin: true, accepted: true, clearing: false, checksummed: true, reserved: false, placeBlocked: false, listing: F::ListedNo }
pure val askedValues = Set(walletBase, { ...walletBase, admin: false }, { ...walletBase, admin: false, clearing: true }, { ...walletBase, clearing: true },
  { ...walletBase, accepted: false }, { ...walletBase, accepted: false, clearing: true }, { ...walletBase, checksummed: false }, { ...walletBase, reserved: true },
  { ...walletBase, placeBlocked: true }, { ...walletBase, placeBlocked: true, clearing: true }, { ...walletBase, listing: F::ListedYes }, { ...walletBase, listing: F::ListUnread },
  { ...walletBase, listing: F::ListUnread, clearing: true })
```
