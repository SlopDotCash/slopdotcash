# Payouts of a project's share

Operator decision, 26 December 2026: Rowoon Inc. pays each project its
[share](./shares.md) of what rejected work cost, by bank transfer through Stripe
Global Payouts, out of its own money. Nobody's payment is passed on. An admin of
the repository says which person is paid, and that person gives their bank
details on Stripe's own page.

The [card service](./charges.md) does all of it, with a Stripe key that can do
nothing but this. The key that charges cards cannot pay anyone. What stops a
project from being paid twice is our own record, written before Stripe is asked.

## Story: Pay a project its share once a month, and never twice

> As a maintainer whose project has shares that are ready, I want them to reach
> one bank account I chose, once a month, so that I do not have to ask for them.

### Payouts have their own switch, and recording sends nothing

The switch is `off`, `record` or `live`. Production is on `record`: on the 1st
the service writes what it would pay each project and what still stands in the
way, and sends nothing. Moving to `live` is one line of settings, and the
sentence in the maintainer terms that says whether payouts have started changes
with it. A test refuses one without the other.

A key works only for its own money, so a test key never pays live shares. In
`live` the key, the account the money leaves from and the secret for Stripe's
notices all have to be there, or nothing is sent. None of them is needed on
`off` or `record`. Where the key is there on `record`, a payee can already give
their details, and a payment sent earlier is still followed. When the cards are
paused, nothing new is sent and what was sent is still followed.

```quint
import charges as C from "./charges"
type PayoutMode = PayoutsOff | PayoutsRecord | PayoutsLive
type PayoutPower = NoPayouts | NotesOnly | NotesAndReads | ReadsOnly | SendsPayouts | PayoutsMisconfigured
pure def keyFits(key: C::KeyKind, money: C::Money): bool =
  (key == C::LiveKey and money == C::LiveMoney) or (key == C::TestKey and money == C::TestMoney)
pure def payoutPower(mode: PayoutMode, cards: C::Readiness, money: C::Money, key: C::KeyKind, account: bool, noticeSecret: bool): PayoutPower =
  if (mode == PayoutsOff or money == C::NoMoney or not(C::returnsMoney(cards))) NoPayouts
  else if (mode == PayoutsRecord) (if (keyFits(key, money)) NotesAndReads else NotesOnly)
  else if (not(keyFits(key, money)) or not(account) or not(noticeSecret)) PayoutsMisconfigured
  else if (cards != C::Ready) ReadsOnly
  else SendsPayouts
pure def mayNote(power: PayoutPower): bool = power == NotesOnly or power == NotesAndReads
pure def readsStripe(power: PayoutPower): bool = Set(NotesAndReads, ReadsOnly, SendsPayouts).contains(power)
pure def lawOnlyLiveSends(mode: PayoutMode, cards: C::Readiness, money: C::Money, key: C::KeyKind, account: bool, noticeSecret: bool): bool =
  payoutPower(mode, cards, money, key, account, noticeSecret) == SendsPayouts implies
    (mode == PayoutsLive and cards == C::Ready and keyFits(key, money) and account and noticeSecret)
pure def lawAMissingKeyStopsNothingBeforeLive(mode: PayoutMode, cards: C::Readiness, money: C::Money, account: bool, noticeSecret: bool): bool =
  mode != PayoutsLive implies payoutPower(mode, cards, money, C::NoKey, account, noticeSecret) != PayoutsMisconfigured
pure def lawATestKeyNeverPaysLiveShares(mode: PayoutMode, cards: C::Readiness, account: bool, noticeSecret: bool): bool =
  not(readsStripe(payoutPower(mode, cards, C::LiveMoney, C::TestKey, account, noticeSecret)))
```

### An admin picks who is paid, and only that person gives bank details

The payee is one GitHub account. Naming one needs admin access read from GitHub
at that moment, the share turned on for the current owner, and the current
maintainer terms, which the admin accepts in the same step. It is refused from a
[blocked place](./places.md). An admin can remove the payee at any time, from
anywhere. When the repository's owner account changes, the payee is removed with
the opt-in. Every change adds a line to a history that is never rewritten.

