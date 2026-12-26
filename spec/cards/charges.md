# Card service

Operator decision, 23 December 2026: one Worker, `slop-cards`, talks to Stripe
for the [card gate](../slopbot/cardGate.md). It has no public address. The site
reaches it through a service binding, and it reads Slopbot's asks and
rejections from the shared database. It owns `card_holders`, `card_charges`,
`card_consents`, `card_refunds`, `card_alerts`, `card_sends`, `card_locks`,
`card_clears` and the [project shares](./shares.md) in `card_shares`. It keeps
Stripe's references and an opaque card fingerprint, and never a card number, a
name, an expiry or an email address. A log line carries counts, states and error
codes only.

## Story: Charge a saved card once for a rejected pull request, and give the money back when it is due

> As a contributor who agreed to pay for rejected work, I want one $5 charge
> at most for each pull request, only while the maintainer's rejection still
> stands, so that a crash, a retry or a changed mind never costs me twice.

### Off is inert, record writes only a note, and a key works only in its own mode

`CARD_MODE` is `off`, `record`, `test`, `live` or `paused`, and any other value is off.
Off is for before launch. It contacts nobody, and a release without either secret succeeds. Record
notes what it would charge and never contacts Stripe. Test and live need the
webhook secret and a key of the same kind, read from its prefix: a test key in
live mode, or a live key in test mode, stops everything with an error. Test
mode also needs `CARD_PILOT_REPOSITORIES`, and works only for the repositories
it names. In live mode that list limits the service when it is set, and an
empty list opens it. A list that cannot be read stops everything.

Every saved card and every charge carries its mode. A Stripe notice, payment,
card or charge of the other mode is ignored.

```quint
import cardGate as G from "../slopbot/cardGate"
type KeyKind = NoKey | TestKey | LiveKey | OtherKey
type Readiness = Idle | Recording | Ready | RefundsOnly | Misconfigured
type Money = NoMoney | TestMoney | LiveMoney
pure def readiness(mode: G::CardMode, key: KeyKind, webhookSecret: bool, listReadable: bool, listed: int): Readiness =
  if (mode == G::CardOff) Idle
  else if (not(listReadable)) Misconfigured
  else if (mode == G::CardRecord) Recording
  else if (not(webhookSecret)) Misconfigured
  else if (mode == G::CardPaused) (if (key == TestKey or key == LiveKey) RefundsOnly else Misconfigured)
  else if (mode == G::CardTest) (if (key == TestKey and listed > 0) Ready else Misconfigured)
  else (if (key == LiveKey) Ready else Misconfigured)
pure def moneyOf(mode: G::CardMode, key: KeyKind): Money =
  if (mode == G::CardLive or (mode == G::CardPaused and key == LiveKey)) LiveMoney
  else if (mode == G::CardTest or (mode == G::CardPaused and key == TestKey)) TestMoney
  else NoMoney
pure def lawATestKeyNeverServesLive(mode: G::CardMode, key: KeyKind, webhookSecret: bool, listReadable: bool, listed: int): bool =
  readiness(mode, key, webhookSecret, listReadable, listed) == Ready implies
    ((mode == G::CardLive and key == LiveKey) or (mode == G::CardTest and key == TestKey))
pure def lawAKeyMovesOnlyItsOwnMoney(mode: G::CardMode, key: KeyKind, webhookSecret: bool, listReadable: bool, listed: int): bool =
  Set(Ready, RefundsOnly).contains(readiness(mode, key, webhookSecret, listReadable, listed)) implies
    ((moneyOf(mode, key) == LiveMoney and key == LiveKey) or (moneyOf(mode, key) == TestMoney and key == TestKey))
pure def lawTestModeWorksOnlyWhereNamed(mode: G::CardMode, listed: int, named: bool): bool =
  (mode == G::CardTest and not(named)) implies not(G::repositoryServed(mode, listed, named))
```

### Paused stops new cards and charges, and money still goes back

`paused` is the emergency stop once cards are live. No card page opens, a page
that was already open saves nothing and its card is detached, nothing is
claimed and nothing is sent. Refunds, removals, Stripe's notices and the daily
comparison go on, for the kind of money the key moves. A charge that was
already claimed is only looked up: one that Stripe has is settled, and the row
of one it does not know is removed.

```quint
pure def takesNewWork(ready: Readiness): bool = ready == Ready
pure def returnsMoney(ready: Readiness): bool = ready == Ready or ready == RefundsOnly
pure def lawPausedTakesNothingNew(mode: G::CardMode, key: KeyKind, webhookSecret: bool, listReadable: bool, listed: int): bool =
  mode == G::CardPaused implies not(takesNewWork(readiness(mode, key, webhookSecret, listReadable, listed)))
pure def lawPausedStillReturnsMoney(mode: G::CardMode, key: KeyKind, webhookSecret: bool, listReadable: bool, listed: int): bool =
  (mode == G::CardPaused and listReadable and webhookSecret and Set(TestKey, LiveKey).contains(key)) implies
    returnsMoney(readiness(mode, key, webhookSecret, listReadable, listed))
```

### Consent is written before Stripe is asked, and only the author of a standing ask may save a card

A person starts from a pull request of their own that carries Slopbot's
comment. The ask must be under 30 days old, not settled and made in the mode
the service runs in. One that a maintainer settled by rejecting it still counts
for its author while they hold a saved card and its charge can still come, so
that they can replace a card that is about to expire instead of removing it.
That opens no way in for someone without a saved card. For every ask, the repository must still use the gate, and the
version of the terms they accept must be the current one. A blocked or failed
account cannot start. One person starts at most ten times a day, and everyone together
at most 500 times a UTC day. At 500 an administrator is told once. The consent
row, with the terms version and time, is written first. Then Stripe opens a page
of its own that collects one card, charges nothing, and names the GitHub account
the card is for, so that someone who was sent the page sees whose it is. When
Stripe no longer knows the person's customer, the page makes a new one.

