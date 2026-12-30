# The payout hold gate

A [payout hold](../backend/payoutHolds.md) stops every payment to one account.
This page says what each payment path does with it: approving a wallet, a
pool's month, a prize, a security award and the keeper that sends the
transactions (operator decision, 26 December 2026).

## Story: Pay everyone but a held account

> As Slop Cash, I want a held account's money to stay reserved while everyone
> else is paid as usual, so that a hold never costs another person their money.

### A payout wallet is approved, or its approval sent again, only for a clear account and a clear wallet

The signing service approves a wallet for one vault. It does that for pools,
prizes and security awards alike. It reads the hold and the list again right
before it signs and before every send. An account that is held, a wallet that
is listed and an answer that could not be read all leave the request waiting.
A waiting request is not a failure and does not stop the next one. A payment
Slop Cash prepares for a security award outside a vault is refused in the same
way.

```quint
import payoutHolds as PH from "../backend/payoutHolds"
type ApprovalStep = ApprovalSign | ApprovalWait
type ApprovalFacts = { answer: PH::HoldAnswer, readable: bool, listed: bool }
pure def approvalStep(approval: ApprovalFacts): ApprovalStep =
  if (PH::mayApproveWallet(approval.answer, approval.readable, approval.listed)) ApprovalSign else ApprovalWait
pure def approvalsSigned(approvals: List[ApprovalFacts]): List[ApprovalStep] = approvals.listMap(approval => approvalStep(approval))
pure def lawOnlyAClearAccountIsApproved(approval: ApprovalFacts): bool =
  approvalStep(approval) == ApprovalSign implies (approval.answer == PH::HoldClear and approval.readable and not(approval.listed))
pure def lawOneWaitingApprovalStopsNoOther(approval: ApprovalFacts, approvals: List[ApprovalFacts]): bool =
  approvalsSigned(approvals.append(approval)) == approvalsSigned(approvals).append(approvalStep(approval))
```

### An approval already signed for a held account is withdrawn, and nobody else waits for it

The signing service may have signed an approval that was never mined before
the account was held. On EVM its transaction number would then hold up the
approval of everyone behind it. So for a held account or a listed wallet the
service [cancels](./signer.md) it with one empty transfer at the same number,
and goes on approving the others in the same run. Once that is started it is
finished, also when the hold is released meanwhile. If the approval itself was
mined first, it stands, and the hold still stops the payments. After a release
a fresh approval is signed. An answer that could not be read withdraws nothing:
the approval waits, unsent. When a fee limit or a high network fee keeps the empty
transfer from being mined for an hour, an administrator gets the same
[email](../backend/payoutHolds.md) as for a payment. A Solana approval that is not mined expires by
itself.

```quint
type SignedApprovalStep = ApprovalResend | ApprovalWithdraw | ApprovalKeep
pure def signedApprovalStep(approval: ApprovalFacts, withdrawing: bool): SignedApprovalStep =
  if (withdrawing or PH::refusesWallet(approval.answer, approval.listed)) ApprovalWithdraw
  else if (PH::mayApproveWallet(approval.answer, approval.readable, approval.listed)) ApprovalResend
  else ApprovalKeep
pure def lawAnUnreadAnswerWithdrawsNoApproval(approval: ApprovalFacts): bool =
  (approval.answer != PH::HoldHeld and not(approval.listed)) implies signedApprovalStep(approval, false) != ApprovalWithdraw
pure def lawAHeldApprovalIsNeverSentAgain(approval: ApprovalFacts, withdrawing: bool): bool =
  approval.answer != PH::HoldClear implies signedApprovalStep(approval, withdrawing) != ApprovalResend
pure def lawAStartedWithdrawalIsFinished(approval: ApprovalFacts): bool = signedApprovalStep(approval, true) == ApprovalWithdraw
```

### A signed month is published with a held account's part closed

Anyone may carry out a signed month once it is published, and pay any part of
it that has been carried out. So a held account's part that is not yet carried
out is published closed: its amount and the fingerprint the signed total is
built from, without the account or the source. Every other part can still be proven and paid. A sender who
works from the published month cannot carry out the closed part, so its money
stays in the month's reserve. The part opens again when the hold is released.
A part already carried out stays open, because its award already names the
account on the chain. Closing it would stop nothing and only show the hold.
When the holds cannot be read, the month is not published at that moment.

The source of a month proposed after this rule holds a random secret of its
own, kept in the month's private record. So a guess of the account cannot be
checked against the closed part, and nobody can rebuild the part to set it
aside. A month proposed before the rule keeps its older source, built from the
project, the month and the account alone. Someone who tries accounts against
such a month can find the one that fits.

