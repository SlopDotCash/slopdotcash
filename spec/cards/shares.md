# Project share

Operator decision, 24 December 2026: a project that opted in gets 75% of what
is left of a $5 rejection after Stripe's fee, at most $100 a month, and Slop
Cash keeps the rest. Merged work still costs nothing, and Slopbot stays free
for a project that gets no share.

Slopbot decides which repositories earn and keeps that in `card_earnings`. It
writes on each [ask](../slopbot/cardGate.md) whether the contributor was told of
the share. The [card service](./charges.md) writes one row in `card_shares` for
each paid charge. A share is a record of what waits for the project, and
[payouts](./payouts.md) say when it is paid.

## Story: Record a project's share of a rejection its contributor paid for

> As a maintainer who spends time on work I reject, I want part of what it
> costs the contributor to wait for my project, only where the contributor was
> told and the repository is a real one, so that the money is fair to both of us.

### Only a repository's admin opts in, and an opt-in ends with the owner

Someone with admin access to the repository turns the share on by accepting the
current version of the maintainer terms. Write access is not enough. When
GitHub cannot say who is an admin, nothing changes.

Another admin can take the share over by accepting the same terms, at any time
and for any reason. From then on that admin is the one who turned it on, also
for the parts recorded before. [Payouts](./payouts.md) of either kind that wait
for the earlier admin are judged by the new one. The page never says whether
anyone is on hold (operator decision, 26 December 2026).

The opt-in belongs to the
account that owned the repository then. When the owner account changes, the
stored opt-in is cleared. A repository that moves away and comes back needs an
admin to opt in again. Every acceptance is also written to
`card_earning_acceptances`: the repository, its owner then, the version, the
admin's account number and login, and the time. Nothing there is changed or
deleted, so a new version, another admin or a new owner never hides an earlier
acceptance.

```quint
import cardGate as G from "../slopbot/cardGate"
import charges as C from "./charges"
type OptInAnswer = OptedIn | NotAdmin | AdminUnread | MaintainerTermsMoved
pure val maintainerTermsVersion = "2027-01-02"
pure def optInAnswer(admin: G::Fact, currentTerms: bool): OptInAnswer =
  if (admin == G::FactUnknown) AdminUnread
  else if (admin == G::FactNo) NotAdmin
  else if (not(currentTerms)) MaintainerTermsMoved
  else OptedIn
pure def lawOnlyAnAdminOptsIn(admin: G::Fact, currentTerms: bool): bool =
  optInAnswer(admin, currentTerms) == OptedIn implies (admin == G::FactYes and currentTerms)
pure def changesWhoOptedIn(answer: OptInAnswer, sameAdmin: bool, sameTerms: bool): bool =
  answer == OptedIn and not(sameAdmin and sameTerms)
pure def lawAnotherAdminTakesOver(admin: G::Fact, sameTerms: bool): bool =
  changesWhoOptedIn(optInAnswer(admin, true), false, sameTerms) iff admin == G::FactYes
pure def lawTheSameAdminChangesNothing(answer: OptInAnswer): bool = not(changesWhoOptedIn(answer, true, true))
```

### Nobody turns the share on from a place US sanctions law bars us from paying

Someone in one of the [blocked places](./places.md) cannot turn the share on,
because it would promise a payment the law bars. The place is read from the
request that asks, and an unknown one is allowed. Nothing is recorded. The
maintainer terms say that accepting them confirms the law does not bar us from
paying that person.

```quint
import places as P from "./places"
pure def mayTurnOnFrom(place: P::Place): bool = not(P::placeBlocked(place))
pure def lawAnUnknownPlaceMayTurnOn(region: str): bool = mayTurnOnFrom({ country: "", region: region })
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
  earningOf(optedIn, sameOwner, ageSeconds, people, readable) == Earns iff
    (optedIn and sameOwner and ageSeconds >= earningAgeSeconds and people >= earningPeople and readable)
pure def lawANewOwnerStopsTheEarning(optedIn: bool, ageSeconds: int, people: int, readable: bool): bool =
  earningOf(optedIn, false, ageSeconds, people, readable) != Earns
```

### The contributor is told of the share on the ask, only when the repository earns

The ask's comment names the price. Where the repository earns it adds "The
project gets part of that." An answer that is unknown tells nobody. An ask at
the earlier $2 tells nobody either, because its charge shares nothing. The ask
keeps what it said, and the share of its charge follows that, whatever the
repository does later. The comment on a pull request closed over the limit names
no price, so its ask tells nobody.

