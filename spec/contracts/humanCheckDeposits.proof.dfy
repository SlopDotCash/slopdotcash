// spec/contracts/humanCheckDeposits.md, "A payout lands with its payee, or is credited to that payee when the token refuses it"; spec/contracts/humanCheckDeposits.md, "After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split"

lemma SharesWithinAmount(amount: int, shareBps: int)
  requires minFee <= amount <= maxFee
  requires minShareBps <= shareBps <= maxShareBps
  ensures 0 <= checkerShare(amount, shareBps) <= amount
  ensures 0 <= platformShare(amount, shareBps) <= amount
  ensures checkerShare(amount, shareBps) + platformShare(amount, shareBps) == amount
{
  MulNonNegMono(amount, shareBps, bpsScale);
  assert quotient_contracts__humanCheckDeposits(amount * shareBps, bpsScale) == (amount * shareBps) / bpsScale;
  assert amount * bpsScale / bpsScale == amount;
}

lemma MulNonNegMono(a: int, b: int, c: int)
  requires a >= 0
  requires 0 <= b <= c
  ensures 0 <= a * b <= a * c
  decreases a
{
  if a > 0 {
    MulNonNegMono(a - 1, b, c);
    assert a * b == (a - 1) * b + b;
    assert a * c == (a - 1) * c + c;
  }
}

lemma SplitPaidMoves(d: Deposits)
  requires minFee <= d.amount <= maxFee
  requires minShareBps <= d.shareBps <= maxShareBps
  ensures splitPaid(d.amount, d).checkerPaid == checkerShare(d.amount, d.shareBps)
  ensures splitPaid(d.amount, d).platformPaid == platformShare(d.amount, d.shareBps)
  ensures splitPaid(d.amount, d).requesterRefunded == d.requesterRefunded
  ensures splitPaid(d.amount, d).requesterCredit == d.requesterCredit
  ensures splitPaid(d.amount, d).checkerCredit == d.checkerCredit + (if d.checkerBlocked then checkerShare(d.amount, d.shareBps) else 0)
  ensures splitPaid(d.amount, d).feeOwed == d.feeOwed + (if d.feeWalletBlocked then platformShare(d.amount, d.shareBps) else 0)
  ensures splitPaid(d.amount, d).balance == d.balance - (if d.checkerBlocked then 0 else checkerShare(d.amount, d.shareBps)) - (if d.feeWalletBlocked then 0 else platformShare(d.amount, d.shareBps))
  ensures splitPaid(d.amount, d) == d.(checkerPaid := splitPaid(d.amount, d).checkerPaid, platformPaid := splitPaid(d.amount, d).platformPaid, checkerCredit := splitPaid(d.amount, d).checkerCredit, feeOwed := splitPaid(d.amount, d).feeOwed, balance := splitPaid(d.amount, d).balance)
{
  SharesWithinAmount(d.amount, d.shareBps);
}

lemma release_ensures(d: Deposits, by_: string)
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysClockStarted(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysStartsPaused(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysRolesApart(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysRevocableOnlyBeforeDelivery(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysBalanceCovered(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysAmountsMatchState(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> alwaysCheckerAssignedFromAssignment(release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> stepOwnerMovesNoMoney(d, "release", release(d, by_)))
  ensures (inv(d) ==> canRelease(d, by_) ==> stepTerminalIsFinal(d, release(d, by_)))
{
  if inv(d) && canRelease(d, by_) {
    assert alwaysAmountsMatchState(d);
    assert alwaysBalanceCovered(d);
    SharesWithinAmount(d.amount, d.shareBps);
    SplitPaidMoves(d);
    var after := release(d, by_);
    assert after.state.Released?;
    assert heldAmount(after) == 0;
    assert heldAmount(d) == d.amount;
    assert alwaysBalanceCovered(after);
    assert alwaysAmountsMatchState(after);
    assert alwaysCheckerAssignedFromAssignment(after);
  }
}

// spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  InitialSatisfiesEveryRule();
  InitialHoldsIsInitial();
}

lemma InitialSatisfiesEveryRule()
  ensures inv(initial)
{
  Initial_alwaysClockStarted();
  Initial_alwaysStartsPaused();
  Initial_alwaysRolesApart();
  Initial_alwaysRevocableOnlyBeforeDelivery();
  Initial_alwaysBalanceCovered();
  Initial_alwaysAmountsMatchState();
  Initial_alwaysCheckerAssignedFromAssignment();
}

lemma InitialHoldsIsInitial()
  ensures initialHolds() == initial
{
}

lemma Initial_alwaysClockStarted()
  ensures alwaysClockStarted(initial)
{
}

lemma Initial_alwaysStartsPaused()
  ensures alwaysStartsPaused(initial)
{
}

lemma Initial_alwaysRolesApart()
  ensures alwaysRolesApart(initial)
{
}

lemma Initial_alwaysRevocableOnlyBeforeDelivery()
  ensures alwaysRevocableOnlyBeforeDelivery(initial)
{
}

lemma Initial_alwaysBalanceCovered()
  ensures alwaysBalanceCovered(initial)
{
}

lemma Initial_alwaysAmountsMatchState()
  ensures alwaysAmountsMatchState(initial)
{
}

lemma Initial_alwaysCheckerAssignedFromAssignment()
  ensures alwaysCheckerAssignedFromAssignment(initial)
{
}
