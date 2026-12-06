// Reversal retains the exact limbs, only changing which one is read first.
lemma ReverseRetainsDigits(xs: seq<int>, initial: seq<int>)
  requires forall digit :: digit in xs ==> 0 <= digit < 1000
  requires forall digit :: digit in initial ==> 0 <= digit < 1000
  ensures |Std.Collections.Seq.FoldLeft((acc: seq<int>, digit: int) => ([digit] + acc), initial, xs)| == |initial| + |xs|
  ensures |xs| + |initial| > 0 ==> settlement__money_validAmount(Std.Collections.Seq.FoldLeft((acc: seq<int>, digit: int) => ([digit] + acc), initial, xs))
  decreases |xs|
{
  if |xs| > 0 {
    assert xs[0] in xs;
    assert forall digit :: digit in xs[1..] ==> digit in xs;
    ReverseRetainsDigits(xs[1..], [xs[0]] + initial);
  }
}

lemma HalfFoldKeepsDigits(xs: seq<int>, current: Half)
  requires 0 <= current.remainder < 2
  requires forall digit :: digit in xs ==> 0 <= digit < 1000
  requires forall digit :: digit in current.quotient ==> 0 <= digit < 1000
  ensures |Std.Collections.Seq.FoldLeft((acc: Half, limb: int) => halfStep(acc, limb), current, xs).quotient| == |current.quotient| + |xs|
  ensures 0 <= Std.Collections.Seq.FoldLeft((acc: Half, limb: int) => halfStep(acc, limb), current, xs).remainder < 2
  ensures |xs| + |current.quotient| > 0 ==> settlement__money_validAmount(Std.Collections.Seq.FoldLeft((acc: Half, limb: int) => halfStep(acc, limb), current, xs).quotient)
  decreases |xs|
{
  if |xs| > 0 {
    var limb := xs[0];
    assert limb in xs;
    var partial := 1000 * current.remainder + limb;
    assert 0 <= partial < 2000;
    assert quotient_settlement__half(partial, 2) == partial / 2;
    assert remainder_settlement__half(partial, 2) == partial % 2;
    var next := halfStep(current, limb);
    assert next.quotient == [partial / 2] + current.quotient;
    assert next.remainder == partial % 2;
    assert forall digit :: digit in xs[1..] ==> digit in xs;
    HalfFoldKeepsDigits(xs[1..], next);
  }
}

lemma lawHalfValid_ensures(amount: seq<int>)
  ensures (lawHalfValid(amount) == true)
{
  if settlement__money_validAmount(amount) {
    ReverseRetainsDigits(amount, []);
    HalfFoldKeepsDigits(settlement__money_reverseAmount(amount), Half([], 0));
    HalvingReconstructsAmount(amount);
  }
}

