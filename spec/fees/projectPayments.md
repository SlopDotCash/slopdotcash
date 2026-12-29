# Paying projects their part of kept deposits

Operator decision, 26 December 2026. A kept [card gate deposit](./cardDeposits.md)
goes whole to Slop's fee wallet, and Slop then pays the project 75% of it from
its own money, as a fee for the project's review work. This spec is that
payment: USDC on Base and USDG on Robinhood Chain, once a month, to the wallet
the project's admin [set](../slopbot/cardDeposits.md).

Operator decision, 28 December 2026: a kept [SLOP deposit](./cardDeposits.md) is
paid the same way, in SLOP on Robinhood Chain, and the quarter the project does
not get is burned.

The fee wallet is the only signer. A payment is one more kind of send in the
fee wallet's own [journal](./conversion.md): it takes the network's lease, the
next free nonce and gas from the network's daily native budget, so it can never
race the [buyback](./buyback.md), a conversion or a claim. The [signer
boundaries](../settlement/signer.md) name it as an approved exception.

Every doubt waits. A payment that waits stops no other, and nothing here asks a
person to work through a list. Only a payment that the chain cannot settle asks
for one, by email.

## Story: Pay each project its part once, and never use that money for anything else

> As a maintainer, I want my project's part of the deposits we kept to arrive
> each month in the wallet we chose, exactly once.

### The switch is off, record or live, and only live signs

`PROJECT_PAYMENT_MODE` is `off`, `record` or `live`. An empty or unknown value
is `off`. In `record` the Worker writes every payment it would make and signs
nothing. In `live` it signs the recorded ones. Production is `record`. Moving to
`live` is that one word, reviewed and released.

Live signing also needs everything a fee send needs: a production Worker with a
live converter, and the network's key, native limits and the owner's readiness
for the exact wallet. No other network than Base and Robinhood Chain ever pays.
Turning the switch back never takes a sent payment back: its outcome is read in
every mode, also when the converter and the buyback have nothing to do on that
network. Only the converter's own `off`, which stops its whole Worker, stops
this too, and no money moves meanwhile.

```quint
import cardDeposits as CD from "./cardDeposits"
import taxForms as T from "../backend/taxForms"
import runtime as R from "./runtime"
type PaymentSwitch = PaymentsOff | PaymentsRecord | PaymentsLive
pure def paymentSwitchOf(written: str): PaymentSwitch =
  if (written == "live") PaymentsLive else if (written == "record") PaymentsRecord else PaymentsOff
pure def recordsPayments(paymentSwitch: PaymentSwitch): bool = paymentSwitch != PaymentsOff
pure def paysOn(network: R::Network): bool = network == R::Base or network == R::Robinhood
pure def paymentSigns(runtimeState: R::Runtime, paymentSwitch: PaymentSwitch, network: R::Network): bool =
  paymentSwitch == PaymentsLive and paysOn(network) and runtimeState.converterMode == R::Live
    and runtimeState.environment == R::Production and R::networkSigns(runtimeState, network)
pure def readsOutcome(paymentSwitch: PaymentSwitch, network: R::Network, onItsWay: bool): bool =
  paysOn(network) and (onItsWay or recordsPayments(paymentSwitch))
pure def lawASentPaymentIsReadInEveryMode(paymentSwitch: PaymentSwitch, network: R::Network): bool =
  paysOn(network) implies readsOutcome(paymentSwitch, network, true)
pure def lawOnlyLiveSigns(runtimeState: R::Runtime, paymentSwitch: PaymentSwitch, network: R::Network): bool =
  paymentSigns(runtimeState, paymentSwitch, network) implies
    (paymentSwitch == PaymentsLive and runtimeState.published and R::readyFor(runtimeState.ready, network))
pure def lawAnUnknownSwitchIsOff(written: str): bool =
  not(Set("record", "live").contains(written)) implies not(recordsPayments(paymentSwitchOf(written)))
pure val writtenValues = Set("", "off", "record", "live", "Live", "dry_run")
pure val paymentSwitchValues = Set(PaymentsOff, PaymentsRecord, PaymentsLive)
pure val networkValues = Set(R::Base, R::Ethereum, R::Robinhood, R::Solana)
pure val signingRuntime: R::Runtime = { ...R::initial, published: true, source: 1, variableEnabled: true, converterMode: R::Live,
  networks: List(R::Base, R::Robinhood), keys: List(R::Base, R::Robinhood), nativeLimits: List(R::Base, R::Robinhood),
  ready: { base: true, ethereum: false, robinhood: true, solana: false }, publications: 1 }
pure val runtimeStateValues = Set(R::initial, signingRuntime, { ...signingRuntime, converterMode: R::DryRun },
  { ...signingRuntime, environment: R::Staging }, { ...signingRuntime, ready: R::noReadiness }, { ...signingRuntime, keys: List() })
```

