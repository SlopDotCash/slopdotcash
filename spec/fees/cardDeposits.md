# Deposits of the card gate

Operator decision, 24 December 2026 ("build stablecoins now"): a contributor
Slopbot asks for a card may instead pay a refundable US$5.00 deposit in the
stablecoin of Base or Robinhood Chain, into the `SplitDeposits` contract. The
contract has the ABI and events of the [submission deposit
contract](./submissionFeeDeposits.md); it differs in one act: a kept deposit
goes whole to Slop's fee wallet when that is the address the deposit names, or
in one transaction 75% to another address it names and the rest to the fee
wallet.

Operator decision, 26 December 2026: every new ask names the fee wallet, so a
kept deposit goes whole to Slop, and Slop is to pay the project its 75% afterwards
from its own money, as a fee for the project's review work ([project
payments](./projectPayments.md)). A row asked before
that names the project's wallet, and the contract still pays it as above. The
contracts do not change.

Operator decision, 28 December 2026: on a listed project with the
[fixed fee](../backend/submissionFeeSettings.md) the deposit may be SLOP on
Robinhood Chain instead, worth half as much, US$2.50, at the published
[rate](../backend/submissionFeeTerms.md). It uses the same contract, and a kept one goes whole to the fee
wallet. Three quarters of it are then the project's when it gets part, and the
last quarter is burned ([project payments](./projectPayments.md)). None of it is
ever fee income.

The submission-fee Worker reads it as two more ledgers, following the
`robinhood-standing` [precedent](./submissionFeeStandingDeposits.md):
`base-split` and `robinhood-split`.

Slopbot writes the row in `card_deposits` when it asks, fixes its `kept_to`
and decides `refund_due` or `kept_due` on a paid row. This spec is the chain
side only: judging a deposit that names a row, marking the row paid, sending
what the row says, proving where the money went, writing the final outcome
and counting Slop's part as fee income. The chain record, confirmation,
finality, reorganisation and reclaim are those of a pull request's deposit.

## Story: Take, return and split a card gate deposit exactly as it was asked

> As a contributor, I want my deposit to count for my pull request only when
> it is what I was asked for, and everything else returned to me, so that a
> mistake never costs me money.

### The split ledgers are published constants, and a ledger with no contract does nothing

Each ledger names the network whose stablecoin, confirmations, endpoint and
resolver gas it uses, its own contract and the block its scan starts at. The
deposit is exactly 5,000,000 base units (US$5.00) and the project's part is
7,500 basis points. A ledger is published only with a contract and a start
block; until then the Worker skips it and no page offers
it as a way to pay. An entry with only one of the two, or with a malformed
address, is left out the same way, is logged and stops no other ledger.

A ledger name belongs to one contract for good: the scan position, deposit
ids and sends are all kept under it. A new contract is a new entry with a new
name (`base-split-2`) beside the old one, which keeps settling what it holds.
The old entry is marked `closed`: no page offers it, while the Worker reads,
judges, sends and counts it as before, a late deposit included. Emptying an
address would strand the deposits already paid, so it is never the off
switch. A ledger that has sent for another contract is refused. Each entry
also carries its own contract's fee wallet, which never changes, so a later
fee wallet changes no old proof and no old income.

Before a split ledger sends, the Worker reads the contract's fee wallet, its
project basis points and its resolver. Unless all three are the published
ones, nothing is signed on that ledger, and the others go on.
Two ledgers on Base and three on Robinhood Chain share one resolver key, so
they share one nonce sequence and one daily native ceiling, and only one of a
chain's ledgers has a send in flight ([sends](./submissionFeeSends.md)).