The terms name the price. Operator decision, 24 December 2026: the terms of
23 December 2026 say $2 and the later ones say $5. A card saved under the
first terms is charged $2 until its owner accepts the current ones. The terms of
26 December 2026 keep the price. They add the receipt and the places the
service cannot take a payment from, so a card saved under the terms of
25 December is charged as before.

```quint
type StartAnswer = MayStart | CardsOff | NotAsked | TermsChanged | PersonBlocked | TooManyStarts
type StartFacts = { ready: bool, allowed: bool, enabled: bool, commented: bool, settled: bool, replacesCard: bool, authorIsPerson: bool,
  sameMode: bool, askedAt: int, blocked: bool, failed: bool, currentTerms: bool, startsToday: int, pagesToday: int, now: int }
pure val termsVersion = "2026-12-26"
pure val priorTermsVersion = "2026-12-25"
pure val oldTermsVersion = "2026-12-23"
pure def termsCents(version: str): int =
  if (version == termsVersion or version == priorTermsVersion) G::rejectionCents
  else if (version == oldTermsVersion) G::oldRejectionCents
  else 0
pure val startsPerDay = 10
pure val pagesPerDay = 500
pure def startAnswer(start: StartFacts): StartAnswer =
  if (not(start.ready)) CardsOff
  else if (not(start.allowed) or not(start.enabled) or not(start.commented) or not(start.authorIsPerson) or not(start.sameMode)
    or (not(start.replacesCard) and (start.settled or start.now >= start.askedAt + G::undecidedSeconds))) NotAsked
  else if (start.blocked or start.failed) PersonBlocked
  else if (not(start.currentTerms)) TermsChanged
  else if (start.startsToday >= startsPerDay or start.pagesToday >= pagesPerDay) TooManyStarts
  else MayStart
pure def lawOnlyTheAuthorOfAStandingAskStarts(start: StartFacts): bool =
  startAnswer(start) == MayStart implies (start.ready and start.commented and start.authorIsPerson and start.sameMode and not(start.blocked)
    and not(start.failed) and start.currentTerms)
pure def lawASettledAskOnlyReplacesACard(start: StartFacts): bool =
  (start.settled and not(start.replacesCard)) implies startAnswer(start) != MayStart
pure def lawTheDayOpensAtMost500Pages(start: StartFacts): bool = start.pagesToday >= pagesPerDay implies startAnswer(start) != MayStart
```

### A card is saved from Stripe's own record, and backs at most three GitHub accounts

A signed notice says a card page was finished. The service then reads the card
from Stripe, matches it to the consent that opened the page, and saves it in
one statement that counts the other accounts that ever saved the same
fingerprint in the same mode. The fingerprint is kept on the consent, so an
account that removed or replaced the card still counts. A fourth account is
refused, and so is a card that a now blocked account ever saved. A failed or
blocked account of the other mode counts for nothing. A card issued in one of
the [blocked countries](./places.md) is refused like any other that cannot be
used, and one whose country Stripe does not know is allowed. A consent is
used once: a repeated notice changes nothing, and a page finished after its
owner removed their card saves nothing. A live card is never replaced by a test
one, and a blocked or failed account stays so.

Two pages opened before a first card make two customers at Stripe, so the
customer is kept on the consent too. After every saved, refused, replaced or
removed card, each of that person's customers is cleaned: every card but the
one they hold is detached. Which card they hold is read again just before each
detach, so a card saved meanwhile stays. A customer Stripe no longer has counts
as clean. One that cannot be cleaned waits for the next run and holds up no
other.

```quint
import places as P from "./places"
type SaveFacts = { consentOpen: bool, sameMode: bool, attached: bool, personBlocked: bool, personFailed: bool, liveAlready: bool,
  takingNew: bool, testCard: bool, otherAccounts: int, blockedAccount: bool, issuer: str }
pure val accountsPerCard = 3
pure def savesCard(save: SaveFacts): bool =
  save.consentOpen and save.sameMode and save.attached and save.takingNew and not(save.personBlocked) and not(save.personFailed) and not(save.testCard and save.liveAlready)
    and save.otherAccounts < accountsPerCard and not(save.blockedAccount) and not(P::countryBlocked(save.issuer))
pure def lawACardFromABlockedCountryIsRefused(save: SaveFacts): bool = P::countryBlocked(save.issuer) implies not(savesCard(save))
pure def lawAFourthAccountIsRefused(save: SaveFacts): bool = save.otherAccounts >= accountsPerCard implies not(savesCard(save))
pure def lawAUsedConsentSavesNothing(save: SaveFacts): bool = not(save.consentOpen) implies not(savesCard(save))
```

### One statement claims a charge, and it needs a fresh confirmation, a real ask and an active card of the same mode

The claim is one statement, so nothing can change between the check and the
row. A run claims every five minutes, so a confirmation is seen in time. It
requires a confirmed rejection confirmed under 15 minutes ago, an ask with a
comment that was made in the same mode, an active card of the same mode saved
by the author, a repository that still uses the gate, an author who is not on
its trusted list, no earlier row for that pull request in any mode, no
first send for it 23 hours ago or more, and no
[deposit](../slopbot/cardDeposits.md) that bars it.