### A deposit is due its part once, and never when the contract already paid the project

A deposit is due when it is kept, accepted and finalized, went to its ledger's
fee wallet, and its row says the project gets part. The part is 75% of that
deposit, rounded down, for each deposit by itself. A deposit that names a
project's wallet (asked before 26 December 2026) was paid by the contract as it
was kept, so nothing is due for it, ever. A row that cannot be read is not due
yet.

The part of a kept SLOP deposit is three quarters of that SLOP, counted in
millionths of a SLOP. The last quarter is due to be burned, whether or not the
project gets part, by the same record and the same steps, to the burn address
and to nobody else. When the project gets no part its three quarters stay in the
fee wallet and are spent on nothing.

A payment belongs to a month and pays the deposits kept before that month began,
in UTC. A deposit that could not be paid in one month, because no wallet was set
or something waited, is in a later one.

```quint
pure def dueIn(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): int =
  if (resolvedSecond < monthStart) CD::cardProjectDue(cardKept) else 0
pure def burnIn(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): int =
  if (resolvedSecond < monthStart) CD::cardBurnDue(cardKept) else 0
pure def lawAStablecoinIsNeverBurned(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): bool =
  not(cardKept.slop) implies burnIn(cardKept, resolvedSecond, monthStart) == 0
pure def lawSlopPaidAndBurnedIsNeverMoreThanKept(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): bool =
  (cardKept.slop and cardKept.amount >= 0) implies
    dueIn(cardKept, resolvedSecond, monthStart) + burnIn(cardKept, resolvedSecond, monthStart) <= cardKept.amount
pure def lawAContractPaidDepositIsNeverDue(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): bool =
  not(cardKept.keptToFeeWallet) implies dueIn(cardKept, resolvedSecond, monthStart) == 0
pure def lawOnlyAToldKeptDepositIsDue(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): bool =
  dueIn(cardKept, resolvedSecond, monthStart) > 0 implies
    (CD::cardSettled(cardKept) and cardKept.share == CD::ShareTold and resolvedSecond < monthStart)
pure def lawTheDueIsThreeQuarters(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): bool =
  dueIn(cardKept, resolvedSecond, monthStart) > 0 implies
    dueIn(cardKept, resolvedSecond, monthStart) == CD::cardProjectPart(cardKept.amount, false)
pure val cardKeptValues = CD::cardKeptValues
pure val resolvedSecondValues = Set(99, 100, 101)
pure val monthStartValues = Set(100)
```

### The payment is written before anything is sent, and a deposit is in at most one that has not failed

One record holds one project, network, token and month, and either pays the
project or burns. It names its exact deposits and the part of each, and its
amount is their sum. It is written, and committed,
before anything is signed. That record, not the chain, is what stops a second
payment.

A deposit can be in only one payment that is not failed or dropped, and a SLOP
deposit besides that in only one burn. The database
holds that rule, so no two runs and no mistake in the code can break it. It also
refuses a part that is not 75% of a kept deposit in the fee wallet, a payment
whose amount is not the sum of its parts, a change to anything but its progress,
and any deletion.

A payment is recorded, then sent, then paid or failed. One that was never signed
can be dropped, which frees its deposits; it is dropped and written again when
the project's wallet changed. One that was signed frees them only once it is
proven to have failed. A payment is signed once in its life: its transaction
never changes, so there is never a second transaction that could pay it too.

Nothing over the day's limit can ever be sent, so one record holds at most 133
deposits (US$498.75). A SLOP part counts at US$1.875, what it was worth when it
was asked. A project with more in a month gets more than one record
for it, numbered from 1.