// Horner expansion of a little-endian amount after one limb is prepended.
lemma PrependingLimbUpdatesValue(xs: seq<int>, digit: int)
  ensures Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount([digit] + xs)) ==
    1000 * Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(xs)) + digit
{
  var reverse := (acc: seq<int>, digit: int) => ([digit] + acc);
  assert |[digit] + xs| > 0 && ([digit] + xs)[0] == digit && ([digit] + xs)[1..] == xs;
  assert reverse([], digit) == [digit];
  assert settlement__money_reverseAmount([digit] + xs) == Std.Collections.Seq.FoldLeft(reverse, [digit], xs);
  ReverseOneAtEnd(reverse, xs, digit);
  assert settlement__money_reverseAmount([digit] + xs) == settlement__money_reverseAmount(xs) + [digit];
  ProofLib.FoldLeftAppend((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(xs), digit);
}

lemma ReverseOneAtEnd(reverse: (seq<int>, int) -> seq<int>, xs: seq<int>, digit: int)
  requires forall acc, limb :: reverse(acc, limb) == [limb] + acc
  ensures Std.Collections.Seq.FoldLeft(reverse, [digit], xs) == Std.Collections.Seq.FoldLeft(reverse, [], xs) + [digit]
{
  ReverseRetainsTail(reverse, [], [digit], xs);
  assert [] + [digit] == [digit];
}

lemma ReverseRetainsTail(reverse: (seq<int>, int) -> seq<int>, first: seq<int>, tail: seq<int>, xs: seq<int>)
  requires forall acc, limb :: reverse(acc, limb) == [limb] + acc
  ensures Std.Collections.Seq.FoldLeft(reverse, first + tail, xs) == Std.Collections.Seq.FoldLeft(reverse, first, xs) + tail
  decreases |xs|
{
  if |xs| > 0 {
    assert reverse(first + tail, xs[0]) == reverse(first, xs[0]) + tail;
    ReverseRetainsTail(reverse, reverse(first, xs[0]), tail, xs[1..]);
  }
}

lemma HalvesReconstructFold(xs: seq<int>, current: Half, original: int)
  requires 0 <= current.remainder < 2
  requires forall digit :: digit in xs ==> 0 <= digit < 1000
  requires original == 2 * Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(current.quotient)) + current.remainder
  ensures Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, original, xs) ==
    2 * Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0,
      settlement__money_reverseAmount(Std.Collections.Seq.FoldLeft((acc: Half, limb: int) => halfStep(acc, limb), current, xs).quotient)) +
    Std.Collections.Seq.FoldLeft((acc: Half, limb: int) => halfStep(acc, limb), current, xs).remainder
  decreases |xs|
{
  hide *;
  reveal Std.Collections.Seq.FoldLeft, halfStep, quotient_settlement__half, remainder_settlement__half;
  if |xs| > 0 {
    var limb := xs[0];
    assert limb in xs;
    var partial := 1000 * current.remainder + limb;
    assert 0 <= partial < 2000;
    assert quotient_settlement__half(partial, 2) == partial / 2;
    assert remainder_settlement__half(partial, 2) == partial % 2;
    var next := halfStep(current, limb);
    PrependingLimbUpdatesValue(current.quotient, partial / 2);
    assert next.quotient == [partial / 2] + current.quotient;
    assert next.remainder == partial % 2;
    assert 1000 * original + limb == 2 * Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(next.quotient)) + next.remainder;
    assert forall digit :: digit in xs[1..] ==> digit in xs;
    HalvesReconstructFold(xs[1..], next, 1000 * original + limb);
  }
}

lemma HalvingReconstructsAmount(amount: seq<int>)
  requires settlement__money_validAmount(amount)
  ensures Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(amount)) ==
    2 * Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, 0, settlement__money_reverseAmount(half(amount).quotient)) + half(amount).remainder
{
  ReverseRetainsDigits(amount, []);
  assert settlement__money_validAmount(settlement__money_reverseAmount(amount));
  HalvesReconstructFold(settlement__money_reverseAmount(amount), Half([], 0), 0);
}

// The highest unequal limb dominates the sum of the lower limbs.
lemma CompareSuffixValue(a: seq<int>, b: seq<int>, work: seq<int>, index: int, previous: int)
  requires 0 <= index <= (if |a| >= |b| then |a| else |b|)
  requires index + |work| == (if |a| >= |b| then |a| else |b|)
  requires forall d :: d in a ==> 0 <= d < 1000
  requires forall d :: d in b ==> 0 <= d < 1000
  ensures var h := (n: int, d: int) => 1000*n + d;
    var u := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(a[if index < |a| then index else |a|..]));
    var v := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(b[if index < |b| then index else |b|..]));
    (Std.Collections.Seq.FoldLeft((acc: settlement__money_CompareFold, ignored: int) => settlement__money_CompareFold((acc.index + 1), (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) == settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then acc.comparison else (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) > settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then 1 else -1))), settlement__money_CompareFold(index, previous), work).comparison ==
      (if u > v then 1 else if u < v then -1 else previous))
  decreases |work|
{
  if |work| > 0 {
    var da := if index < |a| then a[index] else 0;
    var db := if index < |b| then b[index] else 0;
    var k := index + 1;
    var at := a[if index < |a| then index else |a|..];
    var bt := b[if index < |b| then index else |b|..];
    var atNext := a[if k < |a| then k else |a|..];
    var btNext := b[if k < |b| then k else |b|..];
    var h := (n: int, d: int) => 1000*n + d;
    if index < |a| {
      assert da in a;
      assert at == [da] + atNext;
      PrependingLimbUpdatesValue(atNext, da);
    } else {
      assert at == [] && atNext == [];
    }
    if index < |b| {
      assert db in b;
      assert bt == [db] + btNext;
      PrependingLimbUpdatesValue(btNext, db);
    } else {
      assert bt == [] && btNext == [];
    }
    assert 0 <= da < 1000 && 0 <= db < 1000;
    var u := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(at));
    var v := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(bt));
    var tailA := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(atNext));
    var tailB := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(btNext));
    assert u == da + 1000 * tailA && v == db + 1000 * tailB;
    var next := if da == db then previous else if da > db then 1 else -1;
    CompareSuffixValue(a, b, work[1..], k, next);
    if tailA > tailB { assert u > v; }
    else if tailA < tailB { assert u < v; }
    else { assert next == (if u > v then 1 else if u < v then -1 else previous); }
  }
}