A deposit paid for the pull request bars a charge while nobody has decided it,
while it is due back, and for good once it is due to be kept or was kept. One
that the chain has shown to be back with its payer bars the charge of any
rejection that closed no later than that, and no other: a pull request closed
after its deposit was returned had a card's notice of its own. So nobody loses a
deposit and pays a card for one pull request.

The row holds the amount: the lower of
the price on the ask and the price in the terms the card was saved under. Terms
the service does not know charge nothing. The amount of the first send is kept
with its time, and a later claim for that pull request never asks for more, even
when its author accepted newer terms in between.

All charges of one UTC day and mode stay within $100, counted by their own
amounts. A charge takes room from the moment its first send is written, on that
day, and keeps it when its row is removed without a clear answer. One claimed
again on a later day takes room on that day too. A charge that was claimed and
never sent takes none, so any number of them hold back no good one. The claim
checks the room, and the statement that writes a first send checks it again, so
charges that waited can never pass the limit together. A charge that finds no
room there loses its row, and only one whose send Stripe says did nothing gives
its room back. A day has room for at most fifty first sends, so the thousand
newest are read to find those of the day. One that would pass the limit is not claimed that day, an administrator
is told once, and each waiting
rejection is charged after its next fresh confirmation on a day with room. In
record mode the row is only a note, and needs a recorded ask instead of a card.
With no card there are no accepted terms, so it notes the price on the ask.

```quint
type DepositHeld = NoDeposit | DepositOpen | DepositKept | DepositReturned({ at: int })
pure def depositBars(deposit: DepositHeld, closedAt: int): bool =
  match deposit { | DepositReturned(back) => closedAt <= back.at | NoDeposit => false | DepositOpen => true | DepositKept => true }
type ClaimFacts = { confirmed: bool, confirmedAt: int, commented: bool, askedInMode: bool, activeCard: bool,
  sameMode: bool, enabled: bool, allowed: bool, trusted: bool, deposit: DepositHeld, closedAt: int, charged: bool, firstSentAt: int, claimedToday: int,
  askCents: int, acceptedTerms: str, firstCents: int, now: int }
pure val dailyLimitCents = 10000
pure val claimEverySeconds = 300
pure def freshlyConfirmed(confirmed: bool, confirmedAt: int, now: int): bool =
  confirmed and confirmedAt <= now and now < confirmedAt + G::confirmationSeconds
pure def withinLimit(claimedToday: int, amount: int): bool = claimedToday + amount <= dailyLimitCents
pure def takesRoom(firstSentToday: bool, rowFromToday: bool, everSent: bool, known: bool): bool =
  firstSentToday or (rowFromToday and (everSent or known))
pure def opensSend(firstSentAt: int, takenToday: int, amount: int): bool = firstSentAt > 0 or withinLimit(takenToday, amount)
pure def lawAnUnsentChargeHoldsNothingBack(rowFromToday: bool): bool = not(takesRoom(false, rowFromToday, false, false))
pure def lawEveryFirstSendTakesRoom(rowFromToday: bool, known: bool): bool = takesRoom(true, rowFromToday, true, known)
pure def lawAFirstSendNeverPassesTheLimit(takenToday: int, amount: int): bool =
  opensSend(0, takenToday, amount) implies takenToday + amount <= dailyLimitCents
pure def claimCents(claim: ClaimFacts): int =
  val shown = G::chargeCents(claim.askCents, termsCents(claim.acceptedTerms))
  if (claim.firstCents > 0 and claim.firstCents < shown) claim.firstCents else shown
pure def rowCents(ready: Readiness, claim: ClaimFacts): int = if (ready == Recording) claim.askCents else claimCents(claim)
pure def claimsCharge(claim: ClaimFacts): bool =
  freshlyConfirmed(claim.confirmed, claim.confirmedAt, claim.now) and claim.commented and claim.askedInMode and claim.activeCard and claim.sameMode
    and claim.enabled and claim.allowed and not(claim.trusted) and not(depositBars(claim.deposit, claim.closedAt)) and not(claim.charged) and maySend(claim.firstSentAt, claim.now)
    and claimCents(claim) > 0 and withinLimit(claim.claimedToday, claimCents(claim))
pure def lawNobodyLosesADepositAndPaysACard(claim: ClaimFacts): bool =
  (claim.deposit == DepositOpen or claim.deposit == DepositKept) implies not(claimsCharge(claim))
pure def lawABarredCloseIsNeverCharged(claim: ClaimFacts): bool = depositBars(claim.deposit, claim.closedAt) implies not(claimsCharge(claim))
pure def lawAReturnedDepositFreesOnlyALaterClose(returnedAt: int, rejectedAt: int): bool =
  depositBars(DepositReturned({ at: returnedAt }), rejectedAt) == (rejectedAt <= returnedAt)
pure def lawASecondChargeIsNeverClaimed(claim: ClaimFacts): bool = claim.charged implies not(claimsCharge(claim))
pure def lawAStaleConfirmationIsNeverCharged(claim: ClaimFacts): bool =
  claim.now >= claim.confirmedAt + G::confirmationSeconds implies not(claimsCharge(claim))
pure def lawTheDayNeverPassesTheLimit(claim: ClaimFacts): bool =
  claimsCharge(claim) implies claim.claimedToday + claimCents(claim) <= dailyLimitCents
pure def lawARowNeverHoldsMoreThanTheAsk(ready: Readiness, claim: ClaimFacts): bool = rowCents(ready, claim) <= claim.askCents
pure def lawASentAmountNeverGrows(claim: ClaimFacts): bool = claim.firstCents > 0 implies claimCents(claim) <= claim.firstCents
pure def lawNewerTermsNeverRaiseASentAmount(claim: ClaimFacts): bool =
  (claim.firstCents == G::oldRejectionCents and claim.askCents == G::rejectionCents and claim.acceptedTerms == termsVersion)
    implies claimCents(claim) == G::oldRejectionCents
pure def lawUnknownTermsChargeNothing(claim: ClaimFacts): bool =
  termsCents(claim.acceptedTerms) <= 0 implies not(claimsCharge(claim))
```