Only the payee, signed in as that account, can open Stripe's page, and not from
a blocked place. They first say which country they are in, whether they are a
person or a company, and the email address Stripe should use. The address goes
to Stripe and is not kept. A link works once and for a few minutes, so a new one
is made each time they press the button, and it is never sent by email. We keep
Stripe's own references, the country, whether it is a person or a company, and
the name, which is checked against the US sanctions list. We never see the bank
account. One person has one record at Stripe, whichever projects name them.

```quint
import places as P from "./places"
type PayeeStep = RecordPayee | ClearPayee | PayeeNotAdmin | PayeePlaceBlocked | PayeeShareOff | PayeeTermsMoved | PayeeUnknown
type OpenStep = OpenStripe | OpenNotOn | OpenNotPayee | OpenPlaceBlocked | OpenCountryUnserved
pure val payoutCountries = Set("US", "CA", "GB", "CH", "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS",
  "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE")
pure def countryServed(country: str): bool = payoutCountries.contains(country) and not(P::countryBlocked(country))
pure def payeeStep(admin: bool, clearing: bool, placeBlocked: bool, sharing: bool, currentTerms: bool, person: bool): PayeeStep =
  if (not(admin)) PayeeNotAdmin
  else if (clearing) ClearPayee
  else if (placeBlocked) PayeePlaceBlocked
  else if (not(sharing)) PayeeShareOff
  else if (not(currentTerms)) PayeeTermsMoved
  else if (not(person)) PayeeUnknown
  else RecordPayee
pure def openStep(power: PayoutPower, isPayee: bool, placeBlocked: bool, served: bool): OpenStep =
  if (not(readsStripe(power))) OpenNotOn
  else if (not(isPayee)) OpenNotPayee
  else if (placeBlocked) OpenPlaceBlocked
  else if (not(served)) OpenCountryUnserved
  else OpenStripe
pure def lawOnlyAnAdminChangesThePayee(admin: bool, clearing: bool, placeBlocked: bool, sharing: bool, currentTerms: bool, person: bool): bool =
  Set(RecordPayee, ClearPayee).contains(payeeStep(admin, clearing, placeBlocked, sharing, currentTerms, person)) implies admin
pure def lawAPayeeCanAlwaysBeRemoved(placeBlocked: bool, sharing: bool, currentTerms: bool, person: bool): bool =
  payeeStep(true, true, placeBlocked, sharing, currentTerms, person) == ClearPayee
pure def lawOnlyThePayeeOpensStripe(power: PayoutPower, isPayee: bool, placeBlocked: bool, served: bool): bool =
  openStep(power, isPayee, placeBlocked, served) == OpenStripe implies (isPayee and not(placeBlocked) and served and readsStripe(power))
pure def lawNoBlockedCountryIsServed(country: str): bool = P::countryBlocked(country) implies not(countryServed(country))
```

### What Stripe says about a payee is read again before every payment, and a change waits 7 days

Someone who gets into an admin's account could send the money to themselves. So
a payee is paid only after 7 days without a change. Another payee, another bank
account, another name and another country each start the 7 days again. The
service asks Stripe when Stripe says something changed, every 10 minutes for a
day after the payee opened Stripe's page, once a day, and again right before a
payment. A change found right before a payment stops that payment.

A payee is ready when Stripe says that they can be paid by bank transfer and
that they have a bank account it can pay. Where they have more than one, the
newest is used. A payee whose own country, address or bank is in a country on
the blocked list is never ready.

