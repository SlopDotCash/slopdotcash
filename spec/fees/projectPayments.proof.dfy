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

lemma OneMore(lines: seq<PayeeLine>, line: PayeeLine)
  ensures personTotal(lines + [line], line.person) == personTotal(lines, line.person) + counted(line)
{
  var person := line.person;
  FoldAppend((sum: int, l: PayeeLine) => (if (l.person == person) then (sum + counted(l)) else sum), 0, lines, line);
}

lemma lawAPaymentCountsOnce_ensures(lines: seq<PayeeLine>, line: PayeeLine)
  ensures (lawAPaymentCountsOnce(lines, line) == true)
{
  if mayRecord(lines, line) {
    assert line in lines + [line] && samePayment(line, line);
  }
}

lemma lawAWriteAddsOnlyItsAmount_ensures(lines: seq<PayeeLine>, line: PayeeLine)
  ensures (lawAWriteAddsOnlyItsAmount(lines, line) == true)
{
  OneMore(lines, line);
}

lemma lawAReturnedPaymentCountsNothing_ensures(lines: seq<PayeeLine>, line: PayeeLine)
  ensures (lawAReturnedPaymentCountsNothing(lines, line) == true)
{
  var back := line.(returned := true);
  OneMore(lines, line);
  OneMore(lines + [line], back);
  if lineValid(line) && !line.returned && !(exists l :: l in lines && samePayment(l, line)) {
    assert line in lines + [line] && takesBack(back, line);
    assert !(exists l :: l in lines + [line] && samePayment(l, back) && l.returned) by {
      forall l | l in lines + [line] ensures !(samePayment(l, back) && l.returned) {
        if l in lines { assert !samePayment(l, line); }
      }
    }
    assert mayRecord(lines, line);
    assert mayRecord(lines + [line], back);
  }
}