### A claimed charge is looked up at Stripe before every send, and never sent blindly

The row says `sending` before Stripe hears anything. Before each send the
service lists Stripe's payments and looks for the pull
request in their metadata. One that is there is taken as the answer, whatever
the reason ours was lost. When there is none, one more statement checks that
the rejection is still freshly confirmed, the repository still allowed, the
author still not trusted, still no deposit that bars it and the
card the charge was claimed on still the active one, and the send uses the same idempotency key as every other attempt
for that pull request. When Stripe cannot be read, the row waits.

One rejection never has two successful payments, whatever Stripe answers. A
server error or a lost answer can hide a payment that Stripe finishes later,
and only the idempotency key keeps a second one from being made. Stripe
repeats its first answer for a key for at least a day. So the time of the first
send is written before it, outlives the row, and nothing is sent for that pull
request once 23 hours have passed since. A rejection whose first send had no
clear answer for that long is never charged. An answer that says Stripe did
nothing, such as a refused key or a rate limit, on the very first send takes
that time back. The look at Stripe reaches back to the close or the first send,
whichever is earlier.

A row that Stripe does not know and that may not be sent any more is removed.
The look comes at least four minutes after the last send, and a row that
changed meanwhile stays. A payment that shows up after its row was removed
makes the row again, from its own metadata and amount, and what it took goes back
unless the rejection still stands. A payment of neither $2 nor $5 makes no row,
and the daily comparison reports it.

A row that finds its payment takes Stripe's own amount when that is $2 or $5.
Any other amount holds the row: it stays unpaid, remembers that payment and gets
no second charge, until the payment is refunded or disputed or a person settles
it. A held row is looked up by its payment for three days, and after that only a
notice moves it. The rows left longest since their last look go first, so held
rows never keep a newer one waiting for good. When the list of payments is too
long to read to its end, that row waits and the pass goes on.

Slopbot confirms a rejection again only while no row stands for it,
so the same rejection is claimed anew after its next fresh confirmation, with
the same idempotency key, and only a card Stripe refused ends as failed. A
rejection that the day's limit held back never had a row, or lost it before
anything was sent, and waits the same way.

A refused card ends the charge, with no retry. A request that Stripe will not
take, such as the same key with a replaced card, leaves its own row for the next
look and the pass goes on. Any other error, and an answer that never arrives,
leaves the row too, and the pass stops there.

```quint
type Seen = SeenNothing | SeenPaid | SeenInquired | SeenRefunded | SeenDisputed | SeenFailed | SeenMoving | Unreadable
type SendStep = Wait | TakePaid | TakeInquired | TakeRefunded | TakeDisputed | TakeFailed | SendCharge | ReleaseClaim
type SendLedger = { firstSentAt: int, keyUsedAt: int, payments: int }
pure val claimSeconds = 240
pure val resendSeconds = 82800
pure val keySeconds = 86400
pure def maySend(firstSentAt: int, now: int): bool = firstSentAt <= 0 or now < firstSentAt + resendSeconds
pure def afterSend(ledger: SendLedger, arrives: bool, now: int): SendLedger =
  val first = if (ledger.firstSentAt <= 0) now else ledger.firstSentAt
  if (not(maySend(ledger.firstSentAt, now))) ledger
  else if (not(arrives) or (ledger.keyUsedAt > 0 and now < ledger.keyUsedAt + keySeconds)) { ...ledger, firstSentAt: first }
  else { firstSentAt: first, keyUsedAt: now, payments: ledger.payments + 1 }
pure def oneAtMost(ledger: SendLedger): bool =
  (ledger.payments == 0 and ledger.keyUsedAt == 0)
    or (ledger.payments == 1 and ledger.firstSentAt > 0 and ledger.keyUsedAt >= ledger.firstSentAt)
pure def sendStep(seen: Seen, firstSentAt: int, stillDue: bool, now: int): SendStep =
  match seen {
    | SeenPaid => TakePaid
    | SeenInquired => TakeInquired
    | SeenRefunded => TakeRefunded
    | SeenDisputed => TakeDisputed
    | SeenFailed => TakeFailed
    | SeenMoving => Wait
    | Unreadable => Wait
    | SeenNothing => if (stillDue and maySend(firstSentAt, now)) SendCharge else ReleaseClaim
  }
pure def looksUp(heldAtOtherPrice: bool, chargedAt: int, now: int): bool = not(heldAtOtherPrice) or now < chargedAt + compareSeconds
pure def lawOnlyAHeldRowIsLeftAlone(chargedAt: int, now: int): bool = looksUp(false, chargedAt, now)
pure def lawOneRejectionNeverHasTwoPayments(ledger: SendLedger, arrives: bool, now: int): bool =
  (oneAtMost(ledger) and now > 0 and now >= ledger.firstSentAt) implies
    (oneAtMost(afterSend(ledger, arrives, now)) and afterSend(ledger, arrives, now).payments <= 1)
pure def lawNeverSentUnlessStripeHasNothing(seen: Seen, firstSentAt: int, stillDue: bool, now: int): bool =
  sendStep(seen, firstSentAt, stillDue, now) == SendCharge implies (seen == SeenNothing and stillDue and maySend(firstSentAt, now))
pure def lawAChargeStripeNeverTookIsNotFailed(firstSentAt: int, stillDue: bool, now: int): bool =
  sendStep(SeenNothing, firstSentAt, stillDue, now) != TakeFailed
pure def lawAMovedPaymentIsNeverReleased(seen: Seen, firstSentAt: int, stillDue: bool, now: int): bool =
  sendStep(seen, firstSentAt, stillDue, now) == ReleaseClaim implies seen == SeenNothing
pure def lawAnUnreadableStripeWaits(firstSentAt: int, stillDue: bool, now: int): bool =
  sendStep(Unreadable, firstSentAt, stillDue, now) == Wait
```