```quint
type PaymentPhase = Recorded | Sent | Paid | Failed | Dropped
pure val depositsPerPayment = 133
pure def holdsDeposits(phase: PaymentPhase): bool = phase != Failed and phase != Dropped
pure def mayJoinPayment(phases: List[PaymentPhase]): bool = phases.every(p => not(holdsDeposits(p)))
pure def holdingCount(phases: List[PaymentPhase]): int = phases.foldl(0, (n, p) => if (holdsDeposits(p)) n + 1 else n)
pure def lawADepositHasOnePayment(phases: List[PaymentPhase]): bool =
  mayJoinPayment(phases) implies holdingCount(phases.append(Recorded)) == 1
pure def mayFollow(phase: PaymentPhase, nextPhase: PaymentPhase): bool =
  (phase == Recorded and (nextPhase == Sent or nextPhase == Dropped)) or (phase == Sent and (nextPhase == Paid or nextPhase == Failed))
pure def lawASignedPaymentIsNeverDropped(phase: PaymentPhase, nextPhase: PaymentPhase): bool =
  (mayFollow(phase, nextPhase) and nextPhase == Dropped) implies phase == Recorded
pure def lawAPaymentIsSignedOnce(phase: PaymentPhase, nextPhase: PaymentPhase): bool =
  (mayFollow(phase, nextPhase) and nextPhase == Sent) implies phase == Recorded
pure def lawPaidIsFinal(phase: PaymentPhase, nextPhase: PaymentPhase): bool = phase == Paid implies not(mayFollow(phase, nextPhase))
pure def lawAFullRecordFitsADay(deposits: int): bool = (deposits >= 0 and deposits <= depositsPerPayment) implies
  (deposits * CD::cardProjectPart(CD::cardDepositMinor, false) <= dayLimitMinor and deposits * CD::slopPartWorth <= dayLimitMinor)
pure val phaseValues = Set(Recorded, Sent, Paid, Failed, Dropped)
pure val nextPhaseValues = phaseValues
pure val phasesValues = Set(List(), List(Failed), List(Dropped, Failed), List(Recorded), List(Failed, Sent), List(Paid))
pure val depositsValues = Set(0, 1, 132, 133, 134)
```

### A payment is signed only when the wallet, the list, the holds and the day all allow it

Right before a payment is signed the Worker reads everything again. It waits
when no wallet is set, or the wallet was set less than 7 days ago; that gives a
project time to notice a change nobody there made. A wallet that differs from
the recorded one drops the record. It waits unless GitHub says, just then,
that the repository still belongs to the owner the wallet was set under and that
the person who set it is still an admin there. Slopbot answers that; when it
cannot, the payment waits. A new owner, or another admin, sets a wallet again. It
waits when the [sanctions
list](./cardDeposits.md) names the wallet or cannot be read, and when an account
on hold is involved: the owner of the wallet, the admin who set it or the admin
who turned the share on. Those are the [payout holds](../backend/payoutHolds.md)
that every other payout asks. They also say no to a wallet on our copy of the
Treasury's list. A hold that could not be read, and a copy of the list last
checked more than seven days ago, never pay. It waits when the payment would
bring the person it is counted for to the line where a [tax
form](../backend/taxForms.md) is needed and none is on file, or when their total
for the year cannot be read.

Slop pays at most US$500 a UTC day in all, over both networks, counted from
every payment signed that day. A SLOP payment counts there, and in the person's
total for the year, by what its deposits were worth when they were asked. The payment that would pass it ends the day, and
goes first the next. A payment that failed on chain is not signed again for the
same project before a day has passed. Each network has one payment on its way at
a time, and the wallet's finalized and latest balances must both hold the
amount.

A burn pays nobody, so no wallet, list, hold or tax form is read for it and it
counts toward no limit. It waits for the switch, for its turn, for a day after a
burn that failed and until the wallet holds the amount.

