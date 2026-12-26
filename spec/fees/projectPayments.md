# Paying projects their part of kept stablecoin deposits

Operator decision, 26 December 2026. A kept [card gate deposit](./cardDeposits.md)
goes whole to Slop's fee wallet, and Slop then pays the project 75% of it from
its own money, as a fee for the project's review work. This spec is that
payment: USDC on Base and USDG on Robinhood Chain, once a month, to the wallet
the project's admin [set](../slopbot/cardDeposits.md).

The fee wallet is the only signer. A payment is one more kind of send in the
fee wallet's own [journal](./conversion.md): it takes the network's lease, the
next free nonce and gas from the network's daily native budget, so it can never
race the [buyback](./buyback.md), a conversion or a claim. The [signer
boundaries](../settlement/signer.md) name it as an approved exception.

Every doubt waits. A payment that waits stops no other, and nothing here asks a
person to work through a list.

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
every mode.

```quint
import cardDeposits as CD from "./cardDeposits"
import runtime as R from "./runtime"
type PaymentSwitch = PaymentsOff | PaymentsRecord | PaymentsLive
pure def paymentSwitchOf(written: str): PaymentSwitch =
  if (written == "live") PaymentsLive else if (written == "record") PaymentsRecord else PaymentsOff
pure def recordsPayments(paymentSwitch: PaymentSwitch): bool = paymentSwitch != PaymentsOff
pure def paysOn(network: R::Network): bool = network == R::Base or network == R::Robinhood
pure def paymentSigns(runtimeState: R::Runtime, paymentSwitch: PaymentSwitch, network: R::Network): bool =
  paymentSwitch == PaymentsLive and paysOn(network) and runtimeState.converterMode == R::Live
    and runtimeState.environment == R::Production and R::networkSigns(runtimeState, network)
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

A payment belongs to a month and pays the deposits kept before that month began,
in UTC. A deposit that could not be paid in one month, because no wallet was set
or something waited, is in a later one.

```quint
pure def dueIn(cardKept: CD::CardKeptRow, resolvedSecond: int, monthStart: int): int =
  if (resolvedSecond < monthStart) CD::cardProjectDue(cardKept) else 0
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

One record holds one project, network and month. It names its exact deposits and
the part of each, and its amount is their sum. It is written, and committed,
before anything is signed. That record, not the chain, is what stops a second
payment.

A deposit can be in only one payment that is not failed or dropped. The database
holds that rule, so no two runs and no mistake in the code can break it. It also
refuses a part that is not 75% of a kept deposit in the fee wallet, a payment
whose amount is not the sum of its parts, a change to anything but its progress,
and any deletion.

A payment is recorded, then sent, then paid or failed. One that was never signed
can be dropped, which frees its deposits; it is dropped and written again when
the project's wallet changed. One that was signed frees them only once it is
proven to have failed.

Nothing over the day's limit can ever be sent, so one record holds at most 133
deposits (US$498.75). A project with more in a month gets more than one record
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
pure def lawPaidIsFinal(phase: PaymentPhase, nextPhase: PaymentPhase): bool = phase == Paid implies not(mayFollow(phase, nextPhase))
pure def lawAFullRecordFitsADay(deposits: int): bool = (deposits >= 0 and deposits <= depositsPerPayment) implies
  deposits * CD::cardProjectPart(CD::cardDepositMinor, false) <= dayLimitMinor
pure val phaseValues = Set(Recorded, Sent, Paid, Failed, Dropped)
pure val nextPhaseValues = phaseValues
pure val phasesValues = Set(List(), List(Failed), List(Dropped, Failed), List(Recorded), List(Failed, Sent), List(Paid))
pure val depositsValues = Set(0, 1, 132, 133, 134)
```

### A payment is signed only when the wallet, the list, the holds and the day all allow it

Right before a payment is signed the Worker reads everything again. It waits
when no wallet is set, or the wallet was set less than 7 days ago; that gives a
project time to notice a change nobody there made. A wallet that differs from
the recorded one drops the record. It waits when the [sanctions
list](./cardDeposits.md) names the wallet or cannot be read, and when an account
on hold is involved: the wallet, the admin who set it or the admin who turned
the share on. The hold itself is not built yet. Until it is, that check answers
that it could not be read, and an unread hold never pays.

Slop pays at most US$500 a UTC day in all, over both networks, counted from
every payment signed that day. The payment that would pass it ends the day, and
goes first the next. A payment that failed on chain is not signed again for the
same project before a day has passed. Each network has one payment on its way at
a time, and the wallet's finalized and latest balances must both hold the
amount.

```quint
type HoldRead = HoldClear | HoldHeld | HoldUnread
type WalletRead = { present: bool, sameAsRecord: bool, ageSeconds: int }
type PayFacts = { signs: bool, wallet: WalletRead, listing: CD::ListRead, payeeHold: HoldRead, setterHold: HoldRead, sharerHold: HoldRead,
  otherOnItsWay: bool, failedToday: bool, signedToday: int, amount: int, balance: int }