### Every charge sends its receipt, and one that has no address for it waits

Operator decision, 26 December 2026: Stripe emails a receipt for every charge to
the person who saved the card. It names the pull request, says that Rowoon Inc.
sold the service under license from Slop Cash, and gives the address for
questions. A refund shows on the same receipt.

Just before a charge is sent the service reads the saved card at Stripe: the
email address typed on Stripe's page and the country that issued the card. The
address comes from the card's billing details, and from the customer when the
card has none. A key that may not read the customer finds none there. The
address goes straight back to Stripe with the charge. It is never stored, and no
log line holds it. A charge with no address is not sent, and neither is one to a
card issued in a [blocked country](./places.md). Each is logged by its code. This
happens before the time of a first send is written, so it uses up nothing, and
the row ends like any other that is no longer due. An administrator is told once
a day for each of the two reasons, with how many there were and the repository
and pull request numbers of the first, and never the address. When Stripe fails
or cannot be understood while the card is read, only that try ends and the pass
goes on. A read that Stripe refuses counts as no address. After the read the service
checks once more that the charge is still due.

Every try for one pull request names the same receipt. If the address or the
repository's name changed between two tries, Stripe refuses the second under the
same key, so nothing is charged twice.

```quint
type ReceiptStep = SendWithReceipt | NoReceiptAddress | IssuerBlocked
pure def receiptStep(address: bool, issuer: str): ReceiptStep =
  if (P::countryBlocked(issuer)) IssuerBlocked else if (address) SendWithReceipt else NoReceiptAddress
pure def lawNoChargeWithoutAReceipt(address: bool, issuer: str): bool = receiptStep(address, issuer) == SendWithReceipt implies address
pure def lawABlockedIssuerIsNeverCharged(address: bool, issuer: str): bool =
  P::countryBlocked(issuer) implies receiptStep(address, issuer) != SendWithReceipt
```

### A failed charge, or a card removed during a notice, locks the account until Slop Cash clears it

A charge the card refused marks the account failed, and so does removing the
card while a rejection of the same mode is in its notice: a named closer, no
charge yet, neither waived nor ended, and no deposit that bars it. A failed account saves no new card
until Slop Cash clears it by hand. Nobody is asked for the money. A refusal that
arrives after the person replaced that card changes nothing for the newer one,
and a charge that was never sent locks nobody. The card of a failed account is
detached like a removed one.

A maintainer's close is followed by its notice a little later. The time a card
is removed is kept, so a card removed after the close and before the notice
locks the account too, in the next run after the notice was given.

A refusal that only asks the cardholder to approve the payment
(`authentication_required`) still ends that charge as failed, but locks nobody:
the card counts as removed and the person can save one again.

A lock from a removal remembers the rejections it was for. Each run looks at
the hundred locks that were looked at longest ago. A lock clears by itself
once none of them is left unsettled, because each was waived,
landed, reopened, ended by trust or otherwise without a charge, or was charged
after all. One that ended expired keeps the lock. A lock from a refused charge
never clears by itself.

An operator who holds the operator secret can clear a failed or blocked account
with a written reason of 10 to 500 characters. The reason, the state it ended
and the time are kept in `card_clears`. The account then counts as one with no
card.

```quint
type CardState = CardActive | CardFailed | CardBlocked | CardRemoved
pure def afterRefusal(card: CardState, sameCard: bool, approvalOnly: bool): CardState =
  if (card != CardActive or not(sameCard)) card else if (approvalOnly) CardRemoved else CardFailed
pure def keepsLock(mark: G::RejectionMark, charged: bool, barred: bool): bool =
  not(charged) and not(barred) and (mark == G::Pending or mark == G::Confirmed or mark == G::Expired)
pure def afterSettling(card: CardState, fromRemoval: bool, unsettled: int): CardState =
  if (card == CardFailed and fromRemoval and unsettled <= 0) CardRemoved else card
pure val reasonAtLeast = 10
pure val reasonAtMost = 500
pure def readableReason(written: int): bool = written >= reasonAtLeast and written <= reasonAtMost
pure def clearsAccount(card: CardState): bool = card == CardFailed or card == CardBlocked
pure def afterRemoval(card: CardState, inNotice: bool): CardState =
  if (card != CardActive) card else if (inNotice) CardFailed else CardRemoved
pure val locksPerRun = 100
pure def afterLateNotice(card: CardState, removedAt: int, closeTime: int, inNotice: bool): CardState =
  if (card == CardRemoved and inNotice and removedAt > closeTime) CardFailed else card
pure def lawALateNoticeLocksLikeARemoval(removedAt: int, closeTime: int): bool =
  removedAt > closeTime implies afterLateNotice(afterRemoval(CardActive, false), removedAt, closeTime, true) == afterRemoval(CardActive, true)
pure def lawARemovalBeforeTheCloseLocksNobody(card: CardState, closeTime: int, inNotice: bool): bool =
  afterLateNotice(card, closeTime, closeTime, inNotice) == card
pure def lawRemovalNeverUnlocks(card: CardState, inNotice: bool): bool =
  (card == CardFailed or card == CardBlocked) implies afterRemoval(card, inNotice) == card
pure def lawANewerCardIsNotFailed(card: CardState, approvalOnly: bool): bool = afterRefusal(card, false, approvalOnly) == card
pure def lawApprovalLocksNobody(card: CardState, sameCard: bool): bool =
  card != CardFailed implies afterRefusal(card, sameCard, true) != CardFailed
pure def lawARefusalLockNeverClearsItself(unsettled: int): bool = afterSettling(CardFailed, false, unsettled) == CardFailed
pure def lawAnExpiredRejectionKeepsTheLock(charged: bool): bool = not(charged) implies keepsLock(G::Expired, charged, false)
pure def lawADepositLocksNobody(mark: G::RejectionMark, charged: bool): bool = not(keepsLock(mark, charged, true))
```