```quint
type CardLedger = { ledger: str, chain: str, contract: str, startBlock: int, feeWallet: str, closed: bool }
pure val cardDepositMinor = 5000000
pure val cardDepositBps = 7500
pure val cardLedgers: List[CardLedger] = List(
  { ledger: "base-split", chain: "base-mainnet", contract: "0x668933DF476F2eF370a76D607dd61689B61C4725", startBlock: 75013785,
    feeWallet: "0x8f77C37D8650776bFe73c9b12B15209eE15D9b86", closed: false },
  { ledger: "robinhood-split", chain: "robinhood-mainnet", contract: "0xC0d04fa86E4fb283c17f2Ec0149a578f92E29Cba", startBlock: 146301164,
    feeWallet: "0x8f77C37D8650776bFe73c9b12B15209eE15D9b86", closed: false })
pure def cardLedgerPublished(published: CardLedger): bool = published.contract != "" and published.startBlock > 0
pure def cardLedgerOffered(published: CardLedger): bool = cardLedgerPublished(published) and not(published.closed)
pure def lawClosedLedgerSettlesButTakesNoOffer(published: CardLedger): bool = published.closed implies
  (not(cardLedgerOffered(published)) and cardLedgerPublished(published) == cardLedgerPublished({ ...published, closed: false }))
pure def lawHalfPublishedLedgerIsUnpublished(published: CardLedger): bool =
  (published.contract == "" or published.startBlock == 0) implies not(cardLedgerPublished(published))
pure val publishedBase: CardLedger = { ledger: "base-split", chain: "base-mainnet", contract: "0x0000000000000000000000000000000000000001", startBlock: 1,
  feeWallet: "0x8f77C37D8650776bFe73c9b12B15209eE15D9b86", closed: false }
pure val publishedValues = Set(publishedBase, { ...publishedBase, closed: true }, { ...publishedBase, startBlock: 0 },
  { ...publishedBase, contract: "", startBlock: 0 })
```

### A deposit pays its row only as exactly the asked stablecoin, to the row's address, first

A deposit on a split ledger is judged in this order: the token is in the
network's table (`token_not_accepted`), it is the network's stablecoin, or
SLOP where the row names an amount of it (`card_token_not_stable`), a row has its item (`unknown_item`, judged only
after the 24 hours every unknown item waits), it is kept to the row's address
(`wrong_kept_to`), it is exactly the deposit asked in that token, neither less nor
more (`card_amount_differs`), no other deposit paid the row (`item_already_paid`)
and Slopbot has not decided the row unless this deposit paid it
(`item_already_decided`). Acceptance marks the row paid and records the
deposit as accepted in one batch, so two deposits seen together pay it once.
Deposits whose item has a row are judged first, so a crowd of small deposits
naming made-up items never holds a real one back.
A refused deposit of a listed token goes back whole; one in a token that is
not listed is never touched and its payer reclaims it from the contract.

