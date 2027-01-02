# Card pages

Operator decision, 23 December 2026: the site carries what a contributor and
a maintainer do with the [card gate](./cardGate.md). `/slopbot/card/<owner>/<repo>/<number>`
is where Slopbot's comment sends a contributor, Settings holds their saved card
and past charges, and `/slopbot/setup` is where a maintainer turns the gate on.
The site holds no payment key. It reaches the [card service](../cards/charges.md)
through the service binding `SLOP_CARDS`, and Slopbot through the binding it
already had.

`/slopbot` offers the gate to maintainers. Its button opens `/slopbot/setup`. It
says what a contributor is asked and may pay, that Rowoon Inc. provides the card
service, and links the terms.

`/slopbot/terms` holds the terms a contributor accepts. It names Rowoon Inc. as
the provider, under license from Slop Cash, and shows the version that is
recorded with a consent. It says what is charged and when nothing is, the
notice, the refunds, the limits, and what a failed charge, a removed card or a
dispute does to an account, as the gate and the card service do them. It also says
that card income is not part of the SLOP buyback. `/privacy` names Stripe and
Rowoon Inc. and lists every record the two services keep about a person, and why.
Any change to what is charged or kept changes these two pages with it, and
`/privacy` carries the date of the current card terms.

`/slopbot/maintainer-terms` holds the terms an admin accepts for the
[project's share](../cards/shares.md), under the version recorded with the
opt-in. It names Rowoon Inc. as the one that will pay, and says what the share
is, its limits, the wait, what cancels or pauses it and where money can go at
first. Payouts start on their own days: for cards when the
[card payouts](../cards/payouts.md) are switched on, and for deposits when a first
[stablecoin payment](../fees/projectPayments.md) is paid. That page and the setup
page say which have not started.
Operator decision, 26 December 2026: `/slopbot` and its link preview lead with
the share, as what a project earns when it rejects a pull request. That page
names the percentage, the monthly limit on cards and which repositories
qualify, and sends the reader to the maintainer terms for the wait and when
payouts start. It never says that a project has been paid, and gives no date,
until that is so.

`/slopbot/deposit/<owner>/<repo>/<number>` is where the comment sends a
contributor who would rather pay a [refundable deposit](./cardDeposits.md) than
save a card, and `/slopbot/deposit-terms` holds its terms. Slop Cash alone
provides the deposit, so no page about cards names it. The
[pay pages](../frontend/feePages.md) say what both show, and that nothing offers
a deposit before its contracts are published.

## Story: Save a card, see what it paid, and run the gate from the site

> As a contributor I want to know the rule before I save a card, and to see,
> remove or get back what it paid. As a maintainer I want to turn the gate on,
> name people I trust and let someone off without learning a command.

### The site passes on only the signed-in member's own ID, and is plainly not on without the card service

Every private route takes the member from their own GitHub session and sends
the service that member's permanent ID, never one the browser names. A write
also has to come from this site. When the binding is missing or the service
says it is off, a read answers `on: false`, a write is refused as not on, and
nothing is stored. The release adds the binding only when it published the card
service in the same run, so a site without one stays as it was.

Stripe's notices reach the service through one public address,
`/api/v1/slopbot-cards/stripe`. It has no session and no origin to check, so
the site only bounds it at 256 KiB and passes on the exact bytes and the
signature header. The service alone decides whether they count, and its status
is the answer, so Stripe tries again after a failure. Notices about
[payouts](../cards/payouts.md) come to `/api/v1/slopbot-cards/payouts/stripe` in
the same way, with a signing secret of their own.

```quint
import cardGate as G from "./cardGate"
import charges as C from "../cards/charges"
type SiteCards = CardsNotOn | CardsOn
pure def siteCards(bound: bool, mode: G::CardMode): SiteCards =
  if (bound and mode != G::CardOff) CardsOn else CardsNotOn
pure def lawNothingIsOnWithoutTheService(mode: G::CardMode): bool = siteCards(false, mode) == CardsNotOn
pure def lawOffIsNotOn(bound: bool): bool = siteCards(bound, G::CardOff) == CardsNotOn
```

### The card page sends only the author of a standing ask to Stripe, and says what the service knows now

The page shows the pull request, the price of its own ask, the three days'
notice, who bills it, and that saving a card also brings back the person's other pull requests
closed for want of one. The page and the box that agrees to it both link the
terms. The box starts empty, and the version of the words shown goes with the
request. The address that comes back from
Stripe proves nothing: the page asks the service again, says a card is saved
only when the service holds one, and otherwise offers another look or another
try. Someone else's pull request, a decided one and one nobody asked about all
read the same.

Beside the price it says that the project gets part of it, only when the ask
said so, and how many of the last decided pull requests the project merged, only
when there are enough of them. An older ask at another price names the current
one too, because the agreement covers later pull requests, and its box agrees to
"up to" the current price. Someone whose card is saved sees the price of this ask,
the share and the merges too, and one who replaces the card sees the later price
as well. Settings shows each charge at the amount it was,
never at the current price.

Someone in one of the [blocked places](../cards/places.md) cannot open Stripe's
page. The page says that US sanctions law stops the payment and that a
maintainer can trust the account instead. The rest of the page and the review
stay as they are, a card saved earlier still shows, and only its replacement is
gone. The place is read again when the person asks to go to Stripe, from the
request that asks, and a refused one records nothing.

An account whose charge failed or that disputed one cannot save another card
until Slop Cash clears it by hand. Someone whose sign-in ran out while they were
at Stripe is told to sign in to see whether the card was saved, and comes back
to the same address.

```quint
import places as P from "../cards/places"
type SavingTry = NeverTried | TryOpen | TrySaved | TryRefused | TryWithdrawn
type CardPage = PageNotOn | PageNotAsked | PageHeld | PageSaved | PageStillChecking | PageTermsMoved | PageTooMany
  | PageCardRefused | PagePlaceBlocked | PageAgree
type CardPageFacts = { start: C::StartAnswer, saved: bool, held: bool, lastTry: SavingTry, returned: bool, sameTerms: bool, placeBlocked: bool }
pure def cardPage(facts: CardPageFacts): CardPage =
  if (facts.start == C::CardsOff) PageNotOn
  else if (facts.start == C::NotAsked) PageNotAsked
  else if (facts.held or facts.start == C::PersonBlocked) PageHeld
  else if (facts.returned and facts.lastTry == TryOpen) PageStillChecking
  else if (facts.saved) PageSaved
  else if (facts.placeBlocked) PagePlaceBlocked
  else if (not(facts.sameTerms) or facts.start == C::TermsChanged) PageTermsMoved
  else if (facts.start == C::TooManyStarts) PageTooMany
  else if (facts.lastTry == TryRefused) PageCardRefused
  else PageAgree
pure def offersCard(page: CardPage): bool = page == PageAgree or page == PageCardRefused
pure def lawOnlyAStandingAskOffersACard(facts: CardPageFacts): bool =
  offersCard(cardPage(facts)) implies (facts.start == C::MayStart and not(facts.held) and not(facts.saved) and facts.sameTerms)
pure def lawABlockedPlaceIsNeverOfferedACard(facts: CardPageFacts): bool =
  facts.placeBlocked implies not(offersCard(cardPage(facts)))
type StripeStep = AskTheService | RefuseThePlace
pure def stripeStep(place: P::Place): StripeStep = if (P::placeBlocked(place)) RefuseThePlace else AskTheService
pure def lawAnUnknownPlaceStillAsks(region: str): bool = stripeStep({ country: "", region: region }) == AskTheService
pure def lawTheReturnAddressNeverSavesACard(facts: CardPageFacts): bool =
  cardPage(facts) == PageSaved implies facts.saved
```

### A person with a saved card can replace it without removing it first

Operator decision, 24 December 2026: a card that is about to expire must have a
way out other than a removal, which locks the account during a notice. A page
that says a card is saved offers to replace it, with the same box to agree to,
from any pull request that may open Stripe's page. That includes a rejected one
whose charge can still come. The old card stays until the service has saved the
new one. A new one that cannot be used changes nothing, and the page says the
earlier card still stands. Settings links to that page for a pull request in its
notice.

```quint
pure def offersReplacement(facts: CardPageFacts): bool = cardPage(facts) == PageSaved and facts.start == C::MayStart and facts.sameTerms and not(facts.placeBlocked)
pure def lawOnlyASavedCardIsReplaced(facts: CardPageFacts): bool =
  offersReplacement(facts) implies (facts.saved and not(facts.held) and not(offersCard(cardPage(facts))))
pure def lawABlockedPlaceReplacesNoCard(facts: CardPageFacts): bool =
  facts.placeBlocked implies not(offersReplacement(facts))
```

### Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out

The section names the card's state and the day it was saved. The service keeps
no card number, so none is shown. It lists each charge with its pull request,
offers the refund while the service says one is due, and lists the pull
requests still in their notice that no [deposit](./cardDeposits.md) bars from a charge, each with the price its ask stored.
Removing a card needs a second press, and the
warning says that removing one after a rejection and before its charge stops
the account from using cards with Slopbot until the rejection is withdrawn or
Slop Cash clears it. It also says that open pull
requests that need a card are asked for one again, with a new 24 hours.

```quint
type HolderState = HolderNone | HolderActive | HolderFailed | HolderBlocked | HolderRemoved
pure def cardHeld(holder: HolderState): bool = holder == HolderFailed or holder == HolderBlocked
pure def mayRemoveCard(holder: HolderState): bool = holder == HolderActive
pure def lawAHeldCardIsNotRemovedHere(holder: HolderState): bool = cardHeld(holder) implies not(mayRemoveCard(holder))
```

### Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub

Reading and changing a repository's gate reads the member's access through the
Slopbot installation each time. One member does that at most 60 times in ten
minutes. A repository that does not exist, one GitHub does not show and one the
member may not write to all get the same answer. The page lists the latest 50 pull requests
that were asked, with what became of them and, during a notice, the price the ask
stored. A waive is recorded at once, so
nothing more can be charged and a charge already made is refunded. One whose
deposit was already kept is refused, because nothing can bring it back. Then
Slopbot is asked to say so on the pull request. When Slopbot cannot be reached
the waive still stands and the page says that the comment waits. Trusting an
account by its login puts its permanent ID on the list at once, with the login
it had then, so that the page asks GitHub for no names, and asks
Slopbot to reopen what it closed; a pull request of theirs in its notice is
waived. Slopbot reads the sender's access again before it waives.

Turning the gate on may carry the browser tab's `source` tag, read the same way
as when a project is created ([projects](../backend/projects.md)). The first
valid tag a repository brings is kept in `card_repositories`, best effort: it
never changes, delays or refuses the switch, and a malformed tag is ignored.

An operator who holds the operator secret can clear an account that Slop Cash
locked: `POST /api/v1/operator/card-accounts` with the account's permanent ID
and a reason. The [card service](../cards/charges.md) records it. Anyone else is
told there is nothing there.

The same secret reads `GET /api/v1/operator/card-totals`: which repositories
have the gate, and how many pull requests were asked, cards saved and charges
made, counted by day, repository, mode and state, and which GitHub accounts
installed Slopbot, on which day, and whether they have since removed or
suspended it. It names no contributor, no card and no pull request, and it
changes nothing. `GET
/api/v1/operator/fee-totals` answers the same secret with the pull requests
that listed projects asked to pay the submission fee, the deposits kept, and
what kept Slopbot fees left for their projects, counted by day and repository.
Kept SLOP deposits are listed apart from the $5 stablecoin ones. A listed
project's card asks are in the first address, which marks its repositories.
It names no contributor, wallet, transaction or pull request, and it changes
nothing.

It also reads `GET /api/v1/operator/card-payees`, which lists the people named
to be paid with the name Stripe gives, and `POST` there records a tax form that
is on file ([payouts](../cards/payouts.md)). The secret does not say who holds
it, so each record carries the name they type. That is not enough for a decision
about a name on the sanctions list, so the secret cannot make one.

An administrator reads the names that wait for a decision on the Administration
page, `GET /api/v1/admin/card-payee-names`. An owner decides there with a
written reason, `POST` on the same address, and the card service keeps the
decision with the owner's account number from the session. Other members are
refused.

A stale-pull-request job that runs on a person's own token looks like that
person to GitHub, so the page tells maintainers to run it as a bot.

```quint
pure val setupPerWindow = 60
pure val setupWindowSeconds = 600
pure def setupAdmitted(recent: int): bool = recent < setupPerWindow
pure def lawTheSixtyFirstWaits(recent: int): bool = recent >= setupPerWindow implies not(setupAdmitted(recent))
type Outcome = NoOutcome | Marked({ mark: G::RejectionMark })
type Money = NoMoney | Held({ state: C::ChargeState })
type PullShown = WaitingForCard | WaitingForDecision | ClosedWithoutCard | InNotice | ChargeSending | ChargePaid | ChargeFailed
  | ChargeDisputed | RefundComing | ChargeRefunded | ChargeWaived | ChargeNoted | OwesNothing
pure def isMarked(ruling: Outcome, mark: G::RejectionMark): bool = match ruling { | Marked(held) => held.mark == mark | NoOutcome => false }
pure def forgiven(ruling: Outcome): bool = ruling != NoOutcome and not(isMarked(ruling, G::Confirmed))
pure def pullShown(ask: G::AskState, ruling: Outcome, money: Money): PullShown =
  match money {
    | Held(charge) =>
        if (charge.state == C::Recorded) ChargeNoted
        else if (charge.state == C::Refunded) ChargeRefunded
        else if (charge.state == C::Disputed) ChargeDisputed
        else if (charge.state == C::Failed) (if (forgiven(ruling)) ChargeWaived else ChargeFailed)
        else if (forgiven(ruling)) RefundComing
        else if (charge.state == C::Paid) ChargePaid
        else ChargeSending
    | NoMoney =>
        if (isMarked(ruling, G::Waived)) ChargeWaived
        else if (isMarked(ruling, G::Pending) or isMarked(ruling, G::Confirmed)) InNotice
        else if (ask == G::Asked) WaitingForCard
        else if (ask == G::Carded) WaitingForDecision
        else if (ask == G::ClosedForCard) ClosedWithoutCard
        else OwesNothing
  }
pure def mayWaive(shown: PullShown): bool =
  Set(WaitingForCard, WaitingForDecision, ClosedWithoutCard, InNotice, ChargeSending, ChargePaid).contains(shown)
pure def lawMoneyTakenCanBeWaived(ask: G::AskState, ruling: Outcome): bool =
  mayWaive(pullShown(ask, ruling, Held({ state: C::Paid }))) or forgiven(ruling)
pure def lawANoticeCanBeWaived(ask: G::AskState): bool = mayWaive(pullShown(ask, Marked({ mark: G::Pending }), NoMoney))
```

### Setup shows whether a repository earns, and its admin turns the share on

Operator decision, 24 December 2026: the setup page says whether the repository
gets the [project's share](../cards/shares.md), and what stops it when it does
not: it is younger than 183 days, fewer than three outside people have merged
work there, nobody opted in, or GitHub could not be read. Next to that it shows
what waits its 60 days, what is ready, how much this UTC month's shares come to,
and until when two disputes pause new ones. Only shares and disputes of the
mode Slopbot runs in now count.

Someone with write access sees all of it. Turning the share on needs admin
access, read from GitHub at that moment, the current maintainer terms, and a
repository that qualifies. Otherwise the answer names what is missing and
nothing is stored. The same admin turning it on again changes nothing while the
same terms stand. Another admin who does it takes the share over. While money
of the project waits, the page offers that to everyone who sees it, so it says
nothing about anyone. Turning the gate off or on does not touch the share.

Slopbot reads GitHub as its own installation on the repository, which can see
private members. It asks about each person whose work was merged, one by one,
whether they are a member or can write there. An answer that is not clear, or
that is about another account, ends the look there: a doubt never counts as an
outside person.

A look checks at most twelve people and takes at most 15 seconds, after at most
five for the owner, because a pull request may be waiting for its comment. It
stops at the third outside person. The people it settled and the page it reached
are kept, and the next look goes on from there, so a project with many private
members gets its answer after a few looks. Until then the count is not finished
and what was known stands. Fewer than three is an answer only once everyone was
checked.

What GitHub said is kept with the time it was read. Slopbot counts again at most
once a day, and no more once it has found three people. Each look first notes
that it began, and until it finishes the count no other starts within a minute,
so pull requests that arrive together cost one look and one that was cut off
still makes the next wait. The owner is
read from GitHub at each look. A new owner is different: it clears the opt-in at
once, and the people are counted again, because one of them may be the new
owner. When the owner cannot be read, the answer is unknown and what is stored
stays.

```quint
import shares as S from "../cards/shares"
pure val earningReadSeconds = 86400
pure val earningRetrySeconds = 60
pure val earningOwnerSeconds = 5
pure val earningCountSeconds = 15
pure val earningPeoplePerLook = 12
type LookResult = CountPeople | GoOnLater
pure def lookResult(outsiders: int, sawAll: bool): LookResult =
  if (outsiders >= S::earningPeople or sawAll) CountPeople else GoOnLater
pure def lawPartOfThePeopleIsNoAnswer(people: int): bool =
  people < S::earningPeople implies lookResult(people, false) == GoOnLater
pure def looksAgain(known: bool, people: int, checkedAt: int, unreadAt: int, now: int): bool =
  now >= unreadAt + earningRetrySeconds and
    (not(known) or (people < S::earningPeople and now >= checkedAt + earningReadSeconds))
pure def lawOneLookADay(people: int, checkedAt: int, unreadAt: int, now: int): bool =
  now < checkedAt + earningReadSeconds implies not(looksAgain(true, people, checkedAt, unreadAt, now))
pure def lawEnoughPeopleAreNotCountedAgain(checkedAt: int, unreadAt: int, now: int): bool =
  not(looksAgain(true, S::earningPeople, checkedAt, unreadAt, now))
pure def lawAFailedLookWaits(known: bool, people: int, checkedAt: int, unreadAt: int, now: int): bool =
  now < unreadAt + earningRetrySeconds implies not(looksAgain(known, people, checkedAt, unreadAt, now))
type OptInStep = RecordOptIn | OptInUnread | OptInNotAdmin | OptInTermsMoved | OptInTooNew | OptInTooFewPeople
pure def optInStep(answer: S::OptInAnswer, earning: S::Earning): OptInStep =
  if (answer == S::NotAdmin) OptInNotAdmin
  else if (answer == S::MaintainerTermsMoved) OptInTermsMoved
  else if (answer == S::AdminUnread or earning == S::EarningUnknown) OptInUnread
  else if (earning == S::TooNew) OptInTooNew
  else if (earning == S::TooFewPeople) OptInTooFewPeople
  else RecordOptIn
pure def lawOnlyAQualifyingRepositoryOptsIn(answer: S::OptInAnswer, earning: S::Earning): bool =
  optInStep(answer, earning) == RecordOptIn iff (answer == S::OptedIn and Set(S::NotOptedIn, S::Earns).contains(earning))
```

### A named payee opens setup without write access, and sees only their own step

The person a project names to be paid may not be able to write to it. They open
the same page and see the payee step and what the project was paid, and nothing
about pull requests, trust or the switch. Anyone else without write access is
told the repository was not found, whether or not someone is named. When the
card service cannot say anything about payouts, someone with write access sees
the page as it was before there were any.

```quint
import payouts as O from "../cards/payouts"
type SetupView = WholeSetup | OnlyTheirStep | NoSetup
pure def setupView(mayWrite: bool, isPayee: bool, payouts: O::PayoutPage): SetupView =
  if (mayWrite) WholeSetup
  else if (isPayee and payouts != O::PageUnchanged) OnlyTheirStep
  else NoSetup
pure def lawAStrangerSeesNothing(payouts: O::PayoutPage): bool = setupView(false, false, payouts) == NoSetup
pure def lawBeingPaidGivesNoSetup(payouts: O::PayoutPage): bool = setupView(false, true, payouts) != WholeSetup
```

### Setup offers Sloperator once the gate is on, and says what a close costs

Operator decision, 27 December 2026: while the gate is on, the setup page offers
Sloperator, which can review, fix, merge or close pull requests for the
maintainer. Beside the offer it says that a pull request Sloperator closes from
the maintainer's account counts as their rejection, so the contributor may pay,
and that they can waive it. While the gate is off the page does not mention it.
The link goes through `/go/slopbot-setup/sloperator`, so its visits are counted
apart from other links to Sloperator.

```quint
pure def offersSloperator(gateOn: bool): bool = gateOn
pure def lawNoOfferBeforeTheGate(gateOn: bool): bool = not(gateOn) implies not(offersSloperator(gateOn))
```

### Setup opens on what the maintainer came for, and ends with what they can fund

Operator decision, 28 December 2026: `/slopbot/setup` is the one setup page for
the card gate and [private reports](../security/privateReports.md). `/slopbot`
sends a maintainer there with the gate first, and `/secure-your-repo` sends them
with `for=reports`, which puts private reports first and folds the card gate to
one line and a button, so a maintainer who came for reports is not walked
through card setup (operator decision, 29 December 2026). The address changes
only the order and that fold. Each switch stays as it was until the maintainer presses it, and
signing in keeps both the repository and the order. The page ends with the three
things a maintainer can fund to bring more people: a monthly pool, a prize, or
security rewards. Each needs a listed project, so the page says that listing
comes first and that it starts with a safety check.

```quint
type SetupPart = Cards | Reports | Funding
pure def setupOrder(cameForReports: bool): List[SetupPart] =
  if (cameForReports) [Reports, Cards, Funding] else [Cards, Reports, Funding]
pure def gateFolded(cameForReports: bool, pressed: bool): bool = cameForReports and not(pressed)
pure def lawGateOpenForCards(pressed: bool): bool = not(gateFolded(false, pressed))
pure def lawFoldOpensOnPress(cameForReports: bool): bool = not(gateFolded(cameForReports, true))
pure def lawFundingComesLast(cameForReports: bool): bool = setupOrder(cameForReports)[2] == Funding
pure def lawEachPartShownOnce(cameForReports: bool): bool =
  setupOrder(cameForReports).length() == 3 and setupOrder(cameForReports)[0] != setupOrder(cameForReports)[1]
pure def lawTheirReasonComesFirst(cameForReports: bool): bool =
  setupOrder(cameForReports)[0] == (if (cameForReports) Reports else Cards)
```

### Setup asks for Slopbot only where it is missing

Operator decision, 29 December 2026: before a repository is opened, the page
says that Slopbot has to be on it and links to the install. Once one is open, the
page says that Slopbot is on it, or asks for the install when GitHub says it is
missing. When that could not be read, the page keeps the install line and claims
nothing.

```quint
type SlopbotRead = SlopbotOn | SlopbotMissing | SlopbotUnread
type SlopbotLine = SaysOn | AsksInstall
pure def slopbotLine(read: SlopbotRead): SlopbotLine = match read {
  | SlopbotOn => SaysOn
  | SlopbotMissing => AsksInstall
  | SlopbotUnread => AsksInstall
}
pure def lawSaysOnOnlyWhenRead(read: SlopbotRead): bool = (slopbotLine(read) == SaysOn) iff (read == SlopbotOn)
```

### Samples cover each answer, card and charge

```quint
pure val peopleValues = Set(0, 2, 3, 4)
pure val checkedAtValues = Set(1000000)
pure val unreadAtValues = Set(0, 999941, 1000000)
pure val nowValues = Set(1000000, 1086399, 1086400)
pure val payoutsValues = Set(O::PageUnchanged, O::PageNotStarted, O::PageStarted)
pure val recentValues = Set(0, 59, 60, 61)
pure val startSamples = Set(C::MayStart, C::CardsOff, C::NotAsked, C::TermsChanged, C::PersonBlocked, C::TooManyStarts)
pure val trySamples = Set(NeverTried, TryOpen, TrySaved, TryRefused, TryWithdrawn)
pure val placeValues = P::placeValues
pure val regionValues = P::regionValues
pure val factsValues = tuples(startSamples, Set(true, false), Set(true, false), trySamples, Set(true, false), Set(true, false), Set(true, false))
  .map(((start, saved, held, lastTry, returned, sameTerms, placeBlocked)) =>
    { start: start, saved: saved, held: held, lastTry: lastTry, returned: returned, sameTerms: sameTerms, placeBlocked: placeBlocked })
pure val rulingValues = Set(G::Pending, G::Confirmed, G::Waived, G::Reopened, G::Landed, G::Unclear, G::Expired)
  .map(mark => Marked({ mark: mark })).union(Set(NoOutcome))
pure val moneyValues = Set(C::Recorded, C::Sending, C::Paid, C::Failed, C::Refunded, C::Disputed)
  .map(state => Held({ state: state })).union(Set(NoMoney))
```