```quint
type HoldRead = HoldClear | HoldHeld | HoldUnread
type PayeeRead = PayeeStands | PayeeGone | PayeeUnread
type WalletRead = { present: bool, sameAsRecord: bool, ageSeconds: int }
type PayFacts = { signs: bool, wallet: WalletRead, payee: PayeeRead, listing: CD::ListRead, payeeHold: HoldRead, setterHold: HoldRead, sharerHold: HoldRead,
  tax: T::TaxRead, otherOnItsWay: bool, failedToday: bool, signedToday: int, worth: int, amount: int, balance: int }
type PayStep = PaySend | PayWait | PayDrop | PayDayDone
pure val dayLimitMinor = 500000000
pure val walletWaitSeconds = 604800
pure val retrySeconds = 86400
pure def holdsClear(payFacts: PayFacts): bool =
  payFacts.payeeHold == HoldClear and payFacts.setterHold == HoldClear and payFacts.sharerHold == HoldClear
pure def payStep(payFacts: PayFacts): PayStep =
  if (payFacts.wallet.present and not(payFacts.wallet.sameAsRecord)) PayDrop
  else if (not(payFacts.signs) or not(payFacts.wallet.present) or payFacts.wallet.ageSeconds < walletWaitSeconds or payFacts.otherOnItsWay or payFacts.payee != PayeeStands
    or payFacts.failedToday or payFacts.amount <= 0 or payFacts.worth <= 0 or not(holdsClear(payFacts)) or not(T::taxLetsPay(payFacts.tax)) or CD::screened(payFacts.listing) != CD::ScreenPass) PayWait
  else if (payFacts.signedToday + payFacts.worth > dayLimitMinor) PayDayDone
  else if (payFacts.balance < payFacts.amount) PayWait
  else PaySend
pure def lawAnUnreadHoldNeverPays(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies holdsClear(payFacts)
pure def lawNoPaymentWithoutItsTaxForm(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies
  (payFacts.tax != T::TaxFormMissing and payFacts.tax != T::TaxTotalUnread)
pure def lawOnlyTheStandingAdminsWalletIsPaid(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies payFacts.payee == PayeeStands
pure def lawOnlyACleanWalletIsPaid(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies
  (payFacts.listing == CD::ListedNo and payFacts.wallet.present and payFacts.wallet.sameAsRecord
    and payFacts.wallet.ageSeconds >= walletWaitSeconds and payFacts.signs)
pure def lawADayNeverPassesItsLimit(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies
  payFacts.signedToday + payFacts.worth <= dayLimitMinor
pure def lawOnePaymentOnItsWay(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies not(payFacts.otherOnItsWay)
pure val payFactsBase: PayFacts = { signs: true, wallet: { present: true, sameAsRecord: true, ageSeconds: 604800 }, payee: PayeeStands, listing: CD::ListedNo,
  payeeHold: HoldClear, setterHold: HoldClear, sharerHold: HoldClear, tax: T::TaxNotNeeded, otherOnItsWay: false, failedToday: false, signedToday: 0,
  worth: 3750000, amount: 3750000, balance: 3750000 }
pure val payFactsValues = Set(payFactsBase, { ...payFactsBase, signs: false },
  { ...payFactsBase, wallet: { present: false, sameAsRecord: false, ageSeconds: 0 } },
  { ...payFactsBase, wallet: { present: true, sameAsRecord: false, ageSeconds: 604800 } },
  { ...payFactsBase, wallet: { present: true, sameAsRecord: true, ageSeconds: 604799 } },
  { ...payFactsBase, payee: PayeeGone }, { ...payFactsBase, payee: PayeeUnread }, { ...payFactsBase, listing: CD::ListedYes }, { ...payFactsBase, listing: CD::ListUnread }, { ...payFactsBase, payeeHold: HoldUnread },
  { ...payFactsBase, setterHold: HoldHeld }, { ...payFactsBase, sharerHold: HoldUnread }, { ...payFactsBase, tax: T::TaxFormOnFile }, { ...payFactsBase, tax: T::TaxFormMissing }, { ...payFactsBase, tax: T::TaxTotalUnread }, { ...payFactsBase, otherOnItsWay: true },
  { ...payFactsBase, failedToday: true }, { ...payFactsBase, signedToday: 496250000 }, { ...payFactsBase, signedToday: 496250001 },
  { ...payFactsBase, balance: 3749999 }, { ...payFactsBase, amount: 0 }, { ...payFactsBase, worth: 0 },
  { ...payFactsBase, worth: 1875000, amount: 142500000, balance: 142500000 }, { ...payFactsBase, worth: 1875000, amount: 142500000, balance: 142499999 })
type BurnFacts = { signs: bool, otherOnItsWay: bool, failedToday: bool, amount: int, balance: int }
pure def burnStep(burnFacts: BurnFacts): PayStep =
  if (not(burnFacts.signs) or burnFacts.otherOnItsWay or burnFacts.failedToday or burnFacts.amount <= 0 or burnFacts.balance < burnFacts.amount) PayWait
  else PaySend
pure def lawABurnNeedsTheSwitchAndTheAmount(burnFacts: BurnFacts): bool = burnStep(burnFacts) == PaySend implies
  (burnFacts.signs and not(burnFacts.otherOnItsWay) and burnFacts.balance >= burnFacts.amount)
pure val burnFactsValues = tuples(Set(true, false), Set(true, false), Set(true, false), Set(0, 47500000), Set(0, 47500000))
  .map(((burnSigns, burnOther, burnFailed, burnAmount, held)) => { signs: burnSigns, otherOnItsWay: burnOther, failedToday: burnFailed, amount: burnAmount, balance: held })
```

