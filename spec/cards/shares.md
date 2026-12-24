# Project share

Operator decision, 24 December 2026: a project that opted in gets 75% of what
is left of a $5 rejection after Stripe's fee, at most $100 a month, and Slop
Cash keeps the rest. Merged work still costs nothing, and Slopbot stays free
for a project that gets no share.

Slopbot decides which repositories earn and keeps that in `card_earnings`. It
writes on each [ask](../slopbot/cardGate.md) whether the contributor was told of
the share. The [card service](./charges.md) writes one row in `card_shares` for
each paid charge. No money goes out yet: a share is a record of what waits for
the project.

## Story: Record a project's share of a rejection its contributor paid for

> As a maintainer who spends time on work I reject, I want part of what it
> costs the contributor to wait for my project, only where the contributor was
> told and the repository is a real one, so that the money is fair to both of us.

### Only a repository's admin opts in, and an opt-in ends with the owner

Someone with admin access to the repository turns the share on by accepting the
current version of the maintainer terms. Write access is not enough. When
GitHub cannot say who is an admin, nothing changes. The opt-in belongs to the
account that owned the repository then. When the owner account changes, the
repository stops earning until an admin opts in again.

```quint
import cardGate as G from "../slopbot/cardGate"
import charges as C from "./charges"
type OptInAnswer = OptedIn | NotAdmin | AdminUnread | MaintainerTermsMoved
pure val maintainerTermsVersion = "2027-01-05"
pure def optInAnswer(admin: G::Fact, currentTerms: bool): OptInAnswer =
  if (admin == G::FactUnknown) AdminUnread
  else if (admin == G::FactNo) NotAdmin
  else if (not(currentTerms)) MaintainerTermsMoved
  else OptedIn
pure def lawOnlyAnAdminOptsIn(admin: G::Fact, currentTerms: bool): bool =
  optInAnswer(admin, currentTerms) == OptedIn implies (admin == G::FactYes and currentTerms)
```

### A repository earns at 183 days with merged work from three outside people

Bots, the owner, members and collaborators are not outside people, and one
person counts once however much of their work was merged. A repository that
does not qualify is told why before it is asked to opt in, and still uses
Slopbot. When GitHub cannot be read, the answer is unknown.

```quint
type Earning = Earns | TooNew | TooFewPeople | NotOptedIn | EarningUnknown
pure val earningAgeSeconds = 15811200
pure val earningPeople = 3
pure def earningOf(optedIn: bool, sameOwner: bool, ageSeconds: int, people: int, readable: bool): Earning =
  if (not(readable)) EarningUnknown
  else if (ageSeconds < earningAgeSeconds) TooNew
  else if (people < earningPeople) TooFewPeople
  else if (not(optedIn) or not(sameOwner)) NotOptedIn
  else Earns
pure def lawEarnsOnlyWhenEveryFactHolds(optedIn: bool, sameOwner: bool, ageSeconds: int, people: int, readable: bool): bool =
  earningOf(optedIn, sameOwner, ageSeconds, people, readable) == Earns implies
    (optedIn and sameOwner and ageSeconds >= earningAgeSeconds and people >= earningPeople and readable)
pure def lawANewOwnerStopsTheEarning(optedIn: bool, ageSeconds: int, people: int, readable: bool): bool =
  earningOf(optedIn, false, ageSeconds, people, readable) != Earns
```

### The contributor is told of the share on the ask, only when the repository earns

The ask's comment names the price. Where the repository earns it adds "The
project gets part of that." An answer that is unknown tells nobody. The ask
keeps what it said, and the share of its charge follows that, whatever the
repository does later.

```quint
pure def tellsShare(earning: Earning): bool = earning == Earns
pure def lawAnUnknownAnswerTellsNobody(earning: Earning): bool = earning == EarningUnknown implies not(tellsShare(earning))
```

### A contributor sees how often the project merges, from five decided pull requests on

The card page says how many of the last 20 decided pull requests that needed a
card were merged. Decided means merged, landed another way, or rejected by a
maintainer, also when the rejection was waived. Landed work counts as merged.
With fewer than five decided the page says nothing.

```quint
pure val recordPulls = 20
pure val recordMinimum = 5
pure def recordShown(decided: int): bool = decided >= recordMinimum
pure def lawAShortRecordIsNotShown(decided: int): bool = decided < recordMinimum implies not(recordShown(decided))
```

### The share is 75% of what is left after Stripe's fee, and stops at $100 a month

The share is rounded down to a cent. A month is the UTC month in which the
charge was made, and counts the repository's shares that were not cancelled. The
share that reaches $100 is cut to fit, and later ones that month get nothing.
A share waits 60 days from its charge before it is ready.

```quint
pure val shareBasisPoints = 7500
pure val monthlyShareCents = 10000
pure val shareWaitSeconds = 5184000
pure def shareCents(gross: int, fee: int, monthSoFar: int): int =
  val net = gross - fee
  val share = if (net > 0) net * shareBasisPoints / 10000 else 0
  val room = if (monthSoFar < monthlyShareCents) monthlyShareCents - monthSoFar else 0
  if (share < room) share else room
pure def lawShareNeverPassesNet(gross: int, fee: int, monthSoFar: int): bool =
  gross >= fee implies shareCents(gross, fee, monthSoFar) <= gross - fee
pure def lawShareIsNeverNegative(gross: int, fee: int, monthSoFar: int): bool = shareCents(gross, fee, monthSoFar) >= 0
pure def lawMonthNeverPassesCap(gross: int, fee: int, monthSoFar: int): bool =
  monthSoFar <= monthlyShareCents implies monthSoFar + shareCents(gross, fee, monthSoFar) <= monthlyShareCents
pure def lawAFiveDollarChargeShares(gross: int, fee: int, monthSoFar: int): bool =
  (gross == 500 and fee == 45) implies
    ((monthSoFar == 0 implies shareCents(gross, fee, monthSoFar) == 341)
      and (monthSoFar == 9800 implies shareCents(gross, fee, monthSoFar) == 200)
      and (monthSoFar == 10000 implies shareCents(gross, fee, monthSoFar) == 0))
```

