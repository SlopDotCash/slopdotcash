# SLOP purchase pool and contributor share on Robinhood Chain

PRD section 6 BUY-01 through BUY-07 and section 11 govern purchases and
burns. The repository owner's request of 6 December 2026 ends new burns and
keeps the burn share for contributors; PRD section 6 records it (BUY-05 and
"SLOP contributor distribution"). The pinned implementation is
the Robinhood Chain run of `workers/fee-converter/buyback.ts` (`arrivedCredit`
and the buyback leg; its burn leg is history that still replays) and
migration `0121_fee_buyback.sql`. There is one pool for the whole
buyback: every [bridge leg](./buyback.md) delivers into it, and the buyback
share of fees received on Robinhood Chain joins it. Its run cap, rolling
24-hour cap, burn minimum and rounding apply once, across every source.

Values are integer USDG micro-units; SLOP quantities are full-width Amount
limbs. Clock values are UTC epoch milliseconds from the trusted Worker clock,
and only the Worker sends the pool's clock, evidence, decisions and signatures.
Evidence records name their verified source: `ArrivalCredit` is a retained
`OrderArrived` outcome of a bridge leg (a composition obligation binds it to
that leg's `outcomes`), `RobinhoodFee` and `SlopFee` are finalized fee
receipts into the Robinhood Chain fee wallet from the chain observation
adapter, `PurchaseQuote` and `BurnRequest` come from the pinned swap and
token readers after the signed bytes were checked, and `SwapReceipt` and
`SendReceipt` are finalized receipts. As for the bridge legs, every send is
also a row of the Robinhood Chain fee journal in the implementation; binding
it to that [journal](./conversion.md) is a composition obligation that
[the buyback binding](./buybackBinding.md) states.

## Story: Credit each proven arrival and each Robinhood share once

### The pool combines proven arrivals and the Robinhood fee share

A proven arrival of a source network's order credits exactly its take
amount of USDG, once per network and order. Under the owner decision of
5 December 2026, 100% of verified fee income buys SLOP: a fee received on
Robinhood Chain at or after activation counts once, in the asset it arrived
in, and up to all of each asset's income is committed to the pool and
credited to the asset that earned it. The pool therefore keeps one credit
per Robinhood Chain asset: USDG, the reference asset, holds the arrivals
and USDG's own fee income, and every other fee asset holds its own income
in its own base units (`buyback.ts` `buy`: `entitlement(arrivedCredit(token),
feeIncome(token), shareBps, committed(token))` per asset with `shareBps = 10_000`).

A kept USDG submission fee that the [submission deposit
contract](./submissionFeeDeposits.md) sent to the Robinhood Chain fee wallet
is a `RobinhoodFee` of USDG too, read from the submission-fee Worker's
finalized kept rows (`buyback-store.ts` `keptSubmissionFees`). Its receipt
key is its deposit, not the resolving transaction, because one
`resolveMany` transaction settles up to twenty deposits, and its time is
its finalized resolution. Kept SLOP goes to the burn address, never to the
fee wallet, so it never enters `localSlopIncome`; a refund or a reclaim
never counts.

```quint
import money as M from "../settlement/money"
import half as H from "../settlement/half"
import runtime as R from "./runtime"
import buyback as B from "./buyback"
type ArrivalCredit = { network: R::Network, order: int, takeAmount: int, height: int }
type RobinhoodFee = { receipt: int, asset: int, amount: int, chainTime: int }
type AssetCredit = { asset: int, credit: int, income: M::Amount, committed: M::Amount }
type SlopFee = { receipt: int, quantity: M::Amount, chainTime: int }
type PoolState = Quoted | Pending | Skipped | NoRoute
type PoolReason = NoReason | RunCapReached | DayCapReached | NoRouteFound | ExceedsRemaining | UnsafeValue | BelowMinimum
  | BelowGasMultiple | ImpactUnknown | ImpactAbove | SlippageOutside | TokenPaused
type PoolLeg = PurchaseLeg | BurnLeg
type PoolDecision = { leg: PoolLeg, state: PoolState, reason: PoolReason, value: int, live: bool, at: int }
type Pool = { runtime: R::Runtime, clock: int, arrivals: List[ArrivalCredit], rhReceipts: List[int],
  credits: List[AssetCredit], runNumber: int, runSpent: int, purchase: B::Send, purchaseAsset: int, purchaseMinimum: M::Amount,
  purchased: M::Amount, purchaseSpends: List[B::Spend], burnCommitted: M::Amount, burned: M::Amount, burn: B::Send,
  burnQuantity: M::Amount, localSlopIncome: M::Amount, localSlopCommitted: M::Amount, slopReceipts: List[int],
  decisions: List[PoolDecision], txs: List[int], burnsEnded: bool }
pure val initial: Pool = { runtime: R::initial, clock: B::buybackStart, arrivals: List(), rhReceipts: List(),
  credits: List(), runNumber: 0, runSpent: 0, purchase: B::noSend, purchaseAsset: 0, purchaseMinimum: M::zero, purchased: M::zero,
  purchaseSpends: List(), burnCommitted: M::zero, burned: M::zero, burn: B::noSend, burnQuantity: M::zero,
  localSlopIncome: M::zero, localSlopCommitted: M::zero, slopReceipts: List(), decisions: List(), txs: List(), burnsEnded: false }
pure val runCap = 1000000000
pure val dayCap = 5000000000
pure val usdg = 1
pure def noCredit(asset: int): AssetCredit = { asset: asset, credit: 0, income: M::zero, committed: M::zero }
pure def creditOf(p: Pool, asset: int): AssetCredit = p.credits.foldl(noCredit(asset), (found, c) => if (c.asset == asset) c else found)
pure def withCredit(c: AssetCredit, p: Pool): List[AssetCredit] =
  if (p.credits.some(x => x.asset == c.asset)) p.credits.listMap(x => if (x.asset == c.asset) c else x) else p.credits.append(c)
pure def acquired(p: Pool): M::Amount = M::addAmounts(p.purchased, p.localSlopCommitted)
pure def arrivalSeen(p: Pool, arrival: ArrivalCredit): bool = p.arrivals.some(a => a.network == arrival.network and a.order == arrival.order)
pure def canAdvanceClock(p: Pool, now: int, by: R::Sender): bool = by == R::Worker and now > p.clock
pure def advanceClock(p: Pool, now: int, by: R::Sender): Pool = { ...p, clock: now }
pure def canCreditArrival(p: Pool, arrival: ArrivalCredit, by: R::Sender): bool = by == R::Worker and arrival.network != R::Robinhood and arrival.order > 0
  and arrival.takeAmount > 0 and arrival.takeAmount <= 1000000000 and arrival.height > 0 and not(arrivalSeen(p, arrival))
pure def creditArrival(p: Pool, arrival: ArrivalCredit, by: R::Sender): Pool =
  val c = creditOf(p, usdg)
  { ...p, arrivals: p.arrivals.append(arrival), credits: withCredit({ ...c, credit: c.credit + arrival.takeAmount }, p) }
pure def canRecordRobinhoodFee(p: Pool, robinhoodFee: RobinhoodFee, by: R::Sender): bool = by == R::Worker and robinhoodFee.receipt > 0 and robinhoodFee.asset > 0
  and not(p.rhReceipts.includes(robinhoodFee.receipt)) and robinhoodFee.amount > 0
  and robinhoodFee.chainTime >= B::buybackStart and robinhoodFee.chainTime <= p.clock
pure def recordRobinhoodFee(p: Pool, robinhoodFee: RobinhoodFee, by: R::Sender): Pool =
  val c = creditOf(p, robinhoodFee.asset)
  { ...p, credits: withCredit({ ...c, income: M::addAmounts(c.income, M::smallAmount(robinhoodFee.amount)) }, p),
    rhReceipts: p.rhReceipts.append(robinhoodFee.receipt) }
pure def canReserveLocalShare(p: Pool, asset: int, amount: int, by: R::Sender): bool = by == R::Worker and asset > 0 and amount > 0
  and M::compareAmounts(M::addAmounts(creditOf(p, asset).committed, M::smallAmount(amount)), creditOf(p, asset).income) <= 0
pure def reserveLocalShare(p: Pool, asset: int, amount: int, by: R::Sender): Pool =
  val c = creditOf(p, asset)
  { ...p, credits: withCredit({ ...c, committed: M::addAmounts(c.committed, M::smallAmount(amount)), credit: c.credit + amount }, p) }
pure def arrivedCredit(p: Pool): int = p.arrivals.foldl(0, (t, a) => t + a.takeAmount)
pure def alwaysArrivalsOnce(p: Pool): bool = p.arrivals.every(a => a.network != R::Robinhood and a.takeAmount > 0
  and p.arrivals.every(o => (o.network == a.network and o.order == a.order) implies o == a))
pure def alwaysLocalShareBounded(p: Pool): bool = p.credits.every(c => c.asset > 0 and M::validAmount(c.income) and M::validAmount(c.committed)
  and M::compareAmounts(c.committed, c.income) <= 0 and p.credits.select(x => x.asset == c.asset).length() == 1)
pure def sometimesCombinedPool(p: Pool): bool = p.arrivals.length() > 0 and p.credits.some(c => M::positiveAmount(c.committed))
  and creditOf(p, usdg).credit > 0
pure def sometimesOtherAssetShare(p: Pool): bool = p.credits.some(c => c.asset != usdg and c.credit > 0)
```

### The Worker configuration is a published component

```quint
pure def canPublishWorker(p: Pool, config: R::WorkerConfig, by: R::Sender): bool = R::canPublish(p.runtime, config, by)
pure def publishWorker(p: Pool, config: R::WorkerConfig, by: R::Sender): Pool = { ...p, runtime: R::publish(p.runtime, config, by) }
pure def canSetReleaseVariable(p: Pool, variable: bool, by: R::Sender): bool = R::canSetReleaseVariable(p.runtime, variable, by)
pure def setReleaseVariable(p: Pool, variable: bool, by: R::Sender): Pool = { ...p, runtime: R::setReleaseVariable(p.runtime, variable, by) }
pure def canVerifyReadiness(p: Pool, by: R::Sender): bool = R::canVerifyReadiness(p.runtime, R::Robinhood, by)
pure def verifyReadiness(p: Pool, by: R::Sender): Pool = { ...p, runtime: R::verifyReadiness(p.runtime, R::Robinhood, by) }
pure def signs(p: Pool): bool = R::buybackSigns(p.runtime, R::Robinhood)
pure def alwaysRuntimeSound(p: Pool): bool = R::alwaysPublishedPassedPreflight(p.runtime) and R::alwaysUnpublishedInert(p.runtime)
  and R::alwaysBuybackNeedsLiveConverter(p.runtime) and R::alwaysStagingBuybackOff(p.runtime)
```

## Story: Buy SLOP only within one set of caps and only from receipts

### Each purchase evaluation records why it waits, in the pinned order

A Robinhood Chain run starts with an empty run total and evaluates each
asset with a credit in turn, under the one run cap and rolling cap. Its
purchase evaluation of one asset checks, in order: run cap or rolling daily cap reached (skipped);
a remaining value cap below 22.5 USDG (pending); a USDG input below 22.5 USDG
(pending); for an input other than USDG, a valuation that is unavailable
(no route), then an input valued below 22.5 USDG (pending); no SLOP route; a quote above the remaining cap or beyond safe
integer accounting (skipped); below ten times the gas cost (pending, waits
in the pool); unknown price impact or impact above 3% (skipped); a minimum
output outside 1% slippage (skipped); a dry run with acceptable terms is
recorded as quoted and signs nothing. A live purchase is never signed
while the SLOP token is paused; that wait adds no decision record. A repeated decision with the same
leg, state, reason, value and mode adds no record.

`amountIn` is the input in the asset's own base units, at most that
asset's credit and its balance; `spent` is its stablecoin value: for USDG
the input itself, the lesser of the credit and the finalized balance, cut
to the remaining cap only while some cap is left (`purchaseInput`), so a
reached cap is recorded with the whole held amount; for another asset the
lesser of its credit and balance, valued by a quote into USDG,
taken before any SLOP route is requested, so a small fee is never routed
for its many base units. `ValueUnavailable` is a valuation that failed: no
SLOP route is requested. A requote while fitting the input inside the caps
is valued again and waits as pending below 22.5 USDG. Nothing below the
minimum requests a route; reconciliation of sends, arrivals and owed burns
never waits on it.

```quint
type RouteResult = RouteFound | NoRouteResult | ValueUnavailable
type PurchaseQuote = { route: RouteResult, tx: int, asset: int, amountIn: int, spent: int, minimum: M::Amount, gasValue: int,
  slippageBps: int, impactBps: int, receiver: str, tokenPaused: bool, balance: int }
pure val maximumSafeValue = 9007199254740991
pure val minimumPurchase = 22500000
pure def remaining(p: Pool): int =
  val runLeft = runCap - p.runSpent
  val dayLeft = dayCap - B::spentInWindow(p.purchaseSpends, p.clock)
  if (runLeft < dayLeft) runLeft else dayLeft
pure def purchaseInput(p: Pool, asset: int, balance: int): int =
  val credit = creditOf(p, asset).credit
  val held = if (credit < balance) credit else balance
  val left = remaining(p)
  if (held <= 0) 0 else if (asset == usdg and left > 0 and held > left) left else held
pure def quoteShaped(p: Pool, quote: PurchaseQuote): bool = quote.asset > 0 and quote.amountIn > 0
  and quote.amountIn <= creditOf(p, quote.asset).credit and quote.spent >= 0 and (quote.asset == usdg implies quote.spent == quote.amountIn)
pure def sometimesPurchaseWaitsBeforeRoute(p: Pool): bool =
  p.decisions.some(d => d.leg == PurchaseLeg and d.state == Pending and d.reason == BelowMinimum)
pure def purchaseDecision(p: Pool, quote: PurchaseQuote): PoolDecision =
  val base = { leg: PurchaseLeg, state: Skipped, reason: NoReason, value: quote.spent, live: p.runtime.buybackMode == R::Live, at: p.clock }
  if (remaining(p) <= 0) { ...base, reason: if (runCap - p.runSpent <= 0) RunCapReached else DayCapReached }
  else if (remaining(p) < minimumPurchase) { ...base, state: Pending, reason: BelowMinimum }
  else if (quote.asset == usdg and quote.spent < minimumPurchase) { ...base, state: Pending, reason: BelowMinimum }
  else if (quote.route == ValueUnavailable) { ...base, state: NoRoute, reason: NoRouteFound }
  else if (quote.spent < minimumPurchase) { ...base, state: Pending, reason: BelowMinimum }
  else if (quote.route == NoRouteResult) { ...base, state: NoRoute, reason: NoRouteFound }
  else if (quote.spent > remaining(p)) { ...base, reason: ExceedsRemaining }
  else if (quote.spent > maximumSafeValue) { ...base, reason: UnsafeValue }
  else if (quote.spent < quote.gasValue * 10) { ...base, state: Pending, reason: BelowGasMultiple }
  else if (quote.impactBps < 0) { ...base, reason: ImpactUnknown }
  else if (quote.impactBps > 300) { ...base, reason: ImpactAbove }
  else if (quote.slippageBps < 0 or quote.slippageBps > 100) { ...base, reason: SlippageOutside }
  else { ...base, state: Quoted }
pure def lastDecision(p: Pool, leg: PoolLeg): PoolDecision =
  p.decisions.foldl({ leg: leg, state: Quoted, reason: NoReason, value: -1, live: false, at: 0 }, (found, d) => if (d.leg == leg) d else found)
pure def note(d: PoolDecision, p: Pool): Pool =
  val previous = lastDecision(p, d.leg)
  if (previous.state == d.state and previous.reason == d.reason and previous.value == d.value and previous.live == d.live) p
  else { ...p, decisions: p.decisions.append(d) }
pure def canBeginRun(p: Pool, by: R::Sender): bool = by == R::Worker and R::runs(p.runtime) and p.runtime.buybackMode != R::Off
pure def beginRun(p: Pool, by: R::Sender): Pool = { ...p, runNumber: p.runNumber + 1, runSpent: 0 }
pure def canDecidePurchase(p: Pool, quote: PurchaseQuote, by: R::Sender): bool =
  by == R::Worker and p.runNumber > 0 and p.runtime.buybackMode != R::Off and not(B::openSend(p.purchase)) and quoteShaped(p, quote)
    and quote.gasValue >= 0 and withinUsdgBalance(quote) and (purchaseDecision(p, quote).state != Quoted or p.runtime.buybackMode == R::DryRun)
pure def decidePurchase(p: Pool, quote: PurchaseQuote, by: R::Sender): Pool = note(purchaseDecision(p, quote), p)
pure def canPurchase(p: Pool, quote: PurchaseQuote, by: R::Sender): bool =
  by == R::Worker and signs(p) and p.runNumber > 0 and not(B::openSend(p.purchase)) and purchaseDecision(p, quote).state == Quoted
    and quote.tx > 0 and not(p.txs.includes(quote.tx)) and quoteShaped(p, quote)
    and M::validAmount(quote.minimum) and M::positiveAmount(quote.minimum)
    and quote.receiver == "fees" and not(quote.tokenPaused) and withinUsdgBalance(quote)
pure def purchase(p: Pool, quote: PurchaseQuote, by: R::Sender): Pool =
  val c = creditOf(p, quote.asset)
  { ...p, credits: withCredit({ ...c, credit: c.credit - quote.amountIn }, p), runSpent: p.runSpent + quote.spent,
    purchase: { tx: quote.tx, phase: B::Submitted, amount: quote.amountIn }, purchaseAsset: quote.asset,
    purchaseMinimum: quote.minimum, txs: p.txs.append(quote.tx),
    purchaseSpends: p.purchaseSpends.append({ id: quote.tx, at: p.clock, amount: quote.spent, released: false }) }
pure def sometimesPurchasePending(p: Pool): bool = p.decisions.some(d => d.leg == PurchaseLeg and d.state == Pending)
pure def sometimesPurchaseDryQuoted(p: Pool): bool = p.decisions.some(d => d.leg == PurchaseLeg and d.state == Quoted)
pure def sometimesPurchaseCapSkipped(p: Pool): bool = p.decisions.some(d => d.leg == PurchaseLeg and d.state == Skipped)
pure def sometimesOtherAssetPurchased(p: Pool): bool = B::openSend(p.purchase) and p.purchaseAsset != usdg
```

### An order at the bridge minimum clears the purchase minimum after the largest allowed bridge cost

The bridge model admits an order only at or above the bridge minimum of
25 USDC and with a take amount no more than 10% below its amount, and it
retains an arrival only for exactly that take amount
([bridge](./buyback.md), "An EVM order first approves exactly its amount to
the pinned bridge" and "An unfilled order stays in transit until fulfillment
or refund is proven"). Every arrival from such an order is therefore at
least 22.5 USDG, and the purchase minimum is no more than that, so one order
at the bridge minimum can be bought on its own instead of waiting for later
arrivals. The route review of 17 November 2026 quoted a 25 USDC order
arriving as 24.276237 USDG, below a 25 USDG purchase minimum.

```quint
pure def lawMinimumBridgeOrderClearsPurchaseMinimum(amount: int, takeAmount: int): bool =
  (amount >= B::minimumBridge and B::withinBridgeCost(amount, takeAmount)) implies takeAmount >= minimumPurchase
pure val takeAmountValues = Set(22499999, 22500000, 24276237, 25000000)
```

### A purchase never spends more than the Robinhood fee wallet's finalized USDG balance

Each Robinhood Chain run reads the fee wallet's USDG balance at a finalized
block and quotes at most the least of the pool credit, that balance and the
remaining value cap, before the cap fitting that may scale the input down
further. Another asset's input is likewise at most that asset's credit and
the wallet's balance of it. Neither an evaluation nor a purchase ever
spends more than that balance, so an owner sweep of the wallet outside the
Worker only lowers the next purchase and leaves the credit for later runs.

```quint
pure def withinUsdgBalance(quote: PurchaseQuote): bool = quote.balance >= 0 and quote.amountIn <= quote.balance
pure def sometimesPurchaseBelowCredit(p: Pool): bool = B::openSend(p.purchase) and creditOf(p, p.purchaseAsset).credit > 0
```

### Acquired SLOP is credited only from the finalized swap receipt

A lost response leaves the purchase unknown and its input spent. A finalized
success credits the exact SLOP output to the fee wallet. A finalized failure
returns its input to the credit of the asset it spent and releases its
rolling exposure; the run total is not returned.

```quint
type SwapReceipt = { tx: int, succeeded: bool, finalized: bool, output: M::Amount, toFeeWallet: bool, slopToken: bool }
type SendReceipt = { tx: int, succeeded: bool, finalized: bool }
pure def canLoseSend(p: Pool, tx: int, by: R::Sender): bool =
  by == R::Worker and ((p.purchase.tx == tx and p.purchase.phase == B::Submitted) or (p.burn.tx == tx and p.burn.phase == B::Submitted))
pure def loseSend(p: Pool, tx: int, by: R::Sender): Pool = { ...p, purchase: B::loseResponse(p.purchase, tx), burn: B::loseResponse(p.burn, tx) }
pure def canSettlePurchase(p: Pool, swap: SwapReceipt, by: R::Sender): bool =
  by == R::Worker and B::openSend(p.purchase) and swap.tx == p.purchase.tx and swap.finalized
    and (swap.succeeded implies M::validAmount(swap.output) and M::positiveAmount(swap.output) and swap.toFeeWallet and swap.slopToken)
pure def settlePurchase(p: Pool, swap: SwapReceipt, by: R::Sender): Pool =
  if (swap.succeeded) { ...p, purchase: { ...p.purchase, phase: B::Finalized }, purchased: M::addAmounts(p.purchased, swap.output) }
  else { ...p, purchase: { ...p.purchase, phase: B::Failed },
    credits: withCredit({ ...creditOf(p, p.purchaseAsset), credit: creditOf(p, p.purchaseAsset).credit + p.purchase.amount }, p),
    purchaseSpends: B::release(p.purchaseSpends, p.purchase.tx) }
pure def sometimesPurchased(p: Pool): bool = M::positiveAmount(p.purchased)
pure def sometimesPurchaseFailed(p: Pool): bool = p.purchase.phase == B::Failed
```

## Story: Keep a quarter of everything acquired for contributors

### A quarter of all acquired SLOP is the contributor share, the treasury holds the rest, and no burn is decided or signed after the release that ends burns

Under the owner decision of 5 December 2026, 100% of verified fee income buys
SLOP, and the treasury holds 75% of all acquired SLOP. A fee received in SLOP
on Robinhood Chain needs no purchase: all of it counts as acquired. The other
25% (a quarter, rounded down by two exact halvings) was the burn share until
the repository owner's request of 6 December 2026 replaced burning with
distribution. The reviewed release that carries this request ends burns: the
released pool starts with burns ended, and `endBurns` models that release
boundary; no workflow step sends it. From that release the pool decides no
burn and the fee wallet signs none, whatever the clock says. The quarter
stays in the fee wallet as the contributor share that [monthly distribution
filings](./buybackDistribution.md) draw on. `contributorShare` is the quarter
less every burn committed, and never less than zero; what is still to be
distributed is that share less what earlier filings placed. Under the
owner decision of 11 December 2026 the share leaves the fee wallet only
through [distributor funding](./distributionFunding.md): a just-in-time
transfer to the pinned contributor distributor of exactly what the next
filed root needs, in dry run until the owner's activation change. Ending
burns removes a signing action; that funding is the one signing action the
owner added, and this pool signs it nowhere.

Before that release, a burn sent exactly the quarter less every burn already
committed to the canonical dead address. A paused token, a value below 5
USDG or below ten times the gas cost waited as pending; a value beyond safe
integer accounting was skipped; a dry run recorded the burn as quoted. One
burn was open at a time. A burn journaled before the release still replays as
a burn to the dead address, and one still open settles from its finalized
receipt: a finalized burn adds its exact quantity to the burned total, which
never decreases, and a failed burn releases its commitment, which then stays
in the contributor share and is never burned again. A burn signed before the
release may still land after it, so the burned total can still grow from
such a burn. The fee-wallet signer refuses a new burn intent; a recorded burn
keeps only its same-nonce fee replacement, with unchanged content, so that it
lands or fails. The remaining three quarters (`treasuryHeld`) is never burned
or distributed. Total supply is not modeled as decreasing.

```quint
type BurnRequest = { tx: int, quantity: M::Amount, value: int, gasValue: int, destination: str, tokenPaused: bool }
pure def canReceiveSlopFee(p: Pool, fee: SlopFee, by: R::Sender): bool = by == R::Worker and fee.receipt > 0 and not(p.slopReceipts.includes(fee.receipt))
  and M::validAmount(fee.quantity) and M::positiveAmount(fee.quantity) and fee.chainTime >= B::buybackStart and fee.chainTime <= p.clock
pure def receiveSlopFee(p: Pool, fee: SlopFee, by: R::Sender): Pool =
  val total = M::addAmounts(p.localSlopIncome, fee.quantity)
  { ...p, localSlopIncome: total, localSlopCommitted: total, slopReceipts: p.slopReceipts.append(fee.receipt) }
pure def quarter(total: M::Amount): M::Amount = H::half(H::half(total).quotient).quotient
pure def treasuryHeld(p: Pool): M::Amount = M::subtractAmounts(acquired(p), quarter(acquired(p)))
pure def burnDue(p: Pool): M::Amount = M::subtractAmounts(quarter(acquired(p)), p.burnCommitted)
pure def unburnedQuarter(total: M::Amount, committed: M::Amount): M::Amount =
  if (M::compareAmounts(committed, quarter(total)) >= 0) M::zero else M::subtractAmounts(quarter(total), committed)
pure def contributorShare(p: Pool): M::Amount = unburnedQuarter(acquired(p), p.burnCommitted)
pure def burnDecision(p: Pool, request: BurnRequest): PoolDecision =
  val base = { leg: BurnLeg, state: Pending, reason: NoReason, value: request.value, live: p.runtime.buybackMode == R::Live, at: p.clock }
  if (request.tokenPaused) { ...base, reason: TokenPaused }
  else if (request.value < 5000000) { ...base, reason: BelowMinimum }
  else if (request.value < request.gasValue * 10) { ...base, reason: BelowGasMultiple }
  else if (request.value > maximumSafeValue) { ...base, state: Skipped, reason: UnsafeValue }
  else { ...base, state: Quoted }
pure def canDecideBurn(p: Pool, burnRequest: BurnRequest, by: R::Sender): bool =
  by == R::Worker and not(p.burnsEnded) and p.runNumber > 0 and p.runtime.buybackMode != R::Off and not(B::openSend(p.burn))
    and burnRequest.value >= 0 and burnRequest.gasValue >= 0
    and M::validAmount(burnRequest.quantity) and M::positiveAmount(burnRequest.quantity)
    and M::compareAmounts(p.burnCommitted, quarter(acquired(p))) <= 0 and M::equalAmounts(burnRequest.quantity, burnDue(p))
    and (burnDecision(p, burnRequest).state != Quoted or p.runtime.buybackMode == R::DryRun)
pure def decideBurn(p: Pool, burnRequest: BurnRequest, by: R::Sender): Pool = note(burnDecision(p, burnRequest), p)
pure def canBurn(p: Pool, burnRequest: BurnRequest, by: R::Sender): bool =
  by == R::Worker and not(p.burnsEnded) and signs(p) and p.runNumber > 0 and not(B::openSend(p.burn)) and burnRequest.tx > 0
    and not(p.txs.includes(burnRequest.tx))
    and M::validAmount(burnRequest.quantity) and M::positiveAmount(burnRequest.quantity)
    and M::compareAmounts(p.burnCommitted, quarter(acquired(p))) <= 0
    and M::equalAmounts(burnRequest.quantity, burnDue(p)) and burnDecision(p, burnRequest).state == Quoted
    and burnRequest.destination == B::deadAddress
pure def burn(p: Pool, burnRequest: BurnRequest, by: R::Sender): Pool =
  { ...p, burnCommitted: M::addAmounts(p.burnCommitted, burnRequest.quantity), burnQuantity: burnRequest.quantity,
    burn: { tx: burnRequest.tx, phase: B::Submitted, amount: 0 }, txs: p.txs.append(burnRequest.tx) }
pure def canSettleBurn(p: Pool, receipt: SendReceipt, by: R::Sender): bool =
  by == R::Worker and B::openSend(p.burn) and receipt.tx == p.burn.tx and receipt.finalized
pure def settleBurn(p: Pool, receipt: SendReceipt, by: R::Sender): Pool =
  val burnedTotal = M::addAmounts(p.burned, p.burnQuantity)
  if (receipt.succeeded) { ...p, burn: { ...p.burn, phase: B::Finalized }, burned: burnedTotal, burnCommitted: burnedTotal, burnQuantity: M::zero }
  else { ...p, burn: { ...p.burn, phase: B::Failed }, burnCommitted: p.burned, burnQuantity: M::zero }
pure def sometimesBurned(p: Pool): bool = p.burn.phase == B::Finalized and M::positiveAmount(p.burned)
pure def sometimesBurnRetried(p: Pool): bool = p.burn.phase == B::Failed and M::positiveAmount(acquired(p))
pure def sometimesBurnPending(p: Pool): bool = p.decisions.some(d => d.leg == BurnLeg and d.state == Pending)
pure def canEndBurns(p: Pool, by: R::Sender): bool = by == R::ReleaseWorkflow and not(p.burnsEnded)
pure def endBurns(p: Pool, by: R::Sender): Pool = { ...p, burnsEnded: true }
pure def stepBurnsStayEnded(before: Pool, via: str, after: Pool): bool =
  before.burnsEnded implies (after.burnsEnded and via != "decideBurn" and via != "burn")
pure def sometimesContributorShareKept(p: Pool): bool = p.burnsEnded and M::positiveAmount(contributorShare(p))
  and not(B::openSend(p.burn))
pure def sometimesBurnSettledAfterEnd(p: Pool): bool = p.burnsEnded and p.burn.phase == B::Finalized and M::positiveAmount(p.burned)
```

### Burns committed beyond the quarter reduce the contributor share to zero

Production still runs the 10 November 2026 rule until this change is
promoted, and that rule burns half of acquired SLOP. Its burns are rows of
the Robinhood Chain fee journal, and the pool replays every journaled burn
with its exact quantity, so a replayed pool can hold committed burns beyond
the quarter. Burns committed beyond the quarter reduce the contributor share
to zero: it saturates at zero and is never negative, and it is never more
than the quarter. The excess (`excessBurned`) is the burns committed less the
quarter of acquired SLOP when that difference is positive, and zero
otherwise; while it is above zero the contributor share is zero, and the
contributor share plus the burns committed always equals the quarter plus
the excess.

How such excess burns are finally attributed (against the treasury-held
three quarters, or against later contributor shares) is an open owner
decision (PRD section 9). Until the owner decides, the pool provisionally
charges them against later contributor shares and leaves `treasuryHeld`
unchanged: a later acquisition raises the contributor share only by the
part of its quarter that the excess has not already taken. For example, 100
SLOP acquired and 50 burned under the half rule leave a contributor share of
0, an excess of 25 and a treasury share of 75; acquiring 200 more raises the
contributor share to 25, not 75. `treasuryHeld` and `contributorShare` are
shares of acquired SLOP, not fee-wallet balances: after excess burns, their
sum with the burned SLOP can exceed the SLOP acquired, and the fee wallet
can hold less than the treasury share alone (50 SLOP against a treasury
share of 75 in the example).

The pool itself never commits a burn beyond the quarter: a burn it commits
brings its committed burns at most to the quarter of what it has acquired,
and while burns have not ended its committed burns stay at most that
quarter. An excess therefore exists only in a journal replayed into the
released pool, which starts with burns ended; the model's own transitions
never reach it.

```quint
pure def lawContributorShareSaturates(total: M::Amount, committed: M::Amount): bool =
  (M::validAmount(total) and M::validAmount(committed)) implies
    (M::validAmount(unburnedQuarter(total, committed)) and M::compareAmounts(unburnedQuarter(total, committed), quarter(total)) <= 0
      and (if (M::compareAmounts(committed, quarter(total)) >= 0) unburnedQuarter(total, committed) == M::zero
        else M::equalAmounts(M::addAmounts(unburnedQuarter(total, committed), committed), quarter(total))))
pure def excessOver(total: M::Amount, committed: M::Amount): M::Amount =
  if (M::compareAmounts(committed, quarter(total)) > 0) M::subtractAmounts(committed, quarter(total)) else M::zero
pure def excessBurned(p: Pool): M::Amount = excessOver(acquired(p), p.burnCommitted)
pure def lawExcessBurnedChargesShare(total: M::Amount, committed: M::Amount): bool =
  (M::validAmount(total) and M::validAmount(committed)) implies
    (M::validAmount(excessOver(total, committed))
      and (M::positiveAmount(excessOver(total, committed)) implies unburnedQuarter(total, committed) == M::zero)
      and M::equalAmounts(M::addAmounts(unburnedQuarter(total, committed), committed),
        M::addAmounts(quarter(total), excessOver(total, committed))))
pure val totalValues = Set(List(8), List(0, 4), List(999, 999))
pure val committedValues = Set(List(0), List(1), List(2), List(4), List(0, 2), List(0, 1))
pure def stepBurnsWithinQuarter(before: Pool, via: str, after: Pool): bool =
  via == "burn" implies M::compareAmounts(after.burnCommitted, quarter(acquired(before))) <= 0
```

## Story: Keep the pool's totals within their shares

### One run cap, one rolling cap and one contributor share bound the whole pool

The value caps count the USDG value of every purchase, whatever asset it
spends, so all assets share them. The pool never commits a burn beyond a
quarter (25%) of all acquired SLOP, and the contributor share (the quarter
less every burn committed) is never negative and never more than the
quarter, even when a replayed journal holds burns beyond the quarter. While
burns have not ended, the burns committed never exceed the quarter of all
acquired SLOP, so an excess appears only after the release that ends burns.
The quarter plus the 75% treasury-held SLOP remainder (`treasuryHeld`) always
reconstruct total acquired SLOP; both are shares of acquired SLOP, not
balances.

```quint
pure def alwaysPoolBounded(p: Pool): bool = p.credits.every(c => c.credit >= 0) and p.runSpent >= 0 and p.runSpent <= runCap
  and B::spentInWindow(p.purchaseSpends, p.clock) <= dayCap
  and p.purchaseSpends.every(s => s.at >= B::buybackStart and s.at <= p.clock and s.amount > 0)
  and (B::openSend(p.purchase) implies p.purchase.amount > 0 and p.purchaseAsset > 0
    and p.purchaseSpends.some(s => s.id == p.purchase.tx and s.amount >= minimumPurchase)) and p.clock >= B::buybackStart
pure def alwaysBurnBounded(p: Pool): bool = M::validAmount(p.burned) and M::validAmount(p.burnCommitted)
  and M::validAmount(p.purchased) and M::validAmount(p.burnQuantity)
  and M::validAmount(p.localSlopIncome) and M::validAmount(p.localSlopCommitted)
  and M::compareAmounts(p.localSlopCommitted, p.localSlopIncome) <= 0
  and M::validAmount(contributorShare(p)) and M::compareAmounts(contributorShare(p), quarter(acquired(p))) <= 0
  and M::validAmount(treasuryHeld(p))
  and M::equalAmounts(M::addAmounts(quarter(acquired(p)), treasuryHeld(p)), acquired(p))
  and (not(p.burnsEnded) implies M::compareAmounts(p.burnCommitted, quarter(acquired(p))) <= 0)
  and (if (B::openSend(p.burn)) M::equalAmounts(p.burnCommitted, M::addAmounts(p.burned, p.burnQuantity))
    else p.burnCommitted == p.burned and p.burnQuantity == M::zero)
pure def alwaysDecisionsSignNothing(p: Pool): bool = p.decisions.every(d => d.at <= p.clock and (d.state == Quoted implies not(d.live)))
pure def stepTotalsMonotonic(before: Pool, after: Pool): bool = M::compareAmounts(after.purchased, before.purchased) >= 0
  and M::compareAmounts(after.burned, before.burned) >= 0
  and before.credits.every(c => M::compareAmounts(creditOf(after, c.asset).income, c.income) >= 0)
  and M::compareAmounts(after.localSlopIncome, before.localSlopIncome) >= 0
pure def stepSignaturesNeedLiveBuyback(before: Pool, via: str, after: Pool): bool =
  (via == "purchase" or via == "burn") implies signs(before)
pure def stepRetained(before: Pool, after: Pool): bool = before.arrivals.every(a => after.arrivals.includes(a))
  and before.txs.every(t => after.txs.includes(t)) and before.decisions.every(d => after.decisions.includes(d))
  and before.rhReceipts.every(r => after.rhReceipts.includes(r)) and before.slopReceipts.every(r => after.slopReceipts.includes(r))
```

### Simulation samples exercise matching, refused and failed evidence

These sets bound simulation only.

```quint
pure val nowValues = Set(B::buybackStart + 1, B::buybackStart + 3600001, B::buybackStart + 86400001)
pure val arrivalValues = Set({ network: R::Base, order: 1, takeAmount: 495000000, height: 2 },
  { network: R::Solana, order: 1, takeAmount: 495000000, height: 2 }, { network: R::Robinhood, order: 2, takeAmount: 495000000, height: 2 })
pure val robinhoodFeeValues = Set({ receipt: 1, asset: 1, amount: 100000000, chainTime: B::buybackStart },
  { receipt: 2, asset: 1, amount: 100000000, chainTime: B::buybackStart - 1 }, { receipt: 3, asset: 2, amount: 100000000, chainTime: B::buybackStart })
pure val assetValues = Set(1, 2)
pure val amountValues = Set(25000000, 50000000, 100000000)
pure val feeValues = Set({ receipt: 5, quantity: List(4), chainTime: B::buybackStart }, { receipt: 6, quantity: List(2), chainTime: B::buybackStart })
pure val variableValues = Set(true)
pure val byValues = Set(R::Worker, R::ReleaseWorkflow, R::Owner)
pure val configValues = Set(R::liveAll, { ...R::liveAll, source: 2, converterMode: R::DryRun, buybackMode: R::DryRun })
pure val quoteValues = Set(
  { route: RouteFound, tx: 24, asset: 1, amountIn: 25000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 1, amountIn: 495000000, spent: 495000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 1, amountIn: 25000000, spent: 25000000, minimum: List(5), gasValue: 5000000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 1, amountIn: 25000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 101, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: NoRouteResult, tx: 24, asset: 1, amountIn: 25000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 0, impactBps: 0, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 1, amountIn: 25000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 24999999 },
  { route: NoRouteResult, tx: 24, asset: 1, amountIn: 20000000, spent: 20000000, minimum: List(5), gasValue: 1000, slippageBps: 0, impactBps: 0, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: ValueUnavailable, tx: 24, asset: 2, amountIn: 50000000, spent: 0, minimum: List(5), gasValue: 1000, slippageBps: 0, impactBps: 0, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 2, amountIn: 50000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 },
  { route: RouteFound, tx: 24, asset: 2, amountIn: 50000000, spent: 20000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 })
pure val swapValues = Set({ tx: 24, succeeded: true, finalized: true, output: List(6), toFeeWallet: true, slopToken: true },
  { tx: 24, succeeded: false, finalized: true, output: List(0), toFeeWallet: true, slopToken: true },
  { tx: 24, succeeded: true, finalized: true, output: List(6), toFeeWallet: false, slopToken: true })
pure val receiptValues = Set({ tx: 25, succeeded: true, finalized: true }, { tx: 25, succeeded: false, finalized: true })
pure val txValues = Set(24, 25)
pure val burnRequestValues = Set({ tx: 25, quantity: List(1), value: 5000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false },
  { tx: 25, quantity: List(2), value: 5000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false },
  { tx: 25, quantity: List(1), value: 5000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: true },
  { tx: 25, quantity: List(1), value: 4000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false })
pure val weight_publishWorker = 2
pure val weight_verifyReadiness = 2
pure val weight_creditArrival = 2
pure val weight_beginRun = 2
pure val weight_purchase = 2
pure val weight_settlePurchase = 2
pure val weight_burn = 2
pure val weight_settleBurn = 2
pure val eval_witness_sometimesOtherAssetPurchased = (
  ("setReleaseVariable", true, R::Owner),
  ("publishWorker", R::liveAll, R::ReleaseWorkflow),
  ("verifyReadiness", R::Owner),
  ("recordRobinhoodFee", { receipt: 3, asset: 2, amount: 100000000, chainTime: B::buybackStart }, R::Worker),
  ("reserveLocalShare", 2, 50000000, R::Worker),
  ("beginRun", R::Worker),
  ("purchase", { route: RouteFound, tx: 24, asset: 2, amountIn: 50000000, spent: 25000000, minimum: List(5), gasValue: 1000, slippageBps: 100, impactBps: 300, receiver: "fees", tokenPaused: false, balance: 600000000 }, R::Worker)
)
pure val eval_witness_sometimesBurnPending = (
  ("setReleaseVariable", true, R::Owner),
  ("publishWorker", R::liveAll, R::ReleaseWorkflow),
  ("beginRun", R::Worker),
  ("receiveSlopFee", { receipt: 5, quantity: List(4), chainTime: B::buybackStart }, R::Worker),
  ("decideBurn", { tx: 25, quantity: List(1), value: 4000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false }, R::Worker)
)
pure val eval_witness_sometimesContributorShareKept = (
  ("endBurns", R::ReleaseWorkflow),
  ("receiveSlopFee", { receipt: 5, quantity: List(4), chainTime: B::buybackStart }, R::Worker)
)
pure val eval_witness_sometimesBurnSettledAfterEnd = (
  ("setReleaseVariable", true, R::Owner),
  ("publishWorker", R::liveAll, R::ReleaseWorkflow),
  ("verifyReadiness", R::Owner),
  ("beginRun", R::Worker),
  ("receiveSlopFee", { receipt: 5, quantity: List(4), chainTime: B::buybackStart }, R::Worker),
  ("burn", { tx: 25, quantity: List(1), value: 5000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false }, R::Worker),
  ("endBurns", R::ReleaseWorkflow),
  ("settleBurn", { tx: 25, succeeded: true, finalized: true }, R::Worker)
)
pure val eval_witness_sometimesBurnRetried = (
  ("setReleaseVariable", true, R::Owner),
  ("publishWorker", R::liveAll, R::ReleaseWorkflow),
  ("verifyReadiness", R::Owner),
  ("beginRun", R::Worker),
  ("receiveSlopFee", { receipt: 5, quantity: List(4), chainTime: B::buybackStart }, R::Worker),
  ("burn", { tx: 25, quantity: List(1), value: 5000000, gasValue: 1000, destination: B::deadAddress, tokenPaused: false }, R::Worker),
  ("settleBurn", { tx: 25, succeeded: false, finalized: true }, R::Worker)
)
```