### A payment is signed with room for a much higher gas price

A payment that offers too little for gas would wait in the network's queue, and
every other send of the fee wallet behind it. So a payment offers ten times the
gas price of the moment, plus the usual tip. Only the real price is ever paid.
The offer is cut to what the network's limit for one send allows, and it is
never below the usual offer: when even that does not fit, the payment is not
signed. The whole offer counts against the day's gas budget until the payment is
settled.

The price is not raised on a payment already signed. One payment has one
transaction, and that is simpler to trust than two that share a nonce.

```quint
pure val roomTimes = 10
pure def usualFee(baseFee: int, tip: int): int = baseFee * 12 / 10 + tip
pure def feeCap(gas: int, limit: int, extra: int): int = if (gas <= 0 or limit <= extra) 0 else (limit - extra) / gas
pure def roomyFee(baseFee: int, tip: int, gas: int, limit: int, extra: int): int = {
  val wanted = baseFee * roomTimes + tip
  val most = feeCap(gas, limit, extra)
  if (wanted <= most) wanted else if (most >= usualFee(baseFee, tip)) most else usualFee(baseFee, tip)
}
pure def lawTheOfferIsNeverBelowTheUsual(baseFee: int, tip: int, gas: int, limit: int, extra: int): bool =
  (baseFee >= 0 and tip >= 0 and gas > 0 and limit >= extra) implies roomyFee(baseFee, tip, gas, limit, extra) >= usualFee(baseFee, tip)
pure def lawTheOfferFitsWhenTheUsualDoes(baseFee: int, tip: int, gas: int, limit: int, extra: int): bool =
  (baseFee >= 0 and tip >= 0 and gas > 0 and limit >= extra and usualFee(baseFee, tip) <= feeCap(gas, limit, extra)) implies
    roomyFee(baseFee, tip, gas, limit, extra) <= feeCap(gas, limit, extra)
pure val baseFeeValues = Set(0, 7, 1000)
pure val tipValues = Set(0, 3)
pure val gasValues = Set(1, 65)
pure val limitValues = Set(500, 100000, 1000000)
pure val extraValues = Set(0, 500)
```

### A payment is paid only when it is final on chain and matches its record

The signed bytes are stored with the record before they are broadcast, and only
those bytes are ever sent again. A payment is paid when its transaction is in a
finalized block, succeeded, and moved exactly the recorded amount of the
recorded token once, from the fee wallet to the recorded wallet.

A payment fails only when the chain proves that it can never arrive: its own
transaction is final and reverted, or another final transaction of the fee
wallet used its nonce. Time proves nothing. A node can keep the nonce and lose
the receipt of a payment that did arrive, so a payment that is only missing is
held, for as long as it takes, and never paid again. It settles by itself when
its receipt can be read.

A transaction that is still waiting, or in a block that is not final yet, decides
nothing, so a reorganisation changes no record. One the network no longer knows
is sent again, unchanged, while its nonce is still open. A finalized transaction
that does not match its record is never called paid or failed by itself, because
its token no longer does what this spec assumes. While a payment is held or does
not match, its deposits stay with it and its network pays nobody else. The
[buyback](./buyback.md) goes on, without the money set aside.

An administrator ends such a payment with a decision: a line in
`apps/fees/src/projectPayments/decisions.ts` that names the payment, its
transaction, whether it counts as paid or as failed, and the reason. It is
reviewed and released like any other change, and the reason is kept with the
payment. A missing payment can be decided paid. It can be decided failed only
together with the other transaction that used its nonce, and the Worker checks
that one on chain first. A decision never moves money.