```quint
import submissionFeeDeposits as D from "./submissionFeeDeposits"
import submissionFeeTerms as T from "../backend/submissionFeeTerms"
import places as P from "../cards/places"
type CardRefusal = CardNoRefusal | CardTokenNotAccepted | CardTokenNotStable | CardUnknownItem | CardWrongKeptTo
  | CardAmountDiffers | CardAlreadyPaid | CardAlreadyDecided
type CardDepositFacts = { kind: T::TokenKind, slopAsked: bool, rowKnown: bool, keptToMatches: bool, amountExact: bool,
  paidBy: D::PaidBy, decided: bool }
pure def cardDepositVerdict(cardFacts: CardDepositFacts): CardRefusal =
  if (cardFacts.kind == T::NoToken) CardTokenNotAccepted
  else if (cardFacts.kind != T::StableToken and not(cardFacts.slopAsked)) CardTokenNotStable
  else if (not(cardFacts.rowKnown)) CardUnknownItem
  else if (not(cardFacts.keptToMatches)) CardWrongKeptTo
  else if (not(cardFacts.amountExact)) CardAmountDiffers
  else if (cardFacts.paidBy == D::OtherDeposit) CardAlreadyPaid
  else if (cardFacts.paidBy != D::ThisDeposit and cardFacts.decided) CardAlreadyDecided
  else CardNoRefusal
pure def lawCardPaidOnlyAsAsked(cardFacts: CardDepositFacts): bool =
  cardDepositVerdict(cardFacts) == CardNoRefusal implies
    ((cardFacts.kind == T::StableToken or (cardFacts.kind == T::SlopToken and cardFacts.slopAsked)) and cardFacts.rowKnown and cardFacts.keptToMatches and cardFacts.amountExact
      and cardFacts.paidBy != D::OtherDeposit and (cardFacts.decided implies cardFacts.paidBy == D::ThisDeposit))
pure val cardFactsBase: CardDepositFacts = { kind: T::StableToken, slopAsked: false, rowKnown: true, keptToMatches: true, amountExact: true,
  paidBy: D::Unpaid, decided: false }
pure val cardFactsValues = Set(cardFactsBase, { ...cardFactsBase, kind: T::NoToken }, { ...cardFactsBase, kind: T::SlopToken },
  { ...cardFactsBase, kind: T::SlopToken, slopAsked: true }, { ...cardFactsBase, kind: T::NoToken, slopAsked: true },
  { ...cardFactsBase, kind: T::SlopToken, slopAsked: true, amountExact: false },
  { ...cardFactsBase, rowKnown: false }, { ...cardFactsBase, keptToMatches: false }, { ...cardFactsBase, amountExact: false },
  { ...cardFactsBase, paidBy: D::OtherDeposit }, { ...cardFactsBase, decided: true },
  { ...cardFactsBase, paidBy: D::ThisDeposit, decided: true })
```

### A deposit is sent only as its row decided, and a kept one proves both parts

Nothing is sent before a deposit is finalized and judged. An accepted one is
kept only on its own row's `kept_due` and refunded on `refund_due`; a refused
one is refunded; every doubt sends nothing. A deposit whose row cannot be
read or marked is logged and left for the next run, and the rest go on. A payout the token refuses parks
that deposit alone, as on every ledger. The finalized `Resolved` event of a
kept deposit is recorded only when its receipt proves the project's part,
75% rounded down, to the address named, and the rest to its ledger's fee
wallet; when the address named is that fee wallet, one transfer of the whole. A refund
proves one transfer of the whole to the payer.

```quint
type CardResolveFacts = { resolveFacts: D::ResolveFacts, keptToMatches: bool }
pure def cardResolveAction(cardResolveFacts: CardResolveFacts): D::ResolveAction =
  val base = D::resolveAction(cardResolveFacts.resolveFacts)
  if (base != D::Keep) base
  else if (cardResolveFacts.resolveFacts.kind != T::NoToken and cardResolveFacts.keptToMatches) D::Keep
  else D::NoAction
pure def cardProjectPart(amount: int, keptToFeeWallet: bool): int =
  if (keptToFeeWallet) 0 else amount * cardDepositBps / 10000
pure def cardSlopPart(amount: int, keptToFeeWallet: bool): int = amount - cardProjectPart(amount, keptToFeeWallet)
pure val slopPartWorth = cardProjectPart(cardDepositMinor * T::slopShareBps / 10000, false)
pure def lawCardKeptOnlyAsDecided(cardResolveFacts: CardResolveFacts): bool =
  cardResolveAction(cardResolveFacts) == D::Keep implies
    (cardResolveFacts.keptToMatches and cardResolveFacts.resolveFacts.kind != T::NoToken and cardResolveFacts.resolveFacts.finalized
      and cardResolveFacts.resolveFacts.paidByThis and cardResolveFacts.resolveFacts.itemOutcome == D::KeptDueOutcome)
pure def lawCardPartsAreTheWhole(amount: int, keptToFeeWallet: bool): bool = amount >= 0 implies
  (cardProjectPart(amount, keptToFeeWallet) + cardSlopPart(amount, keptToFeeWallet) == amount
    and cardProjectPart(amount, keptToFeeWallet) >= 0 and cardSlopPart(amount, keptToFeeWallet) >= 0)
pure def lawCardProjectGetsThreeQuarters(amount: int, keptToFeeWallet: bool): bool =
  (amount == cardDepositMinor and not(keptToFeeWallet)) implies
    (cardProjectPart(amount, keptToFeeWallet) == 3750000 and cardSlopPart(amount, keptToFeeWallet) == 1250000)
pure val cardResolveFactsValues = D::resolveFactsValues.map(f => { resolveFacts: f, keptToMatches: true })
  .union(D::resolveFactsValues.map(f => { resolveFacts: f, keptToMatches: false }))
pure val amountValues = Set(0, 1, 3, 4999999, 5000000)
```