### A charge shares nothing when its price is old, nobody was told, the card is linked, disputes pause it or the month is full

The first reason that applies is kept with the charge. A $2 charge shares
nothing. Neither does one whose ask did not tell the contributor. A linked card
means the contributor used a card that the closer or the admin who opted in
also saved. Two of the repository's charges disputed within the last 90 days
pause its new shares, and the pause ends by itself.

```quint
type ShareAnswer = ShareWaits | NotSharedOldPrice | NotSharedNotTold | NotSharedLinked | NotSharedPaused | NotSharedCap
pure val pauseDisputes = 2
pure val pauseSeconds = 7776000
pure def countsForPause(disputedAt: int, now: int): bool = now < disputedAt + pauseSeconds
pure def shareAnswer(gross: int, told: bool, linked: bool, disputes: int, monthSoFar: int): ShareAnswer =
  if (gross < G::rejectionCents) NotSharedOldPrice
  else if (not(told)) NotSharedNotTold
  else if (linked) NotSharedLinked
  else if (disputes >= pauseDisputes) NotSharedPaused
  else if (monthSoFar >= monthlyShareCents) NotSharedCap
  else ShareWaits
pure def lawOldPriceSharesNothing(told: bool, linked: bool, disputes: int, monthSoFar: int): bool =
  shareAnswer(G::oldRejectionCents, told, linked, disputes, monthSoFar) == NotSharedOldPrice
pure def lawNotToldSharesNothing(gross: int, linked: bool, disputes: int, monthSoFar: int): bool =
  shareAnswer(gross, false, linked, disputes, monthSoFar) != ShareWaits
pure def lawAShareWaitsOnlyWithoutAReason(gross: int, told: bool, linked: bool, disputes: int, monthSoFar: int): bool =
  shareAnswer(gross, told, linked, disputes, monthSoFar) == ShareWaits implies
    (gross >= G::rejectionCents and told and not(linked) and disputes < pauseDisputes and monthSoFar < monthlyShareCents)
pure def lawAPauseEndsByItself(disputedAt: int): bool = not(countsForPause(disputedAt, disputedAt + pauseSeconds))
```

### Shares are recorded in a step of their own, once, and never on a guessed fee

The card service records shares after its charges and refunds, and a fault here
stops neither. A charge gets one row, only while it is paid and its rejection
still stands. When Stripe has not said its fee yet, nothing is written and the
next run looks again.

```quint
type ShareStep = RecordShare | WaitForFee | LeaveShare
pure def standingCharge(held: C::ChargeState, mark: G::RejectionMark): bool = held == C::Paid and not(C::goesBack(mark))
pure def shareStep(held: C::ChargeState, mark: G::RejectionMark, recorded: bool, feeKnown: bool): ShareStep =
  if (recorded or not(standingCharge(held, mark))) LeaveShare
  else if (not(feeKnown)) WaitForFee
  else RecordShare
pure def lawAMissingFeeIsNeverGuessed(held: C::ChargeState, mark: G::RejectionMark, recorded: bool): bool =
  shareStep(held, mark, recorded, false) != RecordShare
pure def lawAChargeIsSharedOnce(held: C::ChargeState, mark: G::RejectionMark, feeKnown: bool): bool =
  shareStep(held, mark, true, feeKnown) == LeaveShare
pure def lawMoneyThatWentBackSharesNothing(held: C::ChargeState, mark: G::RejectionMark, recorded: bool, feeKnown: bool): bool =
  (held == C::Refunded or held == C::Disputed or mark != G::Confirmed) implies shareStep(held, mark, recorded, feeKnown) == LeaveShare
```

### A share is cancelled when its charge goes back, is disputed or no longer stands

A share is cancelled when its charge was refunded or disputed, or when its
rejection was waived, landed, reopened or ended any other way. A cancelled share
stays cancelled.

```quint
type ShareState = NoShare | Waiting | Cancelled
pure def afterCharge(share: ShareState, held: C::ChargeState, mark: G::RejectionMark): ShareState =
  if (share == Waiting and not(standingCharge(held, mark))) Cancelled else share
pure def lawAWaitingShareHasAStandingCharge(share: ShareState, held: C::ChargeState, mark: G::RejectionMark): bool =
  afterCharge(share, held, mark) == Waiting implies (held == C::Paid and mark == G::Confirmed)
pure def lawACancelledShareStays(held: C::ChargeState, mark: G::RejectionMark): bool = afterCharge(Cancelled, held, mark) == Cancelled
```

### Samples cover each reason and edge

```quint
pure val ageSecondsValues = Set(0, 15811199, 15811200)
pure val peopleValues = Set(0, 2, 3, 4)
pure val decidedValues = Set(0, 4, 5, 20)
pure val grossValues = Set(200, 500)
pure val feeValues = Set(0, 36, 45, 57, 500, 501)
pure val monthSoFarValues = Set(0, 9659, 9660, 9800, 9999, 10000)
pure val disputesValues = Set(0, 1, 2, 3)
pure val disputedAtValues = Set(1000000)
```