```quint
type LandingRead = NotSeen | InBlock | LandedExact | LandedOther | Reverted | NonceTaken
type PaymentDecision = NoDecision | DecidedPaid | DecidedFailed
type SettleFacts = { landing: LandingRead, noncePassed: bool, decision: PaymentDecision }
type SettleStep = SettlePaid | SettleFailed | SettleAgain | SettleWait | SettleHold | SettleMismatch
pure def settleStep(settleFacts: SettleFacts): SettleStep =
  if (settleFacts.landing == LandedExact) SettlePaid
  else if (settleFacts.landing == Reverted or settleFacts.landing == NonceTaken) SettleFailed
  else if (settleFacts.landing == LandedOther) {
    if (settleFacts.decision == DecidedPaid) SettlePaid else if (settleFacts.decision == DecidedFailed) SettleFailed else SettleMismatch
  }
  else if (settleFacts.landing == InBlock) SettleWait
  else if (not(settleFacts.noncePassed)) SettleAgain
  else if (settleFacts.decision == DecidedPaid) SettlePaid
  else SettleHold
pure def lawPaidOnlyWhenFinalAndExact(settleFacts: SettleFacts): bool = settleStep(settleFacts) == SettlePaid implies
  (settleFacts.landing == LandedExact or settleFacts.decision == DecidedPaid)
pure def lawAMissingPaymentNeverFails(settleFacts: SettleFacts): bool =
  (settleFacts.landing == NotSeen or settleFacts.landing == InBlock) implies settleStep(settleFacts) != SettleFailed
pure def lawOnlyTheChainOrAPersonFails(settleFacts: SettleFacts): bool = settleStep(settleFacts) == SettleFailed implies
  (settleFacts.landing == Reverted or settleFacts.landing == NonceTaken or (settleFacts.landing == LandedOther and settleFacts.decision == DecidedFailed))
pure val settleFactsValues = tuples(Set(NotSeen, InBlock, LandedExact, LandedOther, Reverted, NonceTaken), Set(true, false), Set(NoDecision, DecidedPaid, DecidedFailed))
  .map(((seen, passed, decided)) => { landing: seen, noncePassed: passed, decision: decided })
```

### An administrator is told when a payment needs a person

The administrators get an email when a payment does not match its record, when
one is held, and when one failed for good. A payment counts as held once its
transaction has been missing for an hour after its nonce was used, or once it has
been on its way for a day. An email goes out at most once a day for each reason
and network, for as long as the reason lasts; a failed payment is named once. One
that could not be delivered is tried again on the next run. The email names the
payment and the project, and says how a decision is made.

They are also told when payments that `live` could have signed have waited for 31
days, at most once every 31 days for each network. That email asks for nothing by
itself: it is there so that a doubt which never ends, such as a hold or a list
that cannot be read, does not go unseen. A project that set no wallet has no
payment yet, and nobody is told about it.

```quint
type Telling = TellNothing | TellMismatch | TellHeld | TellFailed | TellWaiting
pure val missingTellSeconds = 3600
pure val onItsWayTellSeconds = 86400
pure val waitingTellSeconds = 2678400
pure def telling(taken: SettleStep, missingSeconds: int, sentSeconds: int): Telling =
  if (taken == SettleMismatch) TellMismatch
  else if (taken == SettleFailed) TellFailed
  else if (taken == SettlePaid) TellNothing
  else if ((taken == SettleHold and missingSeconds >= missingTellSeconds) or sentSeconds >= onItsWayTellSeconds) TellHeld
  else TellNothing
pure def tellsNow(told: Telling, toldToday: bool): bool = told != TellNothing and not(toldToday)
pure def lawAMismatchIsAlwaysTold(missingSeconds: int, sentSeconds: int): bool = telling(SettleMismatch, missingSeconds, sentSeconds) == TellMismatch
pure def lawNothingStaysOnItsWayUntold(taken: SettleStep, missingSeconds: int, sentSeconds: int): bool =
  (taken != SettlePaid and sentSeconds >= onItsWayTellSeconds) implies telling(taken, missingSeconds, sentSeconds) != TellNothing
pure def tellsWaiting(waitedSeconds: int, sinceToldSeconds: int): bool =
  waitedSeconds >= waitingTellSeconds and sinceToldSeconds >= waitingTellSeconds
pure def lawAWaitIsToldAtMostOnceAMonth(waitedSeconds: int, sinceToldSeconds: int): bool =
  sinceToldSeconds < waitingTellSeconds implies not(tellsWaiting(waitedSeconds, sinceToldSeconds))
pure def lawAReasonIsToldOnceADay(told: Telling): bool = not(tellsNow(told, true))
pure val takenValues = Set(SettlePaid, SettleFailed, SettleAgain, SettleWait, SettleHold, SettleMismatch)
pure val missingSecondsValues = Set(0, 3599, 3600)
pure val sentSecondsValues = Set(0, 86399, 86400)
pure val toldValues = Set(TellNothing, TellMismatch, TellHeld, TellFailed, TellWaiting)
pure val waitedSecondsValues = Set(0, 2678399, 2678400)
pure val sinceToldSecondsValues = Set(0, 2678399, 2678400)
```