```quint
type PayeeState = DetailsMissing | DetailsChecking | PayeeReady | PayeeBarred
pure val payeeSettleSeconds = 604800
pure val payeeWatchSeconds = 86400
pure val payeeLookSeconds = 600
pure def payeeState(opened: bool, active: bool, bankAccount: bool, blocked: bool): PayeeState =
  if (blocked) PayeeBarred
  else if (not(opened)) DetailsMissing
  else if (active and bankAccount) PayeeReady
  else DetailsChecking
pure def payeeSettled(changedAt: int, now: int): bool = now >= changedAt + payeeSettleSeconds
pure def payeeLooksAgain(sinceOpened: int, sinceLooked: int): bool =
  sinceLooked >= payeeWatchSeconds or (sinceOpened < payeeWatchSeconds and sinceLooked >= payeeLookSeconds)
pure def lawABlockedPayeeIsNeverReady(opened: bool, active: bool, bankAccount: bool): bool =
  payeeState(opened, active, bankAccount, true) == PayeeBarred
pure def lawReadyNeedsBoth(opened: bool, active: bool, bankAccount: bool, blocked: bool): bool =
  payeeState(opened, active, bankAccount, blocked) == PayeeReady iff (opened and active and bankAccount and not(blocked))
pure def lawTheWaitIsSevenDays(changedAt: int): bool =
  payeeSettled(changedAt, changedAt + 604800) and not(payeeSettled(changedAt, changedAt + 604799))
```

### Money leaves only when every check is clear, and a check that was not read is not clear

Before each try the service asks four things. Is any of the accounts behind the
payment on hold: the payee, the admin who named them and the admin who turned
the share on? Is the payee's name off the US sanctions list? Is their tax form on
file? Has nothing about the payee changed for 7 days? The share must still be on
for the current owner, the payee must be ready, and two disputes in 90 days pause
payouts as they pause new shares.

The hold and the sanctions list are read from elsewhere. Until the service is
given a source for each, both answer that they were not read, and nothing can be
paid. A project that waits stops no other project. The note written on `record`
says what a payment would have waited for.

```quint
type Check = CheckClear | CheckHeld | CheckUnread
type PayoutFacts = { sharing: bool, disputed: bool, payee: PayeeState, settled: bool, hold: Check, name: Check, taxForm: Check }
type PayoutGate = GateOpen | WaitsForShare | WaitsForDisputes | WaitsForPayee | WaitsForChange | WaitsForHold | WaitsForName | WaitsForTaxForm
pure def payoutGate(facts: PayoutFacts): PayoutGate =
  if (not(facts.sharing)) WaitsForShare
  else if (facts.disputed) WaitsForDisputes
  else if (facts.payee != PayeeReady) WaitsForPayee
  else if (not(facts.settled)) WaitsForChange
  else if (facts.hold != CheckClear) WaitsForHold
  else if (facts.name != CheckClear) WaitsForName
  else if (facts.taxForm != CheckClear) WaitsForTaxForm
  else GateOpen
pure def lawTheGateOpensOnlyWhenAllIsClear(facts: PayoutFacts): bool =
  payoutGate(facts) == GateOpen iff (facts.sharing and not(facts.disputed) and facts.payee == PayeeReady and facts.settled
    and facts.hold == CheckClear and facts.name == CheckClear and facts.taxForm == CheckClear)
pure def lawAnUnreadCheckNeverPays(facts: PayoutFacts): bool =
  (facts.hold == CheckUnread or facts.name == CheckUnread or facts.taxForm == CheckUnread) implies payoutGate(facts) != GateOpen
```

### A tax form counts once an administrator recorded it, under the same name and before it expires

We never receive or keep the form or a tax number in our systems. An
administrator records only that a payee's form is on file: which kind, the date
it was signed, the date it expires if it does, and who recorded it. The service
adds the name the payee has at Stripe at that moment. The newest record counts.
If the name changes, the form is not for that name any more, and the payment
waits for a new one. No record, a date in the future or an expired form means
the payment waits.

The setup page says that a tax form is needed before the first bank payout, and
to email hello@slop.cash for the right one. It also says not to email the filled
in form or a tax number.