The closed part's amount and place stay public, because the proofs of the
other parts need them. Every other recipient's award names its account on the
chain. So a part that stays closed can still be matched to an account by
elimination, from the amount or from who else worked on the project that
month. A month that was already public before the hold can be read exactly, on a
project of any size: whoever kept a copy of it sees which part has closed. The
page and the chain give no reason for it.

```quint
type MonthPart = { actor: int, amount: int, print: int }
pure def closesPart(answer: PH::HoldAnswer, carriedOut: bool): bool = not(PH::mayPayAccount(answer)) and not(carriedOut)
pure def lawACarriedOutPartIsNotClosed(answer: PH::HoldAnswer): bool = not(closesPart(answer, true))
pure def lawAHeldPartIsClosedUntilCarriedOut(answer: PH::HoldAnswer): bool = closesPart(answer, false) == (answer != PH::HoldClear)
type PartNode = { amount: int, print: int }
type PublishedPart = OpenPart({ actor: int, amount: int, print: int }) | ClosedPart({ amount: int, print: int })
pure def publishedPart(part: MonthPart, answer: PH::HoldAnswer): PublishedPart =
  if (PH::mayPayAccount(answer)) OpenPart({ actor: part.actor, amount: part.amount, print: part.print }) else ClosedPart({ amount: part.amount, print: part.print })
pure def partNode(published: PublishedPart): PartNode = match published {
  | OpenPart(part) => { amount: part.amount, print: part.print }
  | ClosedPart(part) => { amount: part.amount, print: part.print }
}
pure def carriesOut(published: PublishedPart): bool = match published {
  | OpenPart(part) => true
  | ClosedPart(part) => false
}
pure def sourceMatches(secretKept: bool, sourceOfSecret: bool, sourceOfAccount: bool): bool =
  if (secretKept) sourceOfSecret else sourceOfAccount
pure def lawASecretSourceIsNotMatchedByTheAccountAlone(sourceOfAccount: bool): bool =
  not(sourceMatches(true, false, sourceOfAccount))
pure def lawAClosedPartLeavesTheSignedTotalAlone(part: MonthPart, answer: PH::HoldAnswer): bool =
  partNode(publishedPart(part, answer)) == { amount: part.amount, print: part.print }
pure def lawAHeldPartIsNeverCarriedOut(part: MonthPart, answer: PH::HoldAnswer): bool =
  carriesOut(publishedPart(part, answer)) == (answer == PH::HoldClear)
```

### A month proposed before the month secrets are switched on keeps its older source

Operator decision, 29 December 2026: the secret of a new month is built and
switched off. Until it is switched on, a month is proposed with the older source
and no secret, so December's months have the same form as every month before. A
month stored with a secret is still read by it, whatever the switch says.

```quint
pure val monthSecretsOn = false
pure def monthHasSecret(on: bool, stored: bool, storedSecret: bool): bool = if (stored) storedSecret else on
pure def lawAStoredMonthKeepsItsForm(on: bool, storedSecret: bool): bool = monthHasSecret(on, true, storedSecret) == storedSecret
```

### The keeper steps over a held account, and a month with a closed part is not complete

The keeper reads the list of held accounts at the start of each run, from a
route that answers only the operator's key. It keeps each good answer in its
own journal and may use that copy for six hours when the next read fails, so
an account it has seen held stays held. Without either it sends nobody's part
and no payment in that run, and tries again on the next. A month still opens
and its reserve is still set aside. With the list, the keeper leaves out each closed part and each held account and goes on
with the next. This covers pools, prizes and security awards, and awards set
aside before the hold. Someone else could still send a payment that was set
aside on the chain for a wallet approved earlier; the keeper cannot stop that.

A month's place in the list of parts belongs to the set of parts left out. So
parts left out do not block the ones behind them, and a released part is found
again from the start.

```quint
pure val holdsCopySeconds = 21600
pure def holdsUsable(readWorked: bool, copied: bool, copyAge: int): bool =
  readWorked or (copied and copyAge >= 0 and copyAge <= holdsCopySeconds)
pure def lawAnOldCopyOfTheHoldsIsNotUsed(copied: bool, copyAge: int): bool =
  copyAge > holdsCopySeconds implies not(holdsUsable(false, copied, copyAge))
type PartStep = PartSend | PartLeave
pure def partStep(holdsRead: bool, closed: bool, held: bool): PartStep =
  if (holdsRead and not(closed) and not(held)) PartSend else PartLeave
pure def monthComplete(partsDone: bool, leftOut: int): bool = partsDone and leftOut == 0
pure def lawNothingIsSentWithoutTheHolds(closed: bool, held: bool): bool = partStep(false, closed, held) == PartLeave
pure def lawAHeldAccountIsLeftOut(holdsRead: bool, closed: bool): bool = partStep(holdsRead, closed, true) == PartLeave
pure def lawAMonthWithAPartLeftOutIsOpen(partsDone: bool, leftOut: int): bool =
  leftOut > 0 implies not(monthComplete(partsDone, leftOut))
```