### Money due to projects and not yet paid is never spent on anything else

The bridge order on Base, the purchase with USDG on Robinhood Chain and every
later use of a fee wallet's stablecoin first take off the parts that are still
due, from the balance they may use. That holds in every mode of the switch.

A part is set aside from the moment Slopbot rules a shared deposit kept, before
it reaches the wallet, until its payment is paid. A deposit whose row cannot be
read is set aside too, and one that a payment on its way names still is. When the
parts cannot be read, nothing is spent that run. The converter sells no USDC or
USDG, and no distribution moves them.

SLOP is set aside the same way: the whole of every SLOP deposit ruled kept, less
what was already paid out of it or burned. The buyback's own burn and a
[distribution](./distributionFunding.md) use only the SLOP that is left.

```quint
type AsideRow = { inWallet: bool, coming: bool, share: CD::CardShare, paid: bool, amount: int }
pure def slopAsideOf(ruledKept: bool, amount: int, paidOut: int, burned: int): int =
  if (not(ruledKept) or paidOut + burned >= amount) 0 else amount - paidOut - burned
pure def lawKeptSlopLeavesOnlyAsPaidOrBurned(ruledKept: bool, amount: int, paidOut: int, burned: int): bool =
  (ruledKept and amount >= 0 and paidOut >= 0 and burned >= 0 and paidOut + burned <= amount) implies
    slopAsideOf(ruledKept, amount, paidOut, burned) + paidOut + burned == amount
pure def asideOf(aside: AsideRow): int =
  if ((aside.inWallet or aside.coming) and aside.share != CD::ShareNotTold and not(aside.paid)) CD::cardProjectPart(aside.amount, false) else 0
pure def spendableAfter(balance: int, setAside: int): int = if (setAside >= balance) 0 else balance - setAside
pure def lawASharedPartStaysUntilPaid(aside: AsideRow): bool =
  (aside.inWallet and aside.share == CD::ShareTold and not(aside.paid)) implies asideOf(aside) == CD::cardProjectPart(aside.amount, false)
pure def lawAnUnreadRowIsSetAside(aside: AsideRow): bool =
  (aside.inWallet and aside.share == CD::ShareUnread and not(aside.paid) and aside.amount >= 2) implies asideOf(aside) > 0
pure def lawNothingSetAsideIsSpent(balance: int, setAside: int): bool = (balance >= 0 and setAside >= 0) implies
  (spendableAfter(balance, setAside) >= 0 and (spendableAfter(balance, setAside) > 0 implies spendableAfter(balance, setAside) + setAside == balance))
pure val asideBase: AsideRow = { inWallet: true, coming: false, share: CD::ShareTold, paid: false, amount: 5000000 }
pure val asideValues = Set(asideBase, { ...asideBase, inWallet: false }, { ...asideBase, inWallet: false, coming: true },
  { ...asideBase, share: CD::ShareUnread }, { ...asideBase, share: CD::ShareNotTold }, { ...asideBase, paid: true })
pure val balanceValues = Set(0, 3749999, 3750000, 10000000)
pure val setAsideValues = Set(0, 3750000, 7500000)
pure val ruledKeptValues = Set(true, false)
pure val amountValues = Set(0, 190000000)
pure val paidOutValues = Set(0, 142500000)
pure val burnedValues = Set(0, 47500000)
```

### What each person was paid is written once, by one function

Tax rules look at the person, not the project, so every payment to a project also
writes one line for the person it is counted for: the GitHub account of the admin
who set the wallet that was paid, as it was when the payment was signed. The line
is written in the same step that marks the payment paid, once for each payment,
and is never changed or deleted. A person's total for a year is the sum of their
lines, over every project and every way of paying. The [card
share](../cards/shares.md) payouts write to the same table through the same
function, and there is no second table.