```quint
pure def tellsShare(earning: Earning, askCents: int): bool = earning == Earns and askCents == G::rejectionCents
pure def lawAnUnreadGitHubTellsNobody(optedIn: bool, sameOwner: bool, ageSeconds: int, people: int, askCents: int): bool =
  not(tellsShare(earningOf(optedIn, sameOwner, ageSeconds, people, false), askCents))
pure def lawTheEarlierPriceTellsNobody(earning: Earning): bool = not(tellsShare(earning, G::oldRejectionCents))
```

### A contributor sees how often the project merges, from five decided pull requests on

The card page says how many of the last 20 decided pull requests whose
contributor had saved a card were merged. A pull request nobody saved a card for
is left out, because it can only ever show as merged. A merge counts when the
ask was carded, the pull request had already been rejected, or its author's card
was active or its [deposit](../slopbot/cardDeposits.md) paid when it was merged. A pull request is decided when it was merged or
has a rejection that is pending, confirmed, waived or landed. Landed work counts as
merged, and the other three as not merged: a waive forgives the price, not the
decision. A waive on a pull request nobody closed is no rejection yet. A
rejection that was reopened, is unclear or expired does not count.
With fewer than five decided the page says nothing.

```quint
pure val recordPulls = 20
pure val recordMinimum = 5
pure def recordShown(decided: int): bool = decided >= recordMinimum
type RecordEntry = CountsAsMerged | CountsAsRejected | NotDecided
pure def cardWasSaved(ask: G::AskState, rejected: bool, cardThen: bool): bool = ask == G::Carded or rejected or cardThen
pure def recordEntry(mark: G::RejectionMark, saved: bool): RecordEntry =
  if (not(saved)) NotDecided
  else if (mark == G::Landed) CountsAsMerged
  else if (Set(G::Pending, G::Confirmed, G::Waived).contains(mark)) CountsAsRejected
  else NotDecided
pure def lawARejectionInForceCounts(mark: G::RejectionMark): bool = G::mayConfirm(mark) implies recordEntry(mark, true) == CountsAsRejected
pure def lawAnUndecidedRejectionIsLeftOut(mark: G::RejectionMark): bool =
  recordEntry(mark, true) == NotDecided iff Set(G::Reopened, G::Unclear, G::Expired).contains(mark)
pure def lawWithoutACardNothingCounts(mark: G::RejectionMark, ask: G::AskState): bool =
  ask != G::Carded implies recordEntry(mark, cardWasSaved(ask, false, false)) == NotDecided
```

### The share is 75% of what is left after Stripe's fee, and stops at $100 a month

The share is rounded down to a cent. A month is the UTC month in which the
charge was made, and counts the repository's shares of the same mode that were
not cancelled, so a test share never uses up live room. The share that reaches
$100 is cut to fit, and later ones that month get nothing.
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

### A charge shares nothing when its price is old, nobody was told, the card is linked, disputes pause it, the month is full or nothing is left

The first reason that applies is kept with the charge. A $2 charge shares
nothing. Neither does one whose ask did not tell the contributor. A linked card
means the contributor used a card that the closer or the admin who opted in
also saved. Two of the repository's charges disputed within the last 90 days
pause its new shares, and the pause ends by itself. Only charges of the same mode
count, so a test dispute never pauses live shares. When Stripe's fee leaves less
than a cent to share, that is the reason, and no share of zero waits.

```quint
type ShareAnswer = ShareWaits | NotSharedOldPrice | NotSharedNotTold | NotSharedLinked | NotSharedPaused | NotSharedCap | NotSharedNothingLeft
pure val pauseDisputes = 2
pure val pauseSeconds = 7776000
pure def countsForPause(disputedAt: int, now: int): bool = now < disputedAt + pauseSeconds
pure def shareAnswer(gross: int, told: bool, linked: bool, disputes: int, monthSoFar: int, fee: int): ShareAnswer =
  if (gross < G::rejectionCents) NotSharedOldPrice
  else if (not(told)) NotSharedNotTold
  else if (linked) NotSharedLinked
  else if (disputes >= pauseDisputes) NotSharedPaused
  else if (monthSoFar >= monthlyShareCents) NotSharedCap
  else if (shareCents(gross, fee, monthSoFar) <= 0) NotSharedNothingLeft
  else ShareWaits
pure def lawOldPriceSharesNothing(told: bool, linked: bool, disputes: int, monthSoFar: int, fee: int): bool =
  shareAnswer(G::oldRejectionCents, told, linked, disputes, monthSoFar, fee) == NotSharedOldPrice
pure def lawNotToldSharesNothing(gross: int, linked: bool, disputes: int, monthSoFar: int, fee: int): bool =
  shareAnswer(gross, false, linked, disputes, monthSoFar, fee) != ShareWaits
pure def lawAShareWaitsOnlyWithoutAReason(gross: int, told: bool, linked: bool, disputes: int, monthSoFar: int, fee: int): bool =
  shareAnswer(gross, told, linked, disputes, monthSoFar, fee) == ShareWaits iff
    (gross >= G::rejectionCents and told and not(linked) and disputes < pauseDisputes and shareCents(gross, fee, monthSoFar) > 0)
pure def lawADisputeCountsToItsLastSecond(disputedAt: int): bool = countsForPause(disputedAt, disputedAt + pauseSeconds - 1)
pure def lawAPauseEndsByItself(disputedAt: int): bool = not(countsForPause(disputedAt, disputedAt + pauseSeconds))
```