lemma AmountValueOrder(a: seq<int>, b: seq<int>)
  requires forall d :: d in a ==> 0 <= d < 1000
  requires forall d :: d in b ==> 0 <= d < 1000
  ensures var h := (n: int, d: int) => 1000*n + d;
    var u := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(a));
    var v := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(b));
    settlement__money_compareAmounts(a, b) == (if u > v then 1 else if u < v then -1 else 0)
{
  var work := if |a| >= |b| then a else b;
  CompareSuffixValue(a, b, work, 0, 0);
  assert a[if 0 < |a| then 0 else |a|..] == a;
  assert b[if 0 < |b| then 0 else |b|..] == b;
}

lemma lawHalfOrder_ensures(amount: seq<int>, larger: seq<int>)
  ensures (lawHalfOrder(amount, larger) == true)
{
  if settlement__money_validAmount(amount) && settlement__money_validAmount(larger) && settlement__money_compareAmounts(amount, larger) <= 0 {
    lawHalfValid_ensures(amount);
    lawHalfValid_ensures(larger);
    HalvingReconstructsAmount(amount);
    HalvingReconstructsAmount(larger);
    AmountValueOrder(amount, larger);
    AmountValueOrder(half(amount).quotient, half(larger).quotient);
    var h := (acc: int, limb: int) => 1000 * acc + limb;
    var a := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(amount));
    var b := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(larger));
    var ha := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(half(amount).quotient));
    var hb := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(half(larger).quotient));
    assert a <= b;
    assert a == 2 * ha + half(amount).remainder && b == 2 * hb + half(larger).remainder;
    assert ha <= hb;
  }
}

lemma AmountValueNonNegative(xs: seq<int>, acc: int)
  requires acc >= 0
  requires forall d :: d in xs ==> 0 <= d < 1000
  ensures Std.Collections.Seq.FoldLeft((acc: int, limb: int) => 1000 * acc + limb, acc, xs) >= 0
  decreases |xs|
{
  if |xs| > 0 {
    assert xs[0] in xs;
    assert forall d :: d in xs[1..] ==> d in xs;
    AmountValueNonNegative(xs[1..], 1000 * acc + xs[0]);
  }
}

lemma lawHalfAtMost_ensures(amount: seq<int>)
  ensures (lawHalfAtMost(amount) == true)
{
  if settlement__money_validAmount(amount) {
    lawHalfValid_ensures(amount);
    HalvingReconstructsAmount(amount);
    AmountValueOrder(half(amount).quotient, amount);
    ReverseRetainsDigits(half(amount).quotient, []);
    AmountValueNonNegative(settlement__money_reverseAmount(half(amount).quotient), 0);
    var h := (acc: int, limb: int) => 1000 * acc + limb;
    var a := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(amount));
    var ha := Std.Collections.Seq.FoldLeft(h, 0, settlement__money_reverseAmount(half(amount).quotient));
    assert a == 2 * ha + half(amount).remainder;
    assert ha >= 0 && half(amount).remainder >= 0;
    assert ha <= a;
  }
}