```quint
pure val taxFormKinds = Set("W-9", "W-8BEN", "W-8BEN-E", "other")
pure def taxFormKnown(kind: str): bool = taxFormKinds.contains(kind)
pure def taxFormCheck(recorded: bool, sameName: bool, signedInPast: bool, expires: bool, daysLeft: int): Check =
  if (not(recorded)) CheckUnread
  else if (not(sameName) or not(signedInPast) or (expires and daysLeft <= 0)) CheckHeld
  else CheckClear
pure def lawNoRecordMeansNoPayment(sameName: bool, signedInPast: bool, expires: bool, daysLeft: int): bool =
  taxFormCheck(false, sameName, signedInPast, expires, daysLeft) != CheckClear
pure def lawAnExpiredFormNeverCounts(recorded: bool, sameName: bool, signedInPast: bool, daysLeft: int): bool =
  daysLeft <= 0 implies taxFormCheck(recorded, sameName, signedInPast, true, daysLeft) != CheckClear
```

### A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator

The name from Stripe is compared with every name on the list the service was
given, other names of the same entry included. Both are first made alike: capital
letters, no accents or punctuation, no word order, and no company endings such as
LLC. It is a possible match when all the words of the shorter name are in the
longer one, where one letter may differ in a longer word, and the shorter name
has at least two words. A name of one word is a possible match only for the same
one word. A name with no Latin letters cannot be compared, so it waits as well.

This finds too many rather than too few. An administrator is told once a day,
and records for that exact name and that entry whether it is another person or
the one on the list. A new entry or a changed name starts again. A list that was
not read, or that is more than 2 days old, is never clear.

```quint
pure val nameListSeconds = 172800
pure def nameCheck(listRead: bool, listAge: int, comparable: bool, undecided: int, listed: bool): Check =
  if (not(listRead) or listAge < 0 or listAge > nameListSeconds) CheckUnread
  else if (not(comparable) or listed or undecided > 0) CheckHeld
  else CheckClear
pure def lawAnOldListIsNeverClear(listRead: bool, listAge: int, comparable: bool, undecided: int, listed: bool): bool =
  (not(listRead) or listAge > 172800) implies nameCheck(listRead, listAge, comparable, undecided, listed) == CheckUnread
pure def lawAPossibleMatchWaits(listRead: bool, listAge: int, comparable: bool, undecided: int, listed: bool): bool =
  (undecided > 0 or listed) implies nameCheck(listRead, listAge, comparable, undecided, listed) != CheckClear
```

### A payment is written down with its exact shares before anything is sent, once a month and from US$25

From the 1st of each month, UTC, the service looks at every share that had
waited its 60 days when the month began. A project whose checks are clear gets
one payment that month. If something is still in the way on the 1st, the service
looks again each day of the month, at the same shares. The payment is written
with its amount, its payee and each share in it, in one step, and only then sent.

The amount is what the project's standing shares come to, less what earlier
payments already brought it. Usually that is just the new shares. When a share
that was paid is cancelled later, by a refund or a dispute, it no longer stands,
so it comes off the next payment. Nobody is asked to send money back, and an
amount under US$25 is not paid, so what is taken off can never make a payment
smaller than that. Whatever is left waits for the next month.

```quint
pure val payoutMinimumCents = 2500
type PlanStep = WritePayment | TooLittle | AlreadyThisMonth
pure def takenOff(standingPaid: int, sent: int): int = standingPaid - sent
pure def payoutAmount(fresh: int, standingPaid: int, sent: int): int = fresh + takenOff(standingPaid, sent)
pure def planStep(amount: int, thisMonth: bool): PlanStep =
  if (thisMonth) AlreadyThisMonth else if (amount < payoutMinimumCents) TooLittle else WritePayment
pure def lawAProjectGetsWhatStandsAndNoMore(fresh: int, standingPaid: int, sent: int): bool =
  sent + payoutAmount(fresh, standingPaid, sent) == fresh + standingPaid
pure def lawACancelledShareComesOffOnce(fresh: int, standingPaid: int, sent: int): bool =
  takenOff(standingPaid + fresh, sent + payoutAmount(fresh, standingPaid, sent)) == 0
pure def lawAPaymentIsNeverBelowTheMinimum(fresh: int, standingPaid: int, sent: int, thisMonth: bool): bool =
  planStep(payoutAmount(fresh, standingPaid, sent), thisMonth) == WritePayment implies payoutAmount(fresh, standingPaid, sent) >= 2500
pure def lawOnePaymentAMonth(amount: int): bool = planStep(amount, true) == AlreadyThisMonth
```