### Waived and landed work is refunded whatever the repository does now, and a first charge on request

A paid charge is refunded in full once its rejection no longer stands: it was
waived, its work landed, the pull request was reopened while the charge was
being sent, or its deposit was kept for the same rejection. A bank's inquiry about a charge is refunded in the next run too,
because that closes it. All of that holds after the gate was turned off, the repository went private
or was removed, and the card was removed. A person may also ask once, within
60 days, for their first charge back. Charges that go back anyway, because
their rejection no longer stands or their bank opened an inquiry, do not count
as the first. A disputed one whose rejection stands does, because the bank
decides about it. The request is recorded in one statement and the next run
sends it. Stripe refunds a payment in full only once, so a
repeated refund changes nothing, and one that Stripe says is already refunded
is recorded so. A disputed payment is not refunded, because the bank decides.

```quint
type ChargeState = Recorded | Sending | Paid | Failed | Refunded | Disputed
type RefundAnswer = RefundRecorded | NoCharge | RefundTooLate | AlreadyAsked
pure val refundSeconds = 5184000
pure def goesBack(mark: G::RejectionMark): bool = mark != G::Confirmed
pure def refundsNow(held: ChargeState, refundFailed: bool, returned: bool, inquired: bool, requested: bool): bool =
  held == Paid and not(refundFailed) and (returned or inquired or requested)
pure def countsAsFirst(held: ChargeState, returned: bool, inquired: bool): bool =
  Set(Paid, Refunded, Disputed).contains(held) and not(returned) and (held == Disputed or not(inquired))
pure def refundAnswer(first: ChargeState, chargedAt: int, askedBefore: bool, now: int): RefundAnswer =
  if (askedBefore) AlreadyAsked
  else if (first != Paid) NoCharge
  else if (now >= chargedAt + refundSeconds) RefundTooLate
  else RefundRecorded
pure def lawOnlyPaidMoneyGoesBack(held: ChargeState, refundFailed: bool, returned: bool, inquired: bool, requested: bool): bool =
  refundsNow(held, refundFailed, returned, inquired, requested) implies held == Paid
pure def lawOnlyAStandingRejectionKeepsTheMoney(mark: G::RejectionMark, inquired: bool, requested: bool): bool =
  mark != G::Confirmed implies refundsNow(Paid, false, goesBack(mark), inquired, requested)
pure def lawMoneyWeReturnAnywayIsNotTheFirst(held: ChargeState, returned: bool, inquired: bool): bool =
  (held != Disputed and (returned or inquired)) implies not(countsAsFirst(held, returned, inquired))
pure def lawOneRequestAPerson(first: ChargeState, chargedAt: int, now: int): bool =
  refundAnswer(first, chargedAt, true, now) == AlreadyAsked
```

### A refund that fails or waits a day is told to an administrator

Stripe repeats a server error for the same key for at least a day, so a refund
it does not answer goes to the back of the line and the others go on. A run
stops asking after five in a row without an answer. A refund still due a day
after it was first due is told to an administrator, once a day until it is made.

A bank can send a refund back weeks later. The charge is then no longer called
refunded, an administrator is told, and nothing is sent again by itself, because
the person has to get the money another way. Notices arrive in any order, so
both a refund and its failure are checked against Stripe's own list of refunds
for that payment once one has failed.

```quint
pure val refundAlertSeconds = 86400
pure val refundPatience = 5
pure def refundOverdue(dueSince: int, now: int): bool = now >= dueSince + refundAlertSeconds
pure def lawAFailedRefundIsNotSentAgain(held: ChargeState, returned: bool, inquired: bool, requested: bool): bool =
  not(refundsNow(held, true, returned, inquired, requested))
```

### Stripe's notices count only with a valid signature over the exact bytes received

The signature covers the time and the untouched bytes, and must match one of
the `v1` entries. A notice signed more than five minutes away from now is
refused, and so is one of the other mode. Notices repeat and arrive out of
order, so each one only moves a charge forward: a payment Stripe reports as
succeeded is paid even if ours was lost, and a refund or a dispute stands. A
dispute marks the charge disputed and blocks the person: their card is never
charged again and they cannot save another. Only the first word of a dispute
blocks, and its time is kept with the charge. A repeated notice, or the daily look
at Stripe, does not undo a clear by an operator. A refund ends a held row and a
dispute blocks its person like any other, but nothing marks it paid. A bank's inquiry, which Stripe
gives a status that starts with `warning_`, is not a dispute: the charge is
paid and is refunded, and nobody is blocked. A notice that shows a payment was
made, and finds no row for it, makes the row first.

