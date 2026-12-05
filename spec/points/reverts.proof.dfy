lemma lawRevertedByALaterRevert_ensures(t: RevertPull)
  ensures (lawRevertedByALaterRevert(t) == true)
{
  if t.number > 0 {
    var r := revertOf(t);
    var xs := [r, t];
    var f := (reverted: seq<int>, p: RevertPull) => (if ((isRevert(p) && !((p.number in reverted))) && (exists u :: u in xs && reverts(p, u))) then (reverted + Std.Collections.Seq.Filter((set_x: int) => !((set_x in reverted)), [p.revertsNumber])) else reverted);
    reveal Std.Collections.Seq.Filter();
    assert [t.number][1..] == [];
    assert xs[0] == r && xs[1..] == [t];
    assert [t][0] == t && [t][1..] == [];
    assert t in xs && reverts(r, t);
    var a := f([], r);
    assert a == [t.number];
    assert t.number in a;
    assert f(a, t) == a;
    assert Std.Collections.Seq.FoldLeft(f, [], xs) == Std.Collections.Seq.FoldLeft(f, a, [t]);
    assert Std.Collections.Seq.FoldLeft(f, a, [t]) == Std.Collections.Seq.FoldLeft(f, a, []);
    assert revertedNumbers(xs) == Std.Collections.Seq.FoldLeft(f, [], xs);
  }
}

lemma lawRevertOfRevertRestores_ensures(t: RevertPull)
  ensures (lawRevertOfRevertRestores(t) == true)
{
  if t.number > 0 {
    var first := revertOf(t);
    var second := revertOf(first);
    var xs := [second, first, t];
    var f := (reverted: seq<int>, p: RevertPull) => (if ((isRevert(p) && !((p.number in reverted))) && (exists u :: u in xs && reverts(p, u))) then (reverted + Std.Collections.Seq.Filter((set_x: int) => !((set_x in reverted)), [p.revertsNumber])) else reverted);
    reveal Std.Collections.Seq.Filter();
    assert [first.number][1..] == [];
    assert xs[0] == second && xs[1..] == [first, t];
    assert [first, t][0] == first && [first, t][1..] == [t];
    assert [t][0] == t && [t][1..] == [];
    assert first in xs && reverts(second, first);
    var a := f([], second);
    assert a == [first.number];
    assert first.number in a;
    assert f(a, first) == a;
    if exists u :: u in xs && reverts(t, u) {
      var u :| u in xs && reverts(t, u);
      assert u == second || u == first || u == t;
      assert false;
    }
    assert f(a, t) == a;
    assert Std.Collections.Seq.FoldLeft(f, [], xs) == Std.Collections.Seq.FoldLeft(f, a, [first, t]);
    assert Std.Collections.Seq.FoldLeft(f, a, [first, t]) == Std.Collections.Seq.FoldLeft(f, a, [t]);
    assert Std.Collections.Seq.FoldLeft(f, a, [t]) == Std.Collections.Seq.FoldLeft(f, a, []);
    assert revertedNumbers(xs) == Std.Collections.Seq.FoldLeft(f, [], xs);
    assert !(t.number in a);
  }
}

lemma lawEarlierMergeRevertsNothingLater_ensures(r: RevertPull, t: RevertPull)
  ensures (lawEarlierMergeRevertsNothingLater(r, t) == true)
{
  if r.mergedAt <= t.mergedAt && r.number != t.number {
    var xs := [t, r];
    var f := (reverted: seq<int>, p: RevertPull) => (if ((isRevert(p) && !((p.number in reverted))) && (exists u :: u in xs && reverts(p, u))) then (reverted + Std.Collections.Seq.Filter((set_x: int) => !((set_x in reverted)), [p.revertsNumber])) else reverted);
    reveal Std.Collections.Seq.Filter();
    assert [t.revertsNumber][1..] == [];
    assert xs[0] == t && xs[1..] == [r];
    assert [r][0] == r && [r][1..] == [];
    var a := f([], t);
    if (isRevert(t) && (exists u :: u in xs && reverts(t, u))) {
      var u :| u in xs && reverts(t, u);
      assert u == r;
      assert a == [r.number];
    } else {
      assert a == [];
    }
    assert !(t.number in a);
    if exists u :: u in xs && reverts(r, u) {
      var u :| u in xs && reverts(r, u);
      assert u == t || u == r;
      assert false;
    }
    assert f(a, r) == a;
    assert Std.Collections.Seq.FoldLeft(f, [], xs) == Std.Collections.Seq.FoldLeft(f, a, [r]);
    assert Std.Collections.Seq.FoldLeft(f, a, [r]) == Std.Collections.Seq.FoldLeft(f, a, []);
    assert revertedNumbers(xs) == Std.Collections.Seq.FoldLeft(f, [], xs);
  }
}