### A share is in at most one payment that still counts

A payment counts from the moment it is written until Stripe has cancelled it, or
until it is dropped before it was ever sent. The database refuses to put a share
into a second payment while the first one counts, and frees the shares in the
same statement that ends the payment. A note counts for nothing.

```quint
type PayoutState = Noted | Dropped | Written | OnItsWay | PostedOut | FailedPayout | CameBack
pure def countsNow(payout: PayoutState): bool = Set(Written, OnItsWay, PostedOut).contains(payout)
pure def mayTakeShare(holder: PayoutState): bool = not(countsNow(holder))
pure def lawAShareIsNeverTakenFromACountingPayment(holder: PayoutState): bool =
  Set(Written, OnItsWay, PostedOut).contains(holder) implies not(mayTakeShare(holder))
```

### A payment is looked up at Stripe before it is tried again, and only while its key still works

Our own number for the payment is the key Stripe sees with every try and is
written on the payment there. The time of the first try is stored before it is
made. If no answer comes back, the next run looks for the payment at Stripe by
that number. One that is found is taken over, and is never sent again. A lookup
that fails, or finds something that does not match, waits. When nothing is found
the same payment is sent again with the same key and the same details, so that
Stripe itself refuses a second one.

Stripe forgets a key after 30 days. From 29 days on, a payment that Stripe does
not have is given up. It was never made, so its shares are free for the next
month. A payment that was written but never tried is dropped when a check is no
longer clear or one of its shares was cancelled.

```quint
type Lookup = FoundNone | FoundOne | FoundOdd | LookupUnread
type SendStep = SendPayment | TakeFound | GiveUp | DropPayment | WaitToSend
pure val payoutKeySeconds = 2505600
pure def sendStep(tried: bool, seen: Lookup, clear: bool, age: int): SendStep =
  if (not(tried)) (if (clear) SendPayment else DropPayment)
  else if (seen == FoundOne) TakeFound
  else if (seen != FoundNone) WaitToSend
  else if (age >= payoutKeySeconds) GiveUp
  else if (clear) SendPayment
  else WaitToSend
pure def lawAPaymentStripeHasIsNeverSentAgain(seen: Lookup, clear: bool, age: int): bool =
  seen != FoundNone implies sendStep(true, seen, clear, age) != SendPayment
pure def lawNothingIsSentAfterItsKeyIsForgotten(seen: Lookup, clear: bool, age: int): bool =
  age >= 2592000 implies sendStep(true, seen, clear, age) != SendPayment
pure def lawNothingIsSentUnlessClear(tried: bool, seen: Lookup, age: int): bool = sendStep(tried, seen, false, age) != SendPayment
pure def lawATriedPaymentIsNeverDropped(seen: Lookup, clear: bool, age: int): bool = sendStep(true, seen, clear, age) != DropPayment
```

### Posted is not final, and shares come free only when Stripe can no longer send the payment

Stripe calls a payment posted when the money has left us. The bank can still send
it back days later. Stripe then holds the failed payment open, and someone could
send it again from Stripe's dashboard. So the service first cancels it at Stripe,
and the shares come free only when Stripe says that it is cancelled. That happens
once, however often the notice comes. The project is paid again the next month,
so the payee has time to correct their bank details, and the setup page says that
the last payment came back.

A payment that Stripe wants someone to confirm is not confirmed by the service.
It waits, and an administrator is told. Stripe's notices are only a hint: the
service reads the payment from Stripe each time. It also reads one that is on its
way every hour, and a posted one every day for 90 days.