Stripe must be told to send these seven: `checkout.session.completed`,
`payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`,
`refund.updated`, `refund.failed` and `charge.dispute.created`. Any other is
answered and ignored.

```quint
type Notice = PaymentSucceeded | PaymentFailed | PaymentInquired | PaymentRefunded | PaymentRefundFailed | PaymentDisputed
pure val toleranceSeconds = 300
pure def signedInTime(signedAt: int, now: int): bool =
  signedAt <= now + toleranceSeconds and now <= signedAt + toleranceSeconds
pure def showsPayment(notice: Notice): bool = notice != PaymentFailed
pure def afterNotice(held: ChargeState, notice: Notice): ChargeState =
  if (held == Recorded or held == Disputed) held
  else if (notice == PaymentDisputed) Disputed
  else if (notice == PaymentRefundFailed) (if (held == Refunded) Paid else held)
  else if (held == Refunded) Refunded
  else if (notice == PaymentRefunded) Refunded
  else if (held == Paid) Paid
  else if (notice == PaymentSucceeded or notice == PaymentInquired) Paid
  else Failed
pure def ourPrice(cents: int): bool = cents == G::rejectionCents or cents == G::oldRejectionCents
pure def takenCents(rowCents: int, paidCents: int): int = if (ourPrice(paidCents)) paidCents else rowCents
pure def afterPayment(held: ChargeState, notice: Notice, paidCents: int): ChargeState =
  val noted = afterNotice(held, notice)
  if (ourPrice(paidCents) or noted == held or noted == Refunded or noted == Disputed) noted else Sending
pure def lawAnotherPriceIsNeverPaid(held: ChargeState, notice: Notice, paidCents: int): bool =
  (held != Paid and not(ourPrice(paidCents))) implies afterPayment(held, notice, paidCents) != Paid
pure def lawAnotherPriceStillGoesBackOrIsDisputed(paidCents: int): bool =
  afterPayment(Sending, PaymentRefunded, paidCents) == Refunded and afterPayment(Sending, PaymentDisputed, paidCents) == Disputed
pure def lawOurPriceFollowsTheNotice(held: ChargeState, notice: Notice, paidCents: int): bool =
  ourPrice(paidCents) implies afterPayment(held, notice, paidCents) == afterNotice(held, notice)
pure def lawARowNeverTakesAnotherPrice(rowCents: int, paidCents: int): bool =
  ourPrice(rowCents) implies ourPrice(takenCents(rowCents, paidCents))
pure def blocksPerson(held: ChargeState, notice: Notice): bool = held != Disputed and afterNotice(held, notice) == Disputed
pure def lawADisputeBlocksOnce(held: ChargeState, notice: Notice): bool = not(blocksPerson(afterNotice(held, PaymentDisputed), notice))
pure def lawADisputeStands(held: ChargeState, notice: Notice): bool = held == Disputed implies afterNotice(held, notice) == Disputed
pure def lawAnInquiryIsNoDispute(held: ChargeState): bool = held != Disputed implies afterNotice(held, PaymentInquired) != Disputed
pure def lawARepeatedNoticeChangesNothing(held: ChargeState, notice: Notice): bool =
  afterNotice(afterNotice(held, notice), notice) == afterNotice(held, notice)
pure def lawAPaymentIsNeverForgotten(held: ChargeState, notice: Notice): bool =
  held == Paid implies Set(Paid, Refunded, Disputed).contains(afterNotice(held, notice))
```

### A person can remove their card at any time, and records are compared with Stripe every day

Removal works in every mode. The card stops being chargeable at once and is
then detached at Stripe for good. When Stripe cannot be reached, the next run
detaches it. A blocked person's card is detached too, and they stay blocked.

Once a day the service lists the disputes Stripe opened in the last three days
and applies any whose notice never came. Then it lists Stripe's card-gate payments of the last three
days and compares them with its own rows. A payment without a row, a row
without its payment, a state or an amount the two disagree on, and a row left
`sending` for an hour each count as a difference, and any difference tells an administrator
once that day. A successful payment of $2 or $5 without a row gets its row, so
that it can go back. Apart from that and the disputes, the comparison changes nothing.

```quint
pure val compareSeconds = 259200
pure val stuckSeconds = 3600
pure def agrees(held: ChargeState, seen: Seen): bool =
  match held {
    | Recorded => seen == SeenNothing
    | Sending => false
    | Paid => seen == SeenPaid or seen == SeenInquired
    | Failed => seen == SeenNothing or seen == SeenFailed
    | Refunded => seen == SeenRefunded
    | Disputed => seen == SeenDisputed or seen == SeenRefunded
  }
pure def matches(held: ChargeState, seen: Seen, rowCents: int, paidCents: int): bool =
  agrees(held, seen) and (seen == SeenNothing or rowCents == paidCents)
pure def lawAnotherAmountDiffers(held: ChargeState, seen: Seen, rowCents: int, paidCents: int): bool =
  (seen != SeenNothing and rowCents != paidCents) implies not(matches(held, seen, rowCents, paidCents))
pure def lawAMissedDisputeDiffers(held: ChargeState): bool = held != Disputed implies not(agrees(held, SeenDisputed))
pure def lawAPaymentWeCallFailedDiffers(held: ChargeState): bool = held == Failed implies not(agrees(held, SeenPaid))
```

### Samples cover each mode, answer and edge