type PayStep = PaySend | PayWait | PayDrop | PayDayDone
pure val dayLimitMinor = 500000000
pure val walletWaitSeconds = 604800
pure val retrySeconds = 86400
pure def holdsClear(payFacts: PayFacts): bool =
  payFacts.payeeHold == HoldClear and payFacts.setterHold == HoldClear and payFacts.sharerHold == HoldClear
pure def payStep(payFacts: PayFacts): PayStep =
  if (payFacts.wallet.present and not(payFacts.wallet.sameAsRecord)) PayDrop
  else if (not(payFacts.signs) or not(payFacts.wallet.present) or payFacts.wallet.ageSeconds < walletWaitSeconds or payFacts.otherOnItsWay
    or payFacts.failedToday or payFacts.amount <= 0 or not(holdsClear(payFacts)) or CD::screened(payFacts.listing) != CD::ScreenPass) PayWait
  else if (payFacts.signedToday + payFacts.amount > dayLimitMinor) PayDayDone
  else if (payFacts.balance < payFacts.amount) PayWait
  else PaySend
pure def lawAnUnreadHoldNeverPays(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies holdsClear(payFacts)
pure def lawOnlyACleanWalletIsPaid(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies
  (payFacts.listing == CD::ListedNo and payFacts.wallet.present and payFacts.wallet.sameAsRecord
    and payFacts.wallet.ageSeconds >= walletWaitSeconds and payFacts.signs)
pure def lawADayNeverPassesItsLimit(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies
  payFacts.signedToday + payFacts.amount <= dayLimitMinor
pure def lawOnePaymentOnItsWay(payFacts: PayFacts): bool = payStep(payFacts) == PaySend implies not(payFacts.otherOnItsWay)
pure val payFactsBase: PayFacts = { signs: true, wallet: { present: true, sameAsRecord: true, ageSeconds: 604800 }, listing: CD::ListedNo,
  payeeHold: HoldClear, setterHold: HoldClear, sharerHold: HoldClear, otherOnItsWay: false, failedToday: false, signedToday: 0,
  amount: 3750000, balance: 3750000 }
pure val payFactsValues = Set(payFactsBase, { ...payFactsBase, signs: false },
  { ...payFactsBase, wallet: { present: false, sameAsRecord: false, ageSeconds: 0 } },
  { ...payFactsBase, wallet: { present: true, sameAsRecord: false, ageSeconds: 604800 } },
  { ...payFactsBase, wallet: { present: true, sameAsRecord: true, ageSeconds: 604799 } },
  { ...payFactsBase, listing: CD::ListedYes }, { ...payFactsBase, listing: CD::ListUnread }, { ...payFactsBase, payeeHold: HoldUnread },
  { ...payFactsBase, setterHold: HoldHeld }, { ...payFactsBase, sharerHold: HoldUnread }, { ...payFactsBase, otherOnItsWay: true },
  { ...payFactsBase, failedToday: true }, { ...payFactsBase, signedToday: 496250000 }, { ...payFactsBase, signedToday: 496250001 },
  { ...payFactsBase, balance: 3749999 }, { ...payFactsBase, amount: 0 })
```

### A payment is paid only when it is final on chain and matches its record

The signed bytes are stored with the record before they are broadcast, and only
those bytes are ever sent again. A payment is paid when its transaction is in a
finalized block, succeeded, and moved exactly the recorded amount of the
recorded token once, from the fee wallet to the recorded wallet. A finalized
revert is a failure.

A transaction that is still waiting, or in a block that is not final yet, decides nothing, so a
reorganisation changes no record. One the network no longer knows is sent again,
unchanged, while its nonce is still open. When its nonce was used by another
transaction, the payment fails only after a whole day of the same answer, because
one node that is behind must not cause a second payment. A finalized transaction
that does not match its record is never called paid or failed: it is logged as an
error and keeps its deposits, and that network pays nobody until a person has
looked, because its token no longer does what this spec assumes.

```quint
type LandingRead = NotSeen | InBlock | LandedExact | LandedOther | Reverted
type SettleFacts = { landing: LandingRead, noncePassed: bool, missingSeconds: int }
type SettleStep = SettlePaid | SettleFailed | SettleAgain | SettleWait | SettleMismatch
pure def settleStep(settleFacts: SettleFacts): SettleStep =
  if (settleFacts.landing == LandedExact) SettlePaid
  else if (settleFacts.landing == Reverted) SettleFailed
  else if (settleFacts.landing == LandedOther) SettleMismatch
  else if (settleFacts.landing == InBlock) SettleWait
  else if (not(settleFacts.noncePassed)) SettleAgain
  else if (settleFacts.missingSeconds >= retrySeconds) SettleFailed
  else SettleWait
pure def lawPaidOnlyWhenFinalAndExact(settleFacts: SettleFacts): bool = settleStep(settleFacts) == SettlePaid iff settleFacts.landing == LandedExact
pure def lawAnOpenNonceNeverFails(settleFacts: SettleFacts): bool =
  (settleStep(settleFacts) == SettleFailed and settleFacts.landing != Reverted) implies
    (settleFacts.landing == NotSeen and settleFacts.noncePassed and settleFacts.missingSeconds >= retrySeconds)
pure val settleFactsValues = tuples(Set(NotSeen, InBlock, LandedExact, LandedOther, Reverted), Set(true, false), Set(0, 86399, 86400))
  .map(((seen, passed, missing)) => { landing: seen, noncePassed: passed, missingSeconds: missing })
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

```quint
type AsideRow = { inWallet: bool, coming: bool, share: CD::CardShare, paid: bool, amount: int }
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

Amounts are in millionths of a dollar, the unit of both stablecoins.

```quint
type PayeeLine = { person: int, rail: str, payment: int, amountMicro: int }
pure def lineValid(line: PayeeLine): bool =
  line.person > 0 and line.payment > 0 and line.amountMicro > 0 and Set("base", "robinhood", "stripe").contains(line.rail)
pure def sameLine(line: PayeeLine, other: PayeeLine): bool = line.rail == other.rail and line.payment == other.payment
pure def recordLine(lines: List[PayeeLine], line: PayeeLine): List[PayeeLine] =
  if (not(lineValid(line)) or lines.some(l => sameLine(l, line))) lines else lines.append(line)
pure def personTotal(lines: List[PayeeLine], person: int): int =
  lines.foldl(0, (sum, l) => if (l.person == person) sum + l.amountMicro else sum)
pure def lawAPaymentCountsOnce(lines: List[PayeeLine], line: PayeeLine): bool =
  recordLine(recordLine(lines, line), line) == recordLine(lines, line)
pure def lawAWriteAddsOnlyItsAmount(lines: List[PayeeLine], line: PayeeLine): bool =
  personTotal(recordLine(lines, line), line.person) <= personTotal(lines, line.person) + (if (line.amountMicro > 0) line.amountMicro else 0)
pure val lineBase: PayeeLine = { person: 11, rail: "base", payment: 1, amountMicro: 3750000 }
pure val lineValues = Set(lineBase, { ...lineBase, rail: "stripe" }, { ...lineBase, person: 0 }, { ...lineBase, payment: 2 }, { ...lineBase, amountMicro: 0 })
pure val linesValues = Set(List(), List(lineBase), List({ ...lineBase, rail: "robinhood" }, { ...lineBase, payment: 2 }))
```

### A project sees what it was paid and when, once a payment is paid

The setup page lists a project's paid stablecoin payments: the amount, the
network, the day it was sent and the transaction. A recorded payment is never
shown, and neither is one that is on its way. Until the first payment to any
project is paid, the page goes on saying that payouts have not started, so
nothing has to be changed there when the switch moves.

```quint
pure def paymentShown(phase: PaymentPhase): bool = phase == Paid
pure def payoutsStarted(phases: List[PaymentPhase]): bool = phases.some(p => paymentShown(p))
pure def lawNothingUnpaidIsShown(phase: PaymentPhase): bool = paymentShown(phase) implies (holdsDeposits(phase) and phase != Recorded and phase != Sent)
pure def lawNothingPaidNothingStarted(phases: List[PaymentPhase]): bool = phases.every(p => p != Paid) implies not(payoutsStarted(phases))
```