A payment can come back days after it was made: a bank can return a transfer. The
first line stays, and the same function writes one more line that takes it back:
the same payment, person and amount, less instead of more. It counts in the year
of the payment it takes back, so a payment that came back counts as nothing in
every year. Nothing can be taken back twice, or without having been paid.

A payment counts on the day of the block it landed in, not on the day we saw
that it was final, because the two can lie in different years. If the time of
the block cannot be read, the payment waits for the next run. A payment that an
administrator decided was made, with no transaction to read, counts on the day
it was signed.

Amounts are in millionths of a dollar, the unit of both stablecoins. A SLOP
payment's line holds what it was worth when its deposits were asked. A burn
writes no line.

```quint
type PayeeLine = { person: int, rail: str, payment: int, amountMicro: int, returned: bool }
pure def lineValid(line: PayeeLine): bool =
  line.person > 0 and line.payment > 0 and line.amountMicro > 0 and Set("base", "robinhood", "stripe").contains(line.rail)
pure def samePayment(line: PayeeLine, other: PayeeLine): bool = line.rail == other.rail and line.payment == other.payment
pure def takesBack(line: PayeeLine, other: PayeeLine): bool =
  samePayment(line, other) and not(other.returned) and line.person == other.person and line.amountMicro == other.amountMicro
pure def mayRecord(lines: List[PayeeLine], line: PayeeLine): bool =
  lineValid(line) and not(lines.some(l => samePayment(l, line) and l.returned == line.returned))
    and (line.returned implies lines.some(l => takesBack(line, l)))
pure def recordLine(lines: List[PayeeLine], line: PayeeLine): List[PayeeLine] = if (mayRecord(lines, line)) lines.append(line) else lines
pure def counted(line: PayeeLine): int = if (line.returned) 0 - line.amountMicro else line.amountMicro
pure def personTotal(lines: List[PayeeLine], person: int): int =
  lines.foldl(0, (sum, l) => if (l.person == person) sum + counted(l) else sum)
pure def lawAPaymentCountsOnce(lines: List[PayeeLine], line: PayeeLine): bool =
  recordLine(recordLine(lines, line), line) == recordLine(lines, line)
pure def lawAWriteAddsOnlyItsAmount(lines: List[PayeeLine], line: PayeeLine): bool =
  personTotal(recordLine(lines, line), line.person) == personTotal(lines, line.person) + (if (mayRecord(lines, line)) counted(line) else 0)
pure def lawAReturnedPaymentCountsNothing(lines: List[PayeeLine], line: PayeeLine): bool =
  (lineValid(line) and not(line.returned) and not(lines.some(l => samePayment(l, line)))) implies
    personTotal(recordLine(recordLine(lines, line), { ...line, returned: true }), line.person) == personTotal(lines, line.person)
pure val lineBase: PayeeLine = { person: 11, rail: "base", payment: 1, amountMicro: 3750000, returned: false }
pure val lineValues = Set(lineBase, { ...lineBase, rail: "stripe" }, { ...lineBase, person: 0 }, { ...lineBase, payment: 2 }, { ...lineBase, amountMicro: 0 },
  { ...lineBase, returned: true }, { ...lineBase, returned: true, amountMicro: 1 })
pure val linesValues = Set(List(), List(lineBase), List({ ...lineBase, rail: "robinhood" }, { ...lineBase, payment: 2 }), List(lineBase, { ...lineBase, returned: true }))
```

### A project sees what it was paid and when, once a payment is paid

The setup page lists a project's paid payments: the amount, its token, the
network, the day it was sent and the transaction. A burn is not a payment to the
project and is not listed. A recorded payment is never
shown, and neither is one that is on its way. Until the first payment to any
project is paid, the page goes on saying that payouts have not started, so
nothing has to be changed there when the switch moves.

```quint
pure def paymentShown(phase: PaymentPhase): bool = phase == Paid
pure def payoutsStarted(phases: List[PaymentPhase]): bool = phases.some(p => paymentShown(p))
pure def lawNothingUnpaidIsShown(phase: PaymentPhase): bool = paymentShown(phase) implies (holdsDeposits(phase) and phase != Recorded and phase != Sent)
pure def lawNothingPaidNothingStarted(phases: List[PaymentPhase]): bool = phases.every(p => p != Paid) implies not(payoutsStarted(phases))
```