### A payment already signed for a held account is withdrawn, and nobody else waits for it

The keeper may have signed a payment and not seen it mined before the account
was held. On EVM its transaction number would then hold up every later one. The
keeper replaces it with an [empty transfer](./keeperLifecycle.md) at the same
number and sends that again on each run. It raises the fee once ten minutes
have passed and the network asks for more. It looks for such payments among
every held account's parts and awards before it pays anyone, and goes on
paying the others in the same run: their numbers follow as soon as either
transaction is mined. The held account itself gets nothing new signed until
one of the two is final, also when it was released meanwhile. If the empty
transfer won, the payment is forgotten, and a later release signs a new one.
If the payment itself won, it stands, and nothing is sent a second time. A Solana payment that is not mined
expires by itself.

A gas limit or a high network fee can keep the empty transfer from being signed,
and then later payments may wait behind the same number. The keeper tells the
site how many withdrawals have been open for more than an hour, and an
administrator gets an [email](../backend/payoutHolds.md), at most one a day. A
withdrawal whose number is already used only waits to be final and is not counted.

```quint
type WithdrawalFacts = { used: bool, final: bool, emptyWon: bool, paymentWon: bool, signed: bool, raise: bool }
type WithdrawalStep = WithdrawalSign | WithdrawalResend | WithdrawalWait | WithdrawalForget | WithdrawalStand
pure def withdrawalStep(facts: WithdrawalFacts): WithdrawalStep =
  if (not(facts.used)) (if (not(facts.signed) or facts.raise) WithdrawalSign else WithdrawalResend)
  else if (not(facts.final)) WithdrawalWait
  else if (facts.paymentWon) WithdrawalStand
  else if (facts.emptyWon) WithdrawalForget
  else WithdrawalWait
pure def signsPayment(accountHeld: bool, ownWithdrawalOpen: bool, otherWithdrawalsOpen: int): bool = not(accountHeld) and not(ownWithdrawalOpen)
pure def withdrawalStuck(openFor: int, numberUsed: bool): bool = openFor > 3600 and not(numberUsed)
pure def lawAnHourIsTold(openFor: int): bool = openFor > 3600 implies withdrawalStuck(openFor, false)
pure def lawWaitingToBeFinalIsNotStuck(openFor: int): bool = not(withdrawalStuck(openFor, true))
pure def lawAPaymentThatWonIsNeverSignedAgain(facts: WithdrawalFacts): bool =
  facts.paymentWon implies withdrawalStep(facts) != WithdrawalForget
pure def lawAPaymentIsForgottenOnlyWhenFinal(facts: WithdrawalFacts): bool =
  withdrawalStep(facts) == WithdrawalForget implies (facts.used and facts.final and facts.emptyWon)
pure def lawAWithdrawalStopsNobodyElse(otherWithdrawalsOpen: int): bool = signsPayment(false, false, otherWithdrawalsOpen)
pure def lawAPaymentBeingWithdrawnIsNotSignedAgain(accountHeld: bool, otherWithdrawalsOpen: int): bool =
  not(signsPayment(accountHeld, true, otherWithdrawalsOpen))
```

### Samples cover each answer and each part

```quint
pure val answerValues = PH::answerValues
pure val approvalValues = tuples(PH::answerValues, Set(true, false), Set(true, false)).map(((answer, readable, listed)) =>
  { answer: answer, readable: readable, listed: listed })
pure val approvalsValues: Set[List[ApprovalFacts]] = Set(List(),
  List({ answer: PH::HoldHeld, readable: true, listed: false }, { answer: PH::HoldClear, readable: true, listed: false }))
pure val partValues = Set({ actor: 7, amount: 100, print: 1 }, { actor: 8, amount: 5, print: 2 })
pure val leftOutValues = Set(0, 1, 3)
pure val copyAgeValues = Set(-1, 0, 21600, 21601)
pure val openForValues = Set(-1, 0, 3600, 3601)
pure val otherWithdrawalsOpenValues = Set(0, 1, 2)
pure val factsValues = tuples(Set(true, false), Set(true, false), Set(true, false), Set(true, false), Set(true, false), Set(true, false))
  .map(((used, final, emptyWon, paymentWon, signed, raise)) =>
    { used: used, final: final, emptyWon: emptyWon, paymentWon: paymentWon, signed: signed, raise: raise })
```