### Shares are recorded in a step of their own, once, and never on a guessed fee

The card service records shares after its charges and refunds, and a fault here
stops neither. A charge gets one row, only while it is paid, its rejection
still stands, no refund of it has failed, its bank has opened no inquiry about
it and the contributor has not asked for the money back. A failed refund counts
whoever made it, one made by hand at Stripe included, because the money is still
due to the contributor. When Stripe has not said its fee yet, nothing is written
and the next run looks again.

```quint
type ShareStep = RecordShare | WaitForFee | LeaveShare
pure def standingCharge(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool): bool =
  held == C::Paid and not(C::goesBack(mark)) and not(refundFailed) and not(inquired) and not(refundAsked)
pure def shareStep(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool, recorded: bool, feeKnown: bool): ShareStep =
  if (recorded or not(standingCharge(held, mark, refundFailed, inquired, refundAsked))) LeaveShare
  else if (not(feeKnown)) WaitForFee
  else RecordShare
pure def lawAMissingFeeIsNeverGuessed(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool, recorded: bool): bool =
  shareStep(held, mark, refundFailed, inquired, refundAsked, recorded, false) != RecordShare
pure def lawAChargeIsSharedOnce(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool, feeKnown: bool): bool =
  shareStep(held, mark, refundFailed, inquired, refundAsked, true, feeKnown) == LeaveShare
pure def lawMoneyThatGoesBackSharesNothing(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool, recorded: bool, feeKnown: bool): bool =
  (held == C::Refunded or held == C::Disputed or mark != G::Confirmed or refundFailed or inquired or refundAsked) implies
    shareStep(held, mark, refundFailed, inquired, refundAsked, recorded, feeKnown) == LeaveShare
```

### A share is cancelled when its charge goes back, is disputed or no longer stands

A share is cancelled when its charge was refunded or disputed, when a refund of
it failed, whoever made it, when its bank opened an inquiry about it or the
contributor asked for that refund, or when its rejection was waived, landed,
reopened or ended any other way. A cancelled share stays cancelled. An inquiry
that closes in our favour changes nothing: the charge keeps the mark of it,
because we chose to give the money back, so its cancelled share stays cancelled
and a charge with no share yet never gets one.

```quint
type ShareState = NoShare | Waiting | Cancelled
pure def afterCharge(share: ShareState, held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool): ShareState =
  if (share == Waiting and not(standingCharge(held, mark, refundFailed, inquired, refundAsked))) Cancelled else share
pure def lawAWaitingShareHasAStandingCharge(share: ShareState, held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool): bool =
  afterCharge(share, held, mark, refundFailed, inquired, refundAsked) == Waiting implies (held == C::Paid and mark == G::Confirmed and not(refundFailed) and not(inquired) and not(refundAsked))
pure def lawACancelledShareStays(held: C::ChargeState, mark: G::RejectionMark, refundFailed: bool, inquired: bool, refundAsked: bool): bool =
  afterCharge(Cancelled, held, mark, refundFailed, inquired, refundAsked) == Cancelled
```

### Samples cover each reason and edge

```quint
pure val ageSecondsValues = Set(0, 15811199, 15811200)
pure val peopleValues = Set(0, 2, 3, 4)
pure val grossValues = Set(200, 500)
pure val askCentsValues = Set(200, 500)
pure val feeValues = Set(0, 36, 45, 57, 498, 499, 500, 501)
pure val monthSoFarValues = Set(0, 9659, 9660, 9800, 9999, 10000)
pure val disputesValues = Set(0, 1, 2, 3)
pure val disputedAtValues = Set(1000000)
```
