lemma FoldAppend<A, T>(f: (A, T) -> A, acc: A, xs: seq<T>, x: T)
  ensures Std.Collections.Seq.FoldLeft(f, acc, xs + [x]) == f(Std.Collections.Seq.FoldLeft(f, acc, xs), x)
  decreases |xs|
{
  if |xs| == 0 {
    assert xs + [x] == [x];
    assert [x][1..] == [];
  } else {
    assert (xs + [x])[1..] == xs[1..] + [x];
    FoldAppend(f, f(acc, xs[0]), xs[1..], x);
  }
}

lemma NoneHolds(phases: seq<PaymentPhase>)
  requires forall p :: p in phases ==> !holdsDeposits(p)
  ensures holdingCount(phases) == 0
  decreases |phases|
{
  if |phases| > 0 {
    assert phases[0] in phases;
    assert forall p :: p in phases[1..] ==> p in phases;
    NoneHolds(phases[1..]);
  }
}

lemma lawADepositHasOnePayment_ensures(phases: seq<PaymentPhase>)
  ensures (lawADepositHasOnePayment(phases) == true)
{
  if mayJoinPayment(phases) {
    NoneHolds(phases);
    FoldAppend((n: int, p: PaymentPhase) => (if holdsDeposits(p) then (n + 1) else n), 0, phases, Recorded);
  }
}

lemma lawAPaymentCountsOnce_ensures(lines: seq<PayeeLine>, line: PayeeLine)
  ensures (lawAPaymentCountsOnce(lines, line) == true)
{
  if lineValid(line) && !(exists l :: l in lines && sameLine(l, line)) {
    assert line in lines + [line] && sameLine(line, line);
  }
}

lemma lawAWriteAddsOnlyItsAmount_ensures(lines: seq<PayeeLine>, line: PayeeLine)
  ensures (lawAWriteAddsOnlyItsAmount(lines, line) == true)
{
  var person := line.person;
  FoldAppend((sum: int, l: PayeeLine) => (if (l.person == person) then (sum + l.amountMicro) else sum), 0, lines, line);
}