### A payer on the US sanctions list is never accepted, kept or refunded, and an unread list delays only that deposit

Operator decision, 26 December 2026. The list is the public oracle contract on
Base that answers `isSanctioned` for one address, read at the latest block
through the Worker's own Base endpoint. It answers for both chains, because one
key has one address on each.

The payer is looked up before a deposit is accepted, and again just before it
is sent, back or kept. One on the list is held where it is for good: the deposit
is refused as `payer_sanctioned` or keeps that reason beside its judgement, an
error is logged, no send names it, and its row is never marked paid by it. Only
one 32-byte word that is exactly zero is a clean answer, and exactly one a
listed one. A failed read, a late one, another chain and any other answer are no
answer: that deposit waits for the next run and is logged, and every other one
goes on. One pass over the deposits stops asking after ten reads without an
answer, and those it did not ask about wait too. A deposit that would be refused is
looked up only before it goes back. A send already signed is not taken back.
The contract lets any payer take an unsettled deposit back after 45 days, and
Slop cannot stop that.

A project's wallet is looked up in the same way before it is
[recorded](../slopbot/cardDeposits.md).

```quint
pure val payerListedReason = "payer_sanctioned"
type ListRead = ListedNo | ListedYes | ListUnread
type ScreenStep = ScreenPass | ScreenHold | ScreenWait
pure val sanctionsOracle = "0x3A91A31cB3dC49b4db9Ce721F50a9D076c8D739B"
pure val sanctionsChainId = 8453
pure val unreadLimit = 10
pure def listRead(answer: str): ListRead =
  if (answer == "0x0000000000000000000000000000000000000000000000000000000000000000") ListedNo
  else if (answer == "0x0000000000000000000000000000000000000000000000000000000000000001") ListedYes
  else ListUnread
pure def screened(listing: ListRead): ScreenStep =
  if (listing == ListedNo) ScreenPass else if (listing == ListedYes) ScreenHold else ScreenWait
pure def lawOnlyACleanAnswerMovesMoney(listing: ListRead): bool = screened(listing) == ScreenPass iff listing == ListedNo
pure def lawNoAnswerHoldsNobody(listing: ListRead): bool = listing == ListUnread implies screened(listing) == ScreenWait
pure def lawAnEmptyAnswerIsNoAnswer(answer: str): bool =
  not(Set("0x0000000000000000000000000000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000000000000000000000000000001").contains(answer))
    implies listRead(answer) == ListUnread
pure val listingValues = Set(ListedNo, ListedYes, ListUnread)
pure val answerValues = Set("0x0000000000000000000000000000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000000000000000000000000000001",
  "0x", "0x0", "0x01", "0x0000000000000000000000000000000000000000000000000000000000000002")
```

### Only Slop's part of a kept deposit is fee income, once

A kept deposit counts from its finalized, accepted row alone, at its
resolution time. The whole amount counts only when it was kept to the fee
wallet and the `card_deposits` row it paid says the project gets no part. In
every other case the amount less 75% counts: when it named a project, whose
part the contract paid; when it was kept to the fee wallet and the row says the
project gets part, which Slop then has to pay out of what it holds; and when no
row it paid can be read, because the smaller figure can never spend a project's
money. All are read by the terms of the deposit's own ledger, its fee wallet
included. The project's part is never income, wherever it is held. The receipt key is the
deposit on its own ledger, so a deposit of the same number on the other
contract of the chain is another receipt, and a transfer seen in the wallet
is no second source: [buyback income](./composition.md) reads no plain
transfers.