```quint
type PayoutSeen = SeenWorking | SeenPosted | SeenFailure | SeenToConfirm | SeenCancelled
pure val payoutWatchSeconds = 7776000
pure def cancelsAtStripe(payout: PayoutState, seen: PayoutSeen): bool = countsNow(payout) and seen == SeenFailure
pure def afterSeen(payout: PayoutState, seen: PayoutSeen, left: bool): PayoutState =
  if (not(countsNow(payout))) payout
  else if (seen == SeenPosted) PostedOut
  else if (seen == SeenCancelled) (if (left) CameBack else FailedPayout)
  else if (payout == PostedOut) PostedOut
  else OnItsWay
pure def payoutLookSeconds(payout: PayoutState, sincePosted: int): int =
  if (payout == Written or payout == OnItsWay) 3600
  else if (payout == PostedOut and sincePosted < payoutWatchSeconds) 86400
  else 0
pure def lawSharesComeFreeOnlyWhenCancelled(payout: PayoutState, seen: PayoutSeen, left: bool): bool =
  (countsNow(payout) and not(countsNow(afterSeen(payout, seen, left)))) implies seen == SeenCancelled
pure def lawAnEndedPaymentStaysEnded(payout: PayoutState, seen: PayoutSeen, left: bool): bool =
  not(countsNow(payout)) implies afterSeen(payout, seen, left) == payout
```

### The setup page names the payee, and says what waits, what is on its way and what was paid

Someone who can write to the repository sees who the payee is, whether their
details are complete, and when a change stops waiting. The bank details button is
there only for the payee. A payee who cannot write to the repository opens the
same page and sees only their own step and what the project was paid. While the
switch is not `live`, the page says that payouts have not started. When the card
service cannot say, the page shows what it showed before there were payouts.

```quint
type PayoutPage = PageUnchanged | PageNotStarted | PageStarted
pure def payoutPage(power: PayoutPower): PayoutPage =
  if (power == NoPayouts) PageUnchanged
  else if (Set(SendsPayouts, ReadsOnly).contains(power)) PageStarted
  else PageNotStarted
pure def lawThePageStartsWithLive(mode: PayoutMode, cards: C::Readiness, money: C::Money, key: C::KeyKind, account: bool, noticeSecret: bool): bool =
  payoutPage(payoutPower(mode, cards, money, key, account, noticeSecret)) == PageStarted implies mode == PayoutsLive
```

### Samples cover each month, amount and edge

```quint
pure val everyCheck = Set(CheckClear, CheckHeld, CheckUnread)
pure val everyPayee = Set(DetailsMissing, DetailsChecking, PayeeReady, PayeeBarred)
pure val factsValues = tuples(Set(true, false), Set(true, false), everyPayee, Set(true, false), everyCheck, everyCheck, everyCheck).map(t =>
  { sharing: t._1, disputed: t._2, payee: t._3, settled: t._4, hold: t._5, name: t._6, taxForm: t._7 })
pure val kindValues = Set("W-9", "W-8BEN", "W-8BEN-E", "other", "w-9", "")
pure val daysLeftValues = Set(-1, 0, 1)
pure val listAgeValues = Set(-1, 0, 172800, 172801)
pure val undecidedValues = Set(0, 1)
pure val countryValues = Set("", "US", "GB", "CH", "IS", "DE", "CU", "IR", "KP", "SY", "BR")
pure val changedAtValues = Set(1000000)
pure val sinceOpenedValues = Set(0, 86399, 86400)
pure val sinceLookedValues = Set(0, 599, 600, 3599, 3600, 86399, 86400)
pure val sincePostedValues = Set(0, 7775999, 7776000)
pure val freshValues = Set(0, 341, 2500, 10000)
pure val standingPaidValues = Set(0, 2159, 2500)
pure val sentValues = Set(0, 2500)
pure val amountValues = Set(-341, 0, 2499, 2500, 10000)
pure val ageValues = Set(0, 2505599, 2505600, 2592000)
```