```quint
pure val listedValues = Set(0, 1, 2)
pure val startBase: StartFacts = { ready: true, allowed: true, enabled: true, commented: true, settled: false, replacesCard: false, authorIsPerson: true,
  sameMode: true, askedAt: 1000000, blocked: false, failed: false, currentTerms: true, startsToday: 0, pagesToday: 0, now: 1000600 }
pure val saveBase: SaveFacts = { consentOpen: true, sameMode: true, attached: true, personBlocked: false, personFailed: false, liveAlready: false,
  takingNew: true, testCard: false, otherAccounts: 0, blockedAccount: false, issuer: "US" }
pure val claimBase: ClaimFacts = { confirmed: true, confirmedAt: 1000000, commented: true, askedInMode: true, activeCard: true, sameMode: true,
  enabled: true, allowed: true, trusted: false, deposit: NoDeposit, closedAt: 740000, charged: false, firstSentAt: 0, claimedToday: 0,
  askCents: 500, acceptedTerms: termsVersion, firstCents: 0, now: 1000600 }
pure val returnedAtValues = Set(740000)
pure val rejectedAtValues = Set(739999, 740000, 740001)
pure val paidCentsValues = Set(200, 300, 500)
pure val rowCentsValues = Set(200, 500)
pure val firstSentAtValues = Set(0, 1000000)
pure val ledgerValues = Set({ firstSentAt: 0, keyUsedAt: 0, payments: 0 }, { firstSentAt: 1000000, keyUsedAt: 0, payments: 0 },
  { firstSentAt: 1000000, keyUsedAt: 1000000, payments: 1 }, { firstSentAt: 1000000, keyUsedAt: 1000300, payments: 1 })
pure val unsettledValues = Set(0, 1, 2)
pure val writtenValues = Set(0, 9, 10, 500, 501)
pure val removedAtValues = Set(999999, 1000000, 1000001)
pure val closeTimeValues = Set(1000000)
pure val markValues = Set(G::Pending, G::Confirmed, G::Waived, G::Reopened, G::Landed, G::Unclear, G::Expired)
pure val chargedAtValues = Set(1000000)
pure val confirmedAtValues = Set(1000000)
pure val dueSinceValues = Set(1000000)
pure val signedAtValues = Set(1000000)
pure val claimedTodayValues = Set(0, 9500, 9501, 9800, 9801, 10000)
pure val takenTodayValues = claimedTodayValues
pure val amountValues = Set(200, 500)
pure val nowValues = Set(999699, 999700, 1000000, 1000300, 1000301, 1000899, 1000900, 1082799, 1082800, 1259199, 1259200, 6183999, 6184000)
pure val startValues = Set(startBase, { ...startBase, ready: false }, { ...startBase, allowed: false }, { ...startBase, enabled: false },
  { ...startBase, commented: false }, { ...startBase, settled: true }, { ...startBase, settled: true, replacesCard: true }, { ...startBase, settled: true, replacesCard: true, blocked: true }, { ...startBase, authorIsPerson: false },
  { ...startBase, blocked: true }, { ...startBase, failed: true }, { ...startBase, sameMode: false }, { ...startBase, currentTerms: false }, { ...startBase, startsToday: 9 },
  { ...startBase, startsToday: 10 }, { ...startBase, pagesToday: 499 }, { ...startBase, pagesToday: 500 }, { ...startBase, now: 3592000 })
pure val saveValues = Set(saveBase, { ...saveBase, consentOpen: false }, { ...saveBase, sameMode: false }, { ...saveBase, attached: false },
  { ...saveBase, personBlocked: true }, { ...saveBase, personFailed: true }, { ...saveBase, takingNew: false }, { ...saveBase, testCard: true, liveAlready: true }, { ...saveBase, otherAccounts: 2 },
  { ...saveBase, otherAccounts: 3 }, { ...saveBase, blockedAccount: true }, { ...saveBase, issuer: "IR" }, { ...saveBase, issuer: "" })
pure val issuerValues = P::countryValues
pure val claimValues = Set(claimBase, { ...claimBase, confirmed: false }, { ...claimBase, now: 1000900 }, { ...claimBase, now: 999999 },
  { ...claimBase, commented: false }, { ...claimBase, askedInMode: false }, { ...claimBase, activeCard: false }, { ...claimBase, sameMode: false }, { ...claimBase, enabled: false },
  { ...claimBase, allowed: false }, { ...claimBase, trusted: true }, { ...claimBase, deposit: DepositOpen }, { ...claimBase, deposit: DepositKept }, { ...claimBase, deposit: DepositReturned({ at: 739999 }) }, { ...claimBase, deposit: DepositReturned({ at: 740000 }) }, { ...claimBase, charged: true }, { ...claimBase, firstSentAt: 917800 }, { ...claimBase, firstSentAt: 917801 }, { ...claimBase, claimedToday: 9500 },
  { ...claimBase, claimedToday: 9501 }, { ...claimBase, askCents: 200, claimedToday: 9800 }, { ...claimBase, askCents: 200, claimedToday: 9801 },
  { ...claimBase, acceptedTerms: priorTermsVersion }, { ...claimBase, acceptedTerms: oldTermsVersion }, { ...claimBase, acceptedTerms: oldTermsVersion, claimedToday: 9800 }, { ...claimBase, acceptedTerms: "" },
  { ...claimBase, firstSentAt: 1000000, firstCents: 200 }, { ...claimBase, firstSentAt: 1000000, firstCents: 200, claimedToday: 9800 },
  { ...claimBase, firstSentAt: 1000000, firstCents: 500 }, { ...claimBase, firstSentAt: 1000000, firstCents: 500, acceptedTerms: oldTermsVersion })
```