A kept SLOP deposit is no income at all, whoever gets part. The project's three
quarters are to be paid and the last quarter is to be burned. When the project
gets no part, Slop keeps those three quarters in the fee wallet and spends them
on nothing.

```quint
type CardShare = ShareTold | ShareNotTold | ShareUnread
type CardKeptRow = { kept: bool, accepted: bool, finalized: bool, resolved: bool, keptToFeeWallet: bool, share: CardShare, slop: bool, amount: int }
pure def cardWhollySlops(keptToFeeWallet: bool, share: CardShare): bool = keptToFeeWallet and share == ShareNotTold
pure def cardSettled(cardKept: CardKeptRow): bool = cardKept.kept and cardKept.accepted and cardKept.finalized and cardKept.resolved
pure def cardIncome(cardKept: CardKeptRow): int =
  if (cardSettled(cardKept) and not(cardKept.slop)) cardSlopPart(cardKept.amount, cardWhollySlops(cardKept.keptToFeeWallet, cardKept.share))
  else 0
pure def cardProjectDue(cardKept: CardKeptRow): int =
  if (cardSettled(cardKept) and cardKept.keptToFeeWallet and cardKept.share == ShareTold) cardProjectPart(cardKept.amount, false)
  else 0
pure def cardBurnDue(cardKept: CardKeptRow): int =
  if (cardSettled(cardKept) and cardKept.keptToFeeWallet and cardKept.slop) cardSlopPart(cardKept.amount, false) else 0
pure def lawKeptSlopIsNeverIncome(cardKept: CardKeptRow): bool = cardKept.slop implies cardIncome(cardKept) == 0
pure def lawKeptSlopIsPaidAndBurnedWhole(cardKept: CardKeptRow): bool =
  (cardKept.amount >= 0 and cardSettled(cardKept) and cardKept.keptToFeeWallet and cardKept.slop and cardKept.share == ShareTold) implies
    cardProjectDue(cardKept) + cardBurnDue(cardKept) == cardKept.amount
pure def lawOnlySlopIsBurned(cardKept: CardKeptRow): bool = not(cardKept.slop) implies cardBurnDue(cardKept) == 0
pure def lawCardProjectPartIsNeverIncome(cardKept: CardKeptRow): bool =
  (cardKept.amount >= 0 and not(cardWhollySlops(cardKept.keptToFeeWallet, cardKept.share))) implies
    cardIncome(cardKept) <= cardKept.amount - cardProjectPart(cardKept.amount, false)
pure def lawCardIncomeAndDueAreWhatSlopHolds(cardKept: CardKeptRow): bool =
  (cardKept.amount >= 0 and cardSettled(cardKept) and cardKept.keptToFeeWallet and cardKept.share != ShareUnread and not(cardKept.slop)) implies
    cardIncome(cardKept) + cardProjectDue(cardKept) == cardKept.amount
pure def lawCardNothingIsDueTwice(cardKept: CardKeptRow): bool = not(cardKept.keptToFeeWallet) implies cardProjectDue(cardKept) == 0
pure def lawCardUnkeptIsNoIncome(cardKept: CardKeptRow): bool = not(cardKept.kept) implies cardIncome(cardKept) == 0
pure val cardKeptBase: CardKeptRow = { kept: true, accepted: true, finalized: true, resolved: true, keptToFeeWallet: false, share: ShareTold, slop: false, amount: 5000000 }
pure val cardKeptValues = Set(cardKeptBase, { ...cardKeptBase, keptToFeeWallet: true }, { ...cardKeptBase, keptToFeeWallet: true, share: ShareNotTold },
  { ...cardKeptBase, keptToFeeWallet: true, slop: true, amount: 190000000 }, { ...cardKeptBase, keptToFeeWallet: true, share: ShareNotTold, slop: true, amount: 7 },
  { ...cardKeptBase, keptToFeeWallet: true, share: ShareUnread }, { ...cardKeptBase, share: ShareUnread }, { ...cardKeptBase, keptToFeeWallet: true, amount: 3 }, { ...cardKeptBase, kept: false },
  { ...cardKeptBase, accepted: false }, { ...cardKeptBase, finalized: false }, { ...cardKeptBase, resolved: false })
```

### Anyone may read a deposit's state, and a way to pay is offered only while it would count

`GET /api/v1/submission-fee/cards/:repositoryId/:pullNumber` answers the row
Slopbot asked: its item, the amount, whether the project gets a part, whether
it is paid, its outcome and its transactions. It offers a way to pay for each
published ledger that is not closed only while the row is unpaid and undecided, the ask it
belongs to still stands, is less than 30 days old and Slopbot is asking on
that repository, with the gate on and Slopbot installed. Robinhood Chain offers
SLOP as a second way when the row names an amount of it. An ask Slopbot closed for want of a card still stands,
because paying reopens its pull request; a settled one does not. After 30
days a deposit could only be sent back, so none is offered. A gate that is
not live and a ledger with no contract offer none: the chains hold real
money. The answer names no person. It says whether the contract itself pays the
project (`paysProject`), as it does for a row that names another address than
the fee wallet.

A paid deposit held because its payer is [listed](#a-payer-on-the-us-sanctions-list-is-never-accepted-kept-or-refunded-and-an-unread-list-delays-only-that-deposit)
stays due for good. The answer then says it is on hold (`onHold`) and never why.
A deposit that was sent back or kept is not on hold.

It offers no way to pay either to a request from a
[blocked place](../cards/places.md), and says so (`blocked`). No cache keeps the
answer, so one place's answer never reaches another. The place is no part of what decides a deposit
already paid.

```quint
type CardWayFacts = { published: bool, paid: bool, decided: bool, askStands: bool, askRecent: bool, asking: bool, blocked: bool }
pure def cardWayOffered(wayFacts: CardWayFacts): bool =
  wayFacts.published and not(wayFacts.paid) and not(wayFacts.decided) and wayFacts.askStands and wayFacts.askRecent and wayFacts.asking
    and not(wayFacts.blocked)
pure def lawNoWayAfterPaidOrSettled(wayFacts: CardWayFacts): bool =
  (wayFacts.paid or wayFacts.decided or not(wayFacts.askStands) or not(wayFacts.askRecent) or not(wayFacts.asking) or not(wayFacts.published))
    implies not(cardWayOffered(wayFacts))
pure def lawABlockedPlaceIsOfferedNoWay(wayFacts: CardWayFacts): bool = wayFacts.blocked implies not(cardWayOffered(wayFacts))
pure def depositOnHold(paid: bool, reason: str, finished: bool): bool = paid and reason == payerListedReason and not(finished)
pure def lawASettledDepositIsNotOnHold(reason: str): bool = not(depositOnHold(true, reason, true))
pure def lawOnlyTheListHolds(reason: str): bool = depositOnHold(true, reason, false) implies reason == payerListedReason
pure val reasonValues = Set("", payerListedReason, "card_amount_differs")
pure def depositPlaceBlocked(place: P::Place): bool = P::placeBlocked(place)
pure def lawAnUnknownPlaceMayPay(region: str): bool = not(depositPlaceBlocked({ country: "", region: region }))
pure val regionValues = P::regionValues
pure val wayBase: CardWayFacts = { published: true, paid: false, decided: false, askStands: true, askRecent: true, asking: true, blocked: false }
pure val wayFactsValues = Set(wayBase, { ...wayBase, published: false }, { ...wayBase, paid: true }, { ...wayBase, decided: true },
  { ...wayBase, askStands: false }, { ...wayBase, askRecent: false }, { ...wayBase, asking: false }, { ...wayBase, blocked: true })
```
