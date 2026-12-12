// spec/contracts/evmPrize.md, "EVM prize vaults"

lemma PrizeIdsView(p: Prize)
  ensures alwaysPrizeIdsPerOwner(p) == (!((exists k :: k in p.prizeIds && !(((|ProofLib.Filter((o: PrizeKey) => ((o.owner == k.owner) && (o.id == k.id)), p.prizeIds)| == 1) && (k.id > 0))))) && (!(p.created) || idTaken(p, p.prizeId, p.owner)))
{
}

lemma AwardsView(p: Prize)
  ensures alwaysAwardsWellFormed(p) == !((exists a :: a in p.awards && !(((((((((|ProofLib.Filter((o: Award) => (o.source == a.source), p.awards)| == 1) && (a.actor > 0)) && (a.gross > 0)) && (a.source > 0)) && (a.fee == settlement__money_ordinaryFee(a.gross))) && (a.committedAt >= p.windowEnd)) && (a.committedAt <= p.now)) && !((a.paid && a.reclaimed))))))
{
}

lemma BindingsView(p: Prize)
  ensures alwaysBindingsWellFormed(p) == !((exists b :: b in p.bindings && !(((((((((((((|ProofLib.Filter((o: Binding) => (o.actor == b.actor), p.bindings)| == 1) && (b.actor > 0)) && (b.version > 0)) && (b.paidVersion >= 0)) && (b.paidVersion <= b.version)) && (b.cancels >= 0)) && (b.cancels <= maxCancels)) && (b.prior >= 0)) && (b.prior < b.version)) && (!((b.version == 1)) || (b.prior == 0))) && (b.activatesAt > 0)) && ((b.activatesAt <= (p.now + rebindDelay)) || (b.cancelled && (b.activatesAt == never)))))))
{
}

lemma SplitView(p: Prize)
  ensures alwaysSplitWellFormed(p) == (!((p.split.round > 0)) || ((((((((((((p.rule.Split? && (p.split.proposedAt >= p.windowEnd)) && (p.split.proposedAt <= p.now)) && (p.split.total > 0)) && (|p.split.chunks| > 0)) && (|p.split.chunks| <= maxChunks)) && (!((exists c :: c in p.split.chunks && c.committed)) || (p.now >= (p.split.proposedAt + splitReview)))) && !((exists c :: c in p.split.chunks && !(((|ProofLib.Filter((o: Chunk) => (o.index == c.index), p.split.chunks)| == 1) && !((exists e :: e in c.entries && !((e.gross > 0))))))))) && risingSources(remaining(p))) && !((p.split.objected && (exists c :: c in p.split.chunks && c.committed)))) && !((p.split.voided && (exists c :: c in p.split.chunks && c.committed)))) && !((p.split.voided && p.split.objected))) && (p.split.committed == !((exists c :: c in p.split.chunks && !(c.committed))))))
{
}

lemma RecordableView(entries: seq<Entry>, p: Prize)
  ensures recordable(entries, p) == ((((|entries| > 0) && (|entries| <= maxChunkEntries)) && (totalOf(entries) <= p.free)) && !((exists e :: e in entries && !((((((e.actor > 0) && (e.gross > 0)) && (e.source > 0)) && (|ProofLib.Filter((o: Entry) => (o.source == e.source), entries)| == 1)) && (awardFor(p.awards, e.source).actor == 0))))))
{
}

lemma CommittedChunksView(p: Prize)
  ensures committedChunks(p) == |ProofLib.Filter((c: Chunk) => c.committed, p.split.chunks)|
{
}

lemma ChunkAtView(p: Prize, index: int)
  ensures chunkAt(p, index) == ProofLib.Filter((c: Chunk) => (c.index == index), p.split.chunks)
{
}

lemma SetAllowedTokenView(p: Prize, token: string, allowed: bool, by_: string)
  ensures setAllowedToken(p, token, allowed, by_).allowedTokens == (if allowed then (p.allowedTokens + ProofLib.Filter((set_x: string) => !((set_x in p.allowedTokens)), [token])) else ProofLib.Filter((set_x: string) => !((set_x in [token])), p.allowedTokens))
{
}

lemma FilterOneIndex<T>(p: T -> bool, xs: seq<T>, i: int, j: int)
  requires |ProofLib.Filter(p, xs)| == 1
  requires 0 <= i < |xs| && 0 <= j < |xs| && p(xs[i]) && p(xs[j])
  ensures i == j
{
  if i != j {
    ProofLib.FilterTwo(p, xs, i, j);
  }
}

lemma SumFoldShift<T>(f: (int, T) -> int, w: T -> int, init: int, xs: seq<T>)
  requires forall t, a :: f(t, a) == t + w(a)
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init + Std.Collections.Seq.FoldLeft(f, 0, xs)
  decreases |xs|
{
  if |xs| > 0 {
    SumFoldShift(f, w, f(init, xs[0]), xs[1..]);
    SumFoldShift(f, w, f(0, xs[0]), xs[1..]);
  }
}

lemma SumFoldChangeOne<T>(f: (int, T) -> int, w: T -> int, init: int, xs: seq<T>, ys: seq<T>, i: int)
  requires forall t, a :: f(t, a) == t + w(a)
  requires |xs| == |ys| && 0 <= i < |xs|
  requires forall j :: 0 <= j < |xs| && j != i ==> xs[j] == ys[j]
  ensures Std.Collections.Seq.FoldLeft(f, init, ys) == Std.Collections.Seq.FoldLeft(f, init, xs) + w(ys[i]) - w(xs[i])
  decreases |xs|
{
  if i == 0 {
    assert xs[1..] == ys[1..];
    SumFoldShift(f, w, f(init, xs[0]), xs[1..]);
    SumFoldShift(f, w, f(init, ys[0]), ys[1..]);
  } else {
    assert xs[0] == ys[0];
    forall j | 0 <= j < |xs[1..]| && j != i - 1
      ensures xs[1..][j] == ys[1..][j]
    {
      assert xs[j + 1] == ys[j + 1];
    }
    SumFoldChangeOne(f, w, f(init, xs[0]), xs[1..], ys[1..], i - 1);
  }
}

lemma SumFoldNonneg<T>(f: (int, T) -> int, w: T -> int, init: int, xs: seq<T>)
  requires forall t, a :: f(t, a) == t + w(a)
  requires forall i :: 0 <= i < |xs| ==> w(xs[i]) >= 0
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) >= init
  decreases |xs|
{
  if |xs| > 0 {
    SumFoldNonneg(f, w, f(init, xs[0]), xs[1..]);
  }
}

lemma SumFoldAtLeastOne<T>(f: (int, T) -> int, w: T -> int, init: int, xs: seq<T>, i: int)
  requires forall t, a :: f(t, a) == t + w(a)
  requires forall j :: 0 <= j < |xs| ==> w(xs[j]) >= 0
  requires 0 <= i < |xs|
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) >= init + w(xs[i])
  decreases |xs|
{
  if i == 0 {
    SumFoldNonneg(f, w, f(init, xs[0]), xs[1..]);
  } else {
    forall j | 0 <= j < |xs[1..]|
      ensures w(xs[1..][j]) >= 0
    {
      assert xs[1..][j] == xs[j + 1];
    }
    SumFoldAtLeastOne(f, w, f(init, xs[0]), xs[1..], i - 1);
  }
}

lemma LastMatchNone<T>(f: (T, T) -> T, p: T -> bool, init: T, xs: seq<T>)
  requires forall found, a :: f(found, a) == (if p(a) then a else found)
  requires forall j :: 0 <= j < |xs| ==> !p(xs[j])
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init
  decreases |xs|
{
  if |xs| > 0 {
    LastMatchNone(f, p, init, xs[1..]);
  }
}

lemma LastMatch<T>(f: (T, T) -> T, p: T -> bool, init: T, xs: seq<T>, i: int)
  requires forall found, a :: f(found, a) == (if p(a) then a else found)
  requires 0 <= i < |xs| && p(xs[i])
  requires forall j :: i < j < |xs| ==> !p(xs[j])
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == xs[i]
  decreases |xs|
{
  if i == 0 {
    LastMatchNone(f, p, xs[0], xs[1..]);
  } else {
    LastMatch(f, p, f(init, xs[0]), xs[1..], i - 1);
  }
}

lemma LastMatchIn<T>(f: (T, T) -> T, p: T -> bool, init: T, xs: seq<T>)
  requires forall found, a :: f(found, a) == (if p(a) then a else found)
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init
    || (Std.Collections.Seq.FoldLeft(f, init, xs) in xs && p(Std.Collections.Seq.FoldLeft(f, init, xs)))
  decreases |xs|
{
  if |xs| > 0 {
    LastMatchIn(f, p, f(init, xs[0]), xs[1..]);
    var r := Std.Collections.Seq.FoldLeft(f, init, xs);
    if r != init && r !in xs[1..] {
      assert r == f(init, xs[0]);
    }
  }
}

lemma MapFoldSpec<T>(f: (seq<T>, T) -> seq<T>, g: T -> T, init: seq<T>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == acc + [g(x)]
  ensures var r := Std.Collections.Seq.FoldLeft(f, init, xs);
    |r| == |init| + |xs|
    && (forall k :: 0 <= k < |init| ==> r[k] == init[k])
    && (forall k :: 0 <= k < |xs| ==> r[|init| + k] == g(xs[k]))
  decreases |xs|
{
  if |xs| > 0 {
    MapFoldSpec(f, g, init + [g(xs[0])], xs[1..]);
    var r := Std.Collections.Seq.FoldLeft(f, init, xs);
    forall k | 0 <= k < |xs|
      ensures r[|init| + k] == g(xs[k])
    {
      if k == 0 {
        assert r[|init|] == (init + [g(xs[0])])[|init|];
      } else {
        assert xs[1..][k - 1] == xs[k];
      }
    }
  }
}

lemma ConcatFoldShift<T, U>(f: (seq<T>, U) -> seq<T>, h: U -> seq<T>, init: seq<T>, xs: seq<U>)
  requires forall acc, x :: f(acc, x) == acc + h(x)
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init + Std.Collections.Seq.FoldLeft(f, [], xs)
  decreases |xs|
{
  if |xs| > 0 {
    ConcatFoldShift(f, h, init + h(xs[0]), xs[1..]);
    ConcatFoldShift(f, h, h(xs[0]), xs[1..]);
  }
}

lemma TotalOfConcat(a: seq<Entry>, b: seq<Entry>)
  ensures totalOf(a + b) == totalOf(a) + totalOf(b)
  decreases |a|
{
  var f := (s: int, e: Entry) => (s + e.gross);
  var w := (e: Entry) => e.gross;
  if |a| == 0 {
    assert a + b == b;
  } else {
    assert (a + b)[0] == a[0] && (a + b)[1..] == a[1..] + b;
    TotalOfConcat(a[1..], b);
    SumFoldShift(f, w, a[0].gross, a[1..]);
    SumFoldShift(f, w, a[0].gross, a[1..] + b);
  }
}

lemma TotalOfPos(xs: seq<Entry>)
  requires |xs| > 0
  requires forall i :: 0 <= i < |xs| ==> xs[i].gross > 0
  ensures totalOf(xs) > 0
{
  var f := (s: int, e: Entry) => (s + e.gross);
  var w := (e: Entry) => e.gross;
  SumFoldNonneg(f, w, xs[0].gross, xs[1..]);
}

lemma FeeWithinGross(g: int)
  requires g > 0
  ensures 0 <= settlement__money_ordinaryFee(g) <= g
{
  assert settlement__money_quotient_settlement__money(g, 50) == g / 50;
  var r := settlement__money_remainder_settlement__money(g, 50);
  assert r == g - 50 * (g / 50);
  if r != 0 {
    assert g / 50 < g;
  }
}

lemma AwardSourceUnique(p: Prize, i: int, j: int)
  requires alwaysAwardsWellFormed(p)
  requires 0 <= i < |p.awards| && 0 <= j < |p.awards| && p.awards[i].source == p.awards[j].source
  ensures i == j
{
  AwardsView(p);
  var a := p.awards[i];
  assert a in p.awards;
  FilterOneIndex((o: Award) => (o.source == a.source), p.awards, i, j);
}

lemma AwardForAt(p: Prize, i: int)
  requires alwaysAwardsWellFormed(p) && 0 <= i < |p.awards|
  ensures awardFor(p.awards, p.awards[i].source) == p.awards[i]
{
  var source := p.awards[i].source;
  forall j | i < j < |p.awards|
    ensures p.awards[j].source != source
  {
    if p.awards[j].source == source {
      AwardSourceUnique(p, i, j);
    }
  }
  LastMatch((found: Award, a: Award) => (if (a.source == source) then a else found), (a: Award) => a.source == source, noAward, p.awards, i);
}

lemma AwardForFound(awards: seq<Award>, source: int)
  ensures awardFor(awards, source) == noAward
    || (awardFor(awards, source) in awards && awardFor(awards, source).source == source)
{
  LastMatchIn((found: Award, a: Award) => (if (a.source == source) then a else found), (a: Award) => a.source == source, noAward, awards);
}

lemma AwardForNone(awards: seq<Award>, source: int)
  requires forall j :: 0 <= j < |awards| ==> awards[j].source != source
  ensures awardFor(awards, source) == noAward
{
  LastMatchNone((found: Award, a: Award) => (if (a.source == source) then a else found), (a: Award) => a.source == source, noAward, awards);
}

lemma BindingActorUnique(p: Prize, i: int, j: int)
  requires alwaysBindingsWellFormed(p)
  requires 0 <= i < |p.bindings| && 0 <= j < |p.bindings| && p.bindings[i].actor == p.bindings[j].actor
  ensures i == j
{
  BindingsView(p);
  var b := p.bindings[i];
  assert b in p.bindings;
  FilterOneIndex((o: Binding) => (o.actor == b.actor), p.bindings, i, j);
}

lemma BindingForAt(p: Prize, i: int)
  requires alwaysBindingsWellFormed(p) && 0 <= i < |p.bindings|
  ensures bindingFor(p.bindings, p.bindings[i].actor) == p.bindings[i]
{
  var actor := p.bindings[i].actor;
  forall j | i < j < |p.bindings|
    ensures p.bindings[j].actor != actor
  {
    if p.bindings[j].actor == actor {
      BindingActorUnique(p, i, j);
    }
  }
  LastMatch((found: Binding, b: Binding) => (if (b.actor == actor) then b else found), (b: Binding) => b.actor == actor, noBinding, p.bindings, i);
}

lemma BindingForFound(bs: seq<Binding>, actor: int)
  ensures bindingFor(bs, actor) == noBinding
    || (bindingFor(bs, actor) in bs && bindingFor(bs, actor).actor == actor)
{
  LastMatchIn((found: Binding, b: Binding) => (if (b.actor == actor) then b else found), (b: Binding) => b.actor == actor, noBinding, bs);
}

lemma BindingForNone(bs: seq<Binding>, actor: int)
  requires forall j :: 0 <= j < |bs| ==> bs[j].actor != actor
  ensures bindingFor(bs, actor) == noBinding
{
  LastMatchNone((found: Binding, b: Binding) => (if (b.actor == actor) then b else found), (b: Binding) => b.actor == actor, noBinding, bs);
}

lemma SameAwards(before: Prize, after: Prize)
  requires alwaysAwardsWellFormed(before)
  requires after.awards == before.awards
  ensures stepReclaimAfterAYear(before, after)
  ensures stepReclaimedNeverPaid(before, after)
{
  forall a | a in after.awards
    ensures awardFor(before.awards, a.source) == a
  {
    var i :| 0 <= i < |before.awards| && before.awards[i] == a;
    AwardForAt(before, i);
  }
}

lemma SameBindings(before: Prize, after: Prize)
  requires alwaysBindingsWellFormed(before)
  requires after.bindings == before.bindings
  ensures stepPaidToPayableBinding(before, after)
  ensures stepReplacementWaits(before, after)
  ensures (|after.awards| == |before.awards| && after.paid == before.paid && after.split.round == before.split.round && after.split.chunks == before.split.chunks && after.picksBatches == before.picksBatches) ==> stepFrozenStopsAwardsBindingsAndPayments(before, after)
{
  forall b | b in after.bindings
    ensures bindingFor(before.bindings, b.actor) == b
  {
    var i :| 0 <= i < |before.bindings| && before.bindings[i] == b;
    BindingForAt(before, i);
  }
}

lemma SameAwardsAndBindings(before: Prize, after: Prize)
  requires alwaysAwardsWellFormed(before) && alwaysBindingsWellFormed(before)
  requires after.awards == before.awards && after.bindings == before.bindings
  ensures stepReclaimAfterAYear(before, after)
  ensures stepReclaimedNeverPaid(before, after)
  ensures stepPaidToPayableBinding(before, after)
  ensures stepReplacementWaits(before, after)
  ensures (after.paid == before.paid && after.split.round == before.split.round && after.split.chunks == before.split.chunks && after.picksBatches == before.picksBatches) ==> stepFrozenStopsAwardsBindingsAndPayments(before, after)
{
  SameAwards(before, after);
  SameBindings(before, after);
}

lemma AppendPrizeId(before: Prize, after: Prize, k: PrizeKey)
  requires alwaysPrizeIdsPerOwner(before)
  requires k.id > 0 && !idTaken(before, k.id, k.owner)
  requires after.prizeIds == before.prizeIds + [k]
  requires after.created ==> (after.owner == before.owner && after.prizeId == before.prizeId && before.created) || (after.owner == k.owner && after.prizeId == k.id)
  ensures alwaysPrizeIdsPerOwner(after)
{
  PrizeIdsView(before);
  PrizeIdsView(after);
  forall x | x in after.prizeIds
    ensures |ProofLib.Filter((o: PrizeKey) => ((o.owner == x.owner) && (o.id == x.id)), after.prizeIds)| == 1 && x.id > 0
  {
    ProofLib.FilterAppend((o: PrizeKey) => ((o.owner == x.owner) && (o.id == x.id)), before.prizeIds, k);
    if x in before.prizeIds {
      assert !(k.owner == x.owner && k.id == x.id);
    } else {
      assert x == k;
      forall i | 0 <= i < |before.prizeIds|
        ensures !(before.prizeIds[i].owner == k.owner && before.prizeIds[i].id == k.id)
      {
        assert before.prizeIds[i] in before.prizeIds;
      }
      ProofLib.FilterNone((o: PrizeKey) => ((o.owner == x.owner) && (o.id == x.id)), before.prizeIds);
    }
  }
  if after.created {
    if after.owner == k.owner && after.prizeId == k.id {
      assert k in after.prizeIds;
    } else {
      var prev :| prev in before.prizeIds && prev.owner == before.owner && prev.id == before.prizeId;
      assert prev in after.prizeIds;
    }
  }
}

lemma ReplaceBindingUnique(bs: seq<Binding>, ys: seq<Binding>, nb: Binding)
  requires |ys| == |bs|
  requires forall k :: 0 <= k < |ys| ==> ys[k].actor == bs[k].actor
  requires forall b :: b in bs ==> |ProofLib.Filter((o: Binding) => (o.actor == b.actor), bs)| == 1
  ensures forall b :: b in ys ==> |ProofLib.Filter((o: Binding) => (o.actor == b.actor), ys)| == 1
{
  forall b | b in ys
    ensures |ProofLib.Filter((o: Binding) => (o.actor == b.actor), ys)| == 1
  {
    var k :| 0 <= k < |ys| && ys[k] == b;
    var old_ := bs[k];
    assert old_ in bs;
    ProofLib.FilterLengthPointwise((o: Binding) => (o.actor == b.actor), (o: Binding) => (o.actor == old_.actor), ys, bs);
  }
}

lemma ReplaceBindingExisting(p: Prize, after: Prize, nb: Binding)
  requires alwaysBindingsWellFormed(p)
  requires exists x :: x in p.bindings && x.actor == nb.actor
  requires after.bindings == withBinding(p.bindings, nb)
  requires after.now >= p.now
  requires nb.actor > 0 && nb.version > 0 && nb.paidVersion >= 0 && nb.paidVersion <= nb.version
    && nb.cancels >= 0 && nb.cancels <= maxCancels && nb.prior >= 0 && nb.prior < nb.version
    && (nb.version == 1 ==> nb.prior == 0) && nb.activatesAt > 0
    && (nb.activatesAt <= after.now + rebindDelay || (nb.cancelled && nb.activatesAt == never))
  ensures alwaysBindingsWellFormed(after)
  ensures nb in after.bindings
  ensures forall b :: b in after.bindings ==> b == nb || (b in p.bindings && b.actor != nb.actor && bindingFor(p.bindings, b.actor) == b)
{
  var bs := p.bindings;
  var ys := after.bindings;
  var f := (acc: seq<Binding>, x: Binding) => (acc + [(if (x.actor == nb.actor) then nb else x)]);
  var g := (x: Binding) => (if (x.actor == nb.actor) then nb else x);
  MapFoldSpec(f, g, [], bs);
  var x0 :| x0 in bs && x0.actor == nb.actor;
  var i0 :| 0 <= i0 < |bs| && bs[i0] == x0;
  assert ys[i0] == nb;
  forall k | 0 <= k < |ys|
    ensures ys[k].actor == bs[k].actor
    ensures k != i0 ==> ys[k] == bs[k] && bs[k].actor != nb.actor
  {
    if k != i0 && bs[k].actor == nb.actor {
      BindingActorUnique(p, k, i0);
    }
  }
  BindingsView(p);
  BindingsView(after);
  ReplaceBindingUnique(bs, ys, nb);
  forall b | b in ys
    ensures b == nb || (b in bs && b.actor != nb.actor && bindingFor(bs, b.actor) == b)
  {
    var k :| 0 <= k < |ys| && ys[k] == b;
    if k != i0 {
      BindingForAt(p, k);
    }
  }
}

lemma ReplaceBindingNew(p: Prize, after: Prize, nb: Binding)
  requires alwaysBindingsWellFormed(p)
  requires !(exists x :: x in p.bindings && x.actor == nb.actor)
  requires after.bindings == withBinding(p.bindings, nb)
  requires after.now >= p.now
  requires nb.actor > 0 && nb.version > 0 && nb.paidVersion >= 0 && nb.paidVersion <= nb.version
    && nb.cancels >= 0 && nb.cancels <= maxCancels && nb.prior >= 0 && nb.prior < nb.version
    && (nb.version == 1 ==> nb.prior == 0) && nb.activatesAt > 0
    && (nb.activatesAt <= after.now + rebindDelay || (nb.cancelled && nb.activatesAt == never))
  ensures alwaysBindingsWellFormed(after)
  ensures nb in after.bindings
  ensures forall b :: b in after.bindings ==> b == nb || (b in p.bindings && b.actor != nb.actor && bindingFor(p.bindings, b.actor) == b)
{
  var bs := p.bindings;
  var ys := after.bindings;
  BindingsView(p);
  BindingsView(after);
  assert ys == bs + [nb];
  forall b | b in ys
    ensures |ProofLib.Filter((o: Binding) => (o.actor == b.actor), ys)| == 1
    ensures b == nb || (b in bs && b.actor != nb.actor && bindingFor(bs, b.actor) == b)
  {
    ProofLib.FilterAppend((o: Binding) => (o.actor == b.actor), bs, nb);
    if b in bs {
      var k :| 0 <= k < |bs| && bs[k] == b;
      assert nb.actor != b.actor;
      BindingForAt(p, k);
    } else {
      assert b == nb;
      forall i | 0 <= i < |bs|
        ensures !(bs[i].actor == nb.actor)
      {
        assert bs[i] in bs;
      }
      ProofLib.FilterNone((o: Binding) => (o.actor == b.actor), bs);
    }
  }
}

lemma ReplaceBinding(p: Prize, after: Prize, nb: Binding)
  requires alwaysBindingsWellFormed(p)
  requires after.bindings == withBinding(p.bindings, nb)
  requires after.now >= p.now
  requires nb.actor > 0 && nb.version > 0 && nb.paidVersion >= 0 && nb.paidVersion <= nb.version
    && nb.cancels >= 0 && nb.cancels <= maxCancels && nb.prior >= 0 && nb.prior < nb.version
    && (nb.version == 1 ==> nb.prior == 0) && nb.activatesAt > 0
    && (nb.activatesAt <= after.now + rebindDelay || (nb.cancelled && nb.activatesAt == never))
  ensures alwaysBindingsWellFormed(after)
  ensures nb in after.bindings
  ensures forall b :: b in after.bindings ==> b == nb || (b in p.bindings && b.actor != nb.actor && bindingFor(p.bindings, b.actor) == b)
{
  if exists x :: x in p.bindings && x.actor == nb.actor {
    ReplaceBindingExisting(p, after, nb);
  } else {
    ReplaceBindingNew(p, after, nb);
  }
}

lemma WithAwardUpdate(p: Prize, after: Prize, i: int, updated: Award)
  requires alwaysAwardsWellFormed(p) && alwaysReservedMatchesAwards(p)
  requires 0 <= i < |p.awards|
  requires updated.source == p.awards[i].source && updated.actor == p.awards[i].actor
  requires updated.gross == p.awards[i].gross && updated.fee == p.awards[i].fee
  requires updated.committedAt == p.awards[i].committedAt
  requires !(updated.paid && updated.reclaimed)
  requires !p.awards[i].paid && !p.awards[i].reclaimed
  requires updated.paid || updated.reclaimed
  requires after.awards == withAward(p.awards, updated)
  requires after.windowEnd == p.windowEnd && after.now == p.now
  ensures |after.awards| == |p.awards|
  ensures forall k :: 0 <= k < |p.awards| && k != i ==> after.awards[k] == p.awards[k]
  ensures after.awards[i] == updated
  ensures alwaysAwardsWellFormed(after)
  ensures unpaidPrincipal(after.awards) == unpaidPrincipal(p.awards) - (p.awards[i].gross - p.awards[i].fee)
  ensures unpaidFees(after.awards) == unpaidFees(p.awards) - p.awards[i].fee
  ensures unpaidPrincipal(p.awards) >= p.awards[i].gross - p.awards[i].fee
  ensures unpaidFees(p.awards) >= p.awards[i].fee
  ensures 0 <= p.awards[i].fee <= p.awards[i].gross
  ensures forall s :: awardFor(after.awards, s).actor == 0 <==> awardFor(p.awards, s).actor == 0
  ensures forall a :: a in after.awards ==> a == updated || (a in p.awards && a.source != updated.source && awardFor(p.awards, a.source) == a)
{
  var xs := p.awards;
  var ys := after.awards;
  var f := (acc: seq<Award>, a: Award) => (acc + [(if (a.source == updated.source) then updated else a)]);
  var g := (a: Award) => (if (a.source == updated.source) then updated else a);
  MapFoldSpec(f, g, [], xs);
  forall k | 0 <= k < |xs| && k != i
    ensures ys[k] == xs[k]
  {
    if xs[k].source == updated.source {
      AwardSourceUnique(p, k, i);
    }
  }
  AwardsView(p);
  AwardsView(after);
  forall a | a in ys
    ensures |ProofLib.Filter((o: Award) => (o.source == a.source), ys)| == 1
    ensures a == updated || (a in xs && a.source != updated.source && awardFor(xs, a.source) == a)
  {
    var k :| 0 <= k < |ys| && ys[k] == a;
    var old_ := xs[k];
    assert old_ in xs;
    ProofLib.FilterLengthPointwise((o: Award) => (o.source == a.source), (o: Award) => (o.source == old_.source), ys, xs);
    if k != i {
      AwardForAt(p, k);
    }
  }
  var fp := (s: int, a: Award) => (if (a.paid || a.reclaimed) then s else ((s + a.gross) - a.fee));
  var wp := (a: Award) => (if (a.paid || a.reclaimed) then 0 else a.gross - a.fee);
  var ff := (s: int, a: Award) => (if (a.paid || a.reclaimed) then s else (s + a.fee));
  var wf := (a: Award) => (if (a.paid || a.reclaimed) then 0 else a.fee);
  forall k | 0 <= k < |xs|
    ensures wp(xs[k]) >= 0 && wf(xs[k]) >= 0
  {
    assert xs[k] in xs;
    FeeWithinGross(xs[k].gross);
  }
  FeeWithinGross(xs[i].gross);
  SumFoldChangeOne(fp, wp, 0, xs, ys, i);
  SumFoldChangeOne(ff, wf, 0, xs, ys, i);
  SumFoldAtLeastOne(fp, wp, 0, xs, i);
  SumFoldAtLeastOne(ff, wf, 0, xs, i);
  forall s
    ensures awardFor(ys, s).actor == 0 <==> awardFor(xs, s).actor == 0
  {
    AwardForFound(xs, s);
    AwardForFound(ys, s);
    if awardFor(xs, s) != noAward {
      var k :| 0 <= k < |xs| && xs[k] == awardFor(xs, s);
      assert ys[k].source == s && ys[k].actor == xs[k].actor;
      AwardForAt(after, k);
    }
    if awardFor(ys, s) != noAward {
      var k :| 0 <= k < |ys| && ys[k] == awardFor(ys, s);
      assert xs[k].source == s && xs[k].actor == ys[k].actor;
      AwardForAt(p, k);
    }
  }
}

lemma RecordOneAward(p: Prize, e: Entry)
  requires alwaysClockStarted(p) && alwaysConserved(p) && alwaysBalanceCovers(p)
  requires alwaysFeesAccounted(p) && alwaysReservedMatchesAwards(p) && alwaysNonnegative(p)
  requires alwaysAwardsWellFormed(p) && p.now >= p.windowEnd
  requires e.actor > 0 && e.gross > 0 && e.source > 0 && e.gross <= p.free
  requires awardFor(p.awards, e.source).actor == 0
  ensures var fee := settlement__money_ordinaryFee(e.gross);
    var n := Award(e.source, e.actor, e.gross, fee, p.now, false, false);
    var q := p.(free := (p.free - e.gross), reservedPrincipal := ((p.reservedPrincipal + e.gross) - fee), reservedFees := (p.reservedFees + fee), awards := (p.awards + [n]));
    alwaysClockStarted(q) && alwaysConserved(q) && alwaysBalanceCovers(q)
    && alwaysFeesAccounted(q) && alwaysReservedMatchesAwards(q) && alwaysNonnegative(q)
    && alwaysAwardsWellFormed(q)
    && (forall s :: s != e.source ==> awardFor(q.awards, s) == awardFor(p.awards, s))
{
  var fee := settlement__money_ordinaryFee(e.gross);
  FeeWithinGross(e.gross);
  var n := Award(e.source, e.actor, e.gross, fee, p.now, false, false);
  var q := p.(free := (p.free - e.gross), reservedPrincipal := ((p.reservedPrincipal + e.gross) - fee), reservedFees := (p.reservedFees + fee), awards := (p.awards + [n]));
  forall k | 0 <= k < |p.awards|
    ensures p.awards[k].source != e.source
  {
    if p.awards[k].source == e.source {
      AwardForAt(p, k);
      assert p.awards[k] in p.awards;
    }
  }
  AwardsView(p);
  AwardsView(q);
  forall a | a in q.awards
    ensures |ProofLib.Filter((o: Award) => (o.source == a.source), q.awards)| == 1
  {
    ProofLib.FilterAppend((o: Award) => (o.source == a.source), p.awards, n);
    if a in p.awards {
      assert n.source != a.source;
    } else {
      assert a == n;
      ProofLib.FilterNone((o: Award) => (o.source == a.source), p.awards);
    }
  }
  ProofLib.FoldLeftAppend((s: int, a: Award) => (if (a.paid || a.reclaimed) then s else ((s + a.gross) - a.fee)), 0, p.awards, n);
  ProofLib.FoldLeftAppend((s: int, a: Award) => (if (a.paid || a.reclaimed) then s else (s + a.fee)), 0, p.awards, n);
  forall s | s != e.source
    ensures awardFor(q.awards, s) == awardFor(p.awards, s)
  {
    ProofLib.FoldLeftAppend((found: Award, a: Award) => (if (a.source == s) then a else found), noAward, p.awards, n);
  }
}

lemma TotalOfOne(e: Entry)
  ensures totalOf([e]) == e.gross
{
  ProofLib.FoldLeftAppend((s: int, x: Entry) => (s + x.gross), 0, [], e);
  assert ([] + [e]) == [e];
}

lemma RecordedReclaimSteps(p: Prize, q: Prize)
  requires alwaysAwardsWellFormed(p) && alwaysAwardsWellFormed(q)
  requires |q.awards| >= |p.awards|
  requires forall k :: 0 <= k < |p.awards| ==> q.awards[k] == p.awards[k]
  requires forall k :: |p.awards| <= k < |q.awards| ==> !q.awards[k].paid && !q.awards[k].reclaimed
  ensures stepReclaimAfterAYear(p, q) && stepReclaimedNeverPaid(p, q)
{
  forall a | a in q.awards
    ensures !a.reclaimed || awardFor(p.awards, a.source).reclaimed
    ensures !awardFor(p.awards, a.source).reclaimed || (a.reclaimed && !a.paid)
  {
    var k :| 0 <= k < |q.awards| && q.awards[k] == a;
    if k < |p.awards| {
      assert a == p.awards[k];
      AwardForAt(p, k);
    } else {
      assert !a.paid && !a.reclaimed;
      AwardForFound(p.awards, a.source);
      if awardFor(p.awards, a.source) != noAward {
        var j :| 0 <= j < |p.awards| && p.awards[j] == awardFor(p.awards, a.source);
        assert q.awards[j].source == a.source;
        AwardSourceUnique(q, j, k);
      }
    }
  }
}

lemma RecordedSpec(p: Prize, entries: seq<Entry>)
  requires alwaysClockStarted(p) && alwaysConserved(p) && alwaysBalanceCovers(p)
  requires alwaysFeesAccounted(p) && alwaysReservedMatchesAwards(p) && alwaysNonnegative(p)
  requires alwaysAwardsWellFormed(p) && p.now >= p.windowEnd
  requires totalOf(entries) <= p.free
  requires forall i :: 0 <= i < |entries| ==> entries[i].actor > 0 && entries[i].gross > 0 && entries[i].source > 0 && awardFor(p.awards, entries[i].source).actor == 0
  requires forall i, j :: 0 <= i < j < |entries| ==> entries[i].source != entries[j].source
  ensures var q := recorded(entries, p);
    q == p.(free := q.free, reservedPrincipal := q.reservedPrincipal, reservedFees := q.reservedFees, awards := q.awards)
    && q.free == p.free - totalOf(entries)
    && |q.awards| == |p.awards| + |entries|
    && alwaysConserved(q) && alwaysBalanceCovers(q) && alwaysFeesAccounted(q)
    && alwaysReservedMatchesAwards(q) && alwaysNonnegative(q) && alwaysAwardsWellFormed(q)
    && (forall k :: 0 <= k < |p.awards| ==> q.awards[k] == p.awards[k])
    && (forall k :: |p.awards| <= k < |q.awards| ==> !q.awards[k].paid && !q.awards[k].reclaimed)
    && (forall s :: (forall i :: 0 <= i < |entries| ==> entries[i].source != s) ==> awardFor(q.awards, s) == awardFor(p.awards, s))
  decreases |entries|
{
  if |entries| > 0 {
    var e := entries[0];
    var rest := entries[1..];
    assert entries == [e] + rest;
    TotalOfConcat([e], rest);
    TotalOfOne(e);
    forall j | 0 <= j < |rest|
      ensures rest[j].gross >= 0
    {
      assert rest[j] == entries[j + 1];
    }
    SumFoldNonneg((s: int, x: Entry) => (s + x.gross), (x: Entry) => x.gross, 0, rest);
    assert e.gross <= p.free;
    RecordOneAward(p, e);
    var fee := settlement__money_ordinaryFee(e.gross);
    var n := Award(e.source, e.actor, e.gross, fee, p.now, false, false);
    var mid := p.(free := (p.free - e.gross), reservedPrincipal := ((p.reservedPrincipal + e.gross) - fee), reservedFees := (p.reservedFees + fee), awards := (p.awards + [n]));
    forall j | 0 <= j < |rest|
      ensures rest[j].actor > 0 && rest[j].gross > 0 && rest[j].source > 0 && awardFor(mid.awards, rest[j].source).actor == 0
    {
      assert rest[j] == entries[j + 1];
      assert rest[j].source != e.source;
    }
    forall i, j | 0 <= i < j < |rest|
      ensures rest[i].source != rest[j].source
    {
      assert rest[i] == entries[i + 1] && rest[j] == entries[j + 1];
    }
    RecordedSpec(mid, rest);
    var q := recorded(entries, p);
    assert q == recorded(rest, mid);
    forall k | |p.awards| <= k < |q.awards|
      ensures !q.awards[k].paid && !q.awards[k].reclaimed
    {
      if k == |p.awards| {
        assert q.awards[k] == mid.awards[k] == n;
      } else {
        assert |mid.awards| <= k < |q.awards|;
      }
    }
  }
}

lemma RecordableDistinctSources(entries: seq<Entry>, p: Prize)
  requires recordable(entries, p)
  ensures totalOf(entries) <= p.free
  ensures forall i :: 0 <= i < |entries| ==> entries[i].actor > 0 && entries[i].gross > 0 && entries[i].source > 0 && awardFor(p.awards, entries[i].source).actor == 0
  ensures forall i, j :: 0 <= i < j < |entries| ==> entries[i].source != entries[j].source
{
  RecordableView(entries, p);
  forall i | 0 <= i < |entries|
    ensures entries[i].actor > 0 && entries[i].gross > 0 && entries[i].source > 0 && awardFor(p.awards, entries[i].source).actor == 0
  {
    assert entries[i] in entries;
  }
  forall i, j | 0 <= i < j < |entries|
    ensures entries[i].source != entries[j].source
  {
    if entries[i].source == entries[j].source {
      var e := entries[i];
      assert e in entries;
      FilterOneIndex((o: Entry) => (o.source == e.source), entries, i, j);
    }
  }
}

lemma RisingFoldSpec(prev: int, xs: seq<Entry>)
  ensures var r := Std.Collections.Seq.FoldLeft((previous: int, e: Entry) => (if ((previous >= 0) && (e.source > previous)) then e.source else -1), prev, xs);
    (r >= 0 <==> (prev >= 0 && (|xs| == 0 || (xs[0].source > prev && (forall i, j :: 0 <= i < j < |xs| ==> xs[i].source < xs[j].source)))))
    && (r >= 0 ==> r == (if |xs| == 0 then prev else xs[|xs| - 1].source))
  decreases |xs|
{
  var f := (previous: int, e: Entry) => (if ((previous >= 0) && (e.source > previous)) then e.source else -1);
  if |xs| > 0 {
    var next := f(prev, xs[0]);
    RisingFoldSpec(next, xs[1..]);
    if prev >= 0 && xs[0].source > prev && (forall i, j :: 0 <= i < j < |xs| ==> xs[i].source < xs[j].source) {
      if |xs[1..]| > 0 {
        assert xs[1..][0] == xs[1];
        forall i, j | 0 <= i < j < |xs[1..]|
          ensures xs[1..][i].source < xs[1..][j].source
        {
          assert xs[1..][i] == xs[i + 1] && xs[1..][j] == xs[j + 1];
        }
      }
    }
    if Std.Collections.Seq.FoldLeft(f, prev, xs) >= 0 {
      assert next >= 0;
      forall i, j | 0 <= i < j < |xs|
        ensures xs[i].source < xs[j].source
      {
        if i == 0 {
          if j == 1 {
            assert xs[1..][0] == xs[1];
          } else {
            assert xs[1..][0] == xs[1] && xs[1..][j - 1] == xs[j];
          }
        } else {
          assert xs[1..][i - 1] == xs[i] && xs[1..][j - 1] == xs[j];
        }
      }
    }
  }
}

lemma RisingDropMiddle(a: seq<Entry>, b: seq<Entry>, c: seq<Entry>)
  requires risingSources(a + b + c)
  ensures risingSources(a + c)
  ensures forall x, y :: x in b && y in a + c ==> x.source != y.source
{
  var full := a + b + c;
  var ac := a + c;
  RisingFoldSpec(0, full);
  RisingFoldSpec(0, ac);
  if |ac| > 0 {
    if |a| > 0 {
      assert ac[0] == full[0];
    } else {
      assert ac[0] == full[|b|];
      if |b| > 0 {
        assert full[0].source < full[|b|].source;
      }
    }
    forall i, j | 0 <= i < j < |ac|
      ensures ac[i].source < ac[j].source
    {
      var ii := if i < |a| then i else i + |b|;
      var jj := if j < |a| then j else j + |b|;
      assert ac[i] == full[ii] && ac[j] == full[jj] && ii < jj;
    }
  }
  forall x, y | x in b && y in ac
    ensures x.source != y.source
  {
    var kb :| 0 <= kb < |b| && b[kb] == x;
    var ky :| 0 <= ky < |ac| && ac[ky] == y;
    var ib := |a| + kb;
    var iy := if ky < |a| then ky else ky + |b|;
    assert full[ib] == x && full[iy] == y && ib != iy;
    if ib < iy {
      assert full[ib].source < full[iy].source;
    } else {
      assert full[iy].source < full[ib].source;
    }
  }
}

lemma IndexedFoldSpec(init: seq<Chunk>, chunks: seq<seq<Entry>>)
  ensures var r := Std.Collections.Seq.FoldLeft((acc: seq<Chunk>, c: seq<Entry>) => (acc + [Chunk(|acc|, c, false)]), init, chunks);
    |r| == |init| + |chunks|
    && (forall k :: 0 <= k < |init| ==> r[k] == init[k])
    && (forall k :: 0 <= k < |chunks| ==> r[|init| + k] == Chunk(|init| + k, chunks[k], false))
  decreases |chunks|
{
  if |chunks| > 0 {
    IndexedFoldSpec(init + [Chunk(|init|, chunks[0], false)], chunks[1..]);
    var r := Std.Collections.Seq.FoldLeft((acc: seq<Chunk>, c: seq<Entry>) => (acc + [Chunk(|acc|, c, false)]), init, chunks);
    forall k | 0 <= k < |chunks|
      ensures r[|init| + k] == Chunk(|init| + k, chunks[k], false)
    {
      if k == 0 {
        assert r[|init|] == (init + [Chunk(|init|, chunks[0], false)])[|init|];
      } else {
        assert chunks[1..][k - 1] == chunks[k];
      }
    }
  }
}

lemma AllEntriesPos(chunks: seq<seq<Entry>>)
  requires |chunks| > 0
  requires forall c :: c in chunks ==> |c| > 0
  ensures |allEntries(chunks)| > 0
{
  var f := (acc: seq<Entry>, c: seq<Entry>) => (acc + c);
  var h := (c: seq<Entry>) => c;
  assert f([], chunks[0]) == chunks[0];
  ConcatFoldShift(f, h, chunks[0], chunks[1..]);
  assert chunks[0] in chunks;
}

lemma AllEntriesMember(chunks: seq<seq<Entry>>, i: int, e: Entry)
  requires 0 <= i < |chunks| && e in chunks[i]
  ensures e in allEntries(chunks)
{
  ProofLib.FoldLeftConcatMember((acc: seq<Entry>, c: seq<Entry>) => (acc + c), (c: seq<Entry>) => c, [], chunks, e);
}

lemma RemainingOfIndexed(chunks: seq<seq<Entry>>)
  ensures Std.Collections.Seq.FoldLeft((acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries)), [], indexed(chunks)) == allEntries(chunks)
{
  IndexedFoldSpec([], chunks);
  var idx := indexed(chunks);
  ProofLib.FoldLeftPointwise(
    (acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries)),
    (acc: seq<Entry>, c: seq<Entry>) => (acc + c),
    [],
    idx,
    chunks
  );
}

lemma RemainingConcat(a: seq<Chunk>, b: seq<Chunk>)
  ensures var f := (acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries));
    Std.Collections.Seq.FoldLeft(f, [], a + b) == Std.Collections.Seq.FoldLeft(f, [], a) + Std.Collections.Seq.FoldLeft(f, [], b)
  decreases |a|
{
  var f := (acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries));
  var h := (c: Chunk) => (if c.committed then [] else c.entries);
  if |a| == 0 {
    assert a + b == b;
  } else {
    assert (a + b)[0] == a[0] && (a + b)[1..] == a[1..] + b;
    RemainingConcat(a[1..], b);
    var first := h(a[0]);
    assert f([], a[0]) == first;
    ConcatFoldShift(f, h, first, a[1..]);
    ConcatFoldShift(f, h, first, a[1..] + b);
  }
}

lemma RemainingOne(c: Chunk)
  ensures Std.Collections.Seq.FoldLeft((acc: seq<Entry>, x: Chunk) => (if x.committed then acc else (acc + x.entries)), [], [c]) == (if c.committed then [] else c.entries)
{
  var f := (acc: seq<Entry>, x: Chunk) => (if x.committed then acc else (acc + x.entries));
  ProofLib.FoldLeftAppend(f, [], [], c);
  assert ([] + [c]) == [c];
}

lemma RemainingSplitAt(chunks: seq<Chunk>, i: int, updated: seq<Chunk>)
  requires 0 <= i < |chunks| && |updated| == |chunks|
  requires !chunks[i].committed && updated[i] == chunks[i].(committed := true)
  requires forall k :: 0 <= k < |chunks| && k != i ==> updated[k] == chunks[k]
  ensures var f := (acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries));
    var left := Std.Collections.Seq.FoldLeft(f, [], chunks[..i]);
    var right := Std.Collections.Seq.FoldLeft(f, [], chunks[i + 1..]);
    Std.Collections.Seq.FoldLeft(f, [], chunks) == left + chunks[i].entries + right
    && Std.Collections.Seq.FoldLeft(f, [], updated) == left + right
{
  hide *;
  assert chunks == (chunks[..i] + [chunks[i]]) + chunks[i + 1..];
  assert updated == (chunks[..i] + [updated[i]]) + chunks[i + 1..];
  RemainingConcat(chunks[..i] + [chunks[i]], chunks[i + 1..]);
  RemainingConcat(chunks[..i], [chunks[i]]);
  RemainingConcat(chunks[..i] + [updated[i]], chunks[i + 1..]);
  RemainingConcat(chunks[..i], [updated[i]]);
  RemainingOne(chunks[i]);
  RemainingOne(updated[i]);
}

lemma CommitSplitChunkHelper(p: Prize, q: Prize, after: Prize, index: int, entries: seq<Entry>)
  requires inv(p) && canCommitSplitChunk(p, index, entries)
  requires q == recorded(entries, p)
  requires after == commitSplitChunk(p, index, entries)
  requires q == p.(free := q.free, reservedPrincipal := q.reservedPrincipal, reservedFees := q.reservedFees, awards := q.awards)
  requires q.free == p.free - totalOf(entries)
  requires forall s :: (forall k :: 0 <= k < |entries| ==> entries[k].source != s) ==> awardFor(q.awards, s) == awardFor(p.awards, s)
  ensures alwaysSplitWellFormed(after)
  ensures alwaysPendingSplitFits(after)
  ensures after.split.round == p.split.round
  ensures after.split.proposedAt == p.split.proposedAt
  ensures after.split.objected == p.split.objected
  ensures after.split.voided == p.split.voided
{
  SplitView(p);
  SplitView(after);
  ChunkAtView(p, index);
  var c0 :| c0 in chunkAt(p, index) && !c0.committed && c0.entries == entries;
  ProofLib.FilterMember((c: Chunk) => (c.index == index), p.split.chunks, c0);
  var i :| 0 <= i < |p.split.chunks| && p.split.chunks[i] == c0;
  var f := (acc: seq<Chunk>, c: Chunk) => (acc + [(if (c.index == index) then c.(committed := true) else c)]);
  var g := (c: Chunk) => (if (c.index == index) then c.(committed := true) else c);
  MapFoldSpec(f, g, [], p.split.chunks);
  forall k | 0 <= k < |p.split.chunks| && k != i
    ensures after.split.chunks[k] == p.split.chunks[k]
  {
    if p.split.chunks[k].index == index {
      FilterOneIndex((o: Chunk) => (o.index == c0.index), p.split.chunks, i, k);
    }
  }
  assert after.split.chunks[i] == c0.(committed := true);
  forall c | c in after.split.chunks
    ensures |ProofLib.Filter((o: Chunk) => (o.index == c.index), after.split.chunks)| == 1
    ensures forall e :: e in c.entries ==> e.gross > 0
  {
    var k :| 0 <= k < |after.split.chunks| && after.split.chunks[k] == c;
    var old_ := p.split.chunks[k];
    assert old_ in p.split.chunks;
    ProofLib.FilterLengthPointwise((o: Chunk) => (o.index == c.index), (o: Chunk) => (o.index == old_.index), after.split.chunks, p.split.chunks);
  }
  RemainingSplitAt(p.split.chunks, i, after.split.chunks);
  var rf := (acc: seq<Entry>, c: Chunk) => (if c.committed then acc else (acc + c.entries));
  var left := Std.Collections.Seq.FoldLeft(rf, [], p.split.chunks[..i]);
  var right := Std.Collections.Seq.FoldLeft(rf, [], p.split.chunks[i + 1..]);
  assert remaining(p) == left + entries + right;
  assert remaining(after) == left + right;
  RisingDropMiddle(left, entries, right);
  TotalOfConcat(left + entries, right);
  TotalOfConcat(left, entries);
  TotalOfConcat(left, right);
  assert totalOf(remaining(after)) == totalOf(remaining(p)) - totalOf(entries);
  if splitPending(after) && after.now < after.windowEnd + backstop {
    forall e | e in remaining(after)
      ensures awardFor(after.awards, e.source).actor == 0
    {
      assert e in remaining(p);
      forall k | 0 <= k < |entries|
        ensures entries[k].source != e.source
      {
        assert entries[k] in entries;
      }
      assert awardFor(after.awards, e.source) == awardFor(p.awards, e.source);
    }
  }
}

lemma InitialIs() ensures initialHolds() == initial { }
lemma Initial_alwaysFeeRecipientNew() ensures alwaysFeeRecipientNew(initial) { }
lemma Initial_alwaysUndeployedEmpty() ensures alwaysUndeployedEmpty(initial) { }
lemma Initial_alwaysClockStarted() ensures alwaysClockStarted(initial) { }
lemma Initial_alwaysKeysSeparate() ensures alwaysKeysSeparate(initial) { }
lemma Initial_alwaysRotationNoticed() ensures alwaysRotationNoticed(initial) { }
lemma Initial_alwaysPrizeIdsPerOwner() ensures alwaysPrizeIdsPerOwner(initial) { }
lemma Initial_alwaysPrizeWellFormed() ensures alwaysPrizeWellFormed(initial) { }
lemma Initial_alwaysUncreatedEmpty() ensures alwaysUncreatedEmpty(initial) { }
lemma Initial_alwaysConserved() ensures alwaysConserved(initial) { }
lemma Initial_alwaysBalanceCovers() ensures alwaysBalanceCovers(initial) { }
lemma Initial_alwaysFeesAccounted() ensures alwaysFeesAccounted(initial) { }
lemma Initial_alwaysReservedMatchesAwards() ensures alwaysReservedMatchesAwards(initial) { }
lemma Initial_alwaysNonnegative() ensures alwaysNonnegative(initial) { }
lemma Initial_alwaysAwardsWellFormed() ensures alwaysAwardsWellFormed(initial) { }
lemma Initial_alwaysSplitWellFormed() ensures alwaysSplitWellFormed(initial) { }
lemma Initial_alwaysProposalCommittableBeforeBackstop() ensures alwaysProposalCommittableBeforeBackstop(initial) { }
lemma Initial_alwaysPendingSplitFits() ensures alwaysPendingSplitFits(initial) { }
lemma Initial_alwaysOneObjection() ensures alwaysOneObjection(initial) { }
lemma Initial_alwaysPicksOnlyOnPicksPots() ensures alwaysPicksOnlyOnPicksPots(initial) { }
lemma Initial_alwaysBindingsWellFormed() ensures alwaysBindingsWellFormed(initial) { }

lemma tick_ensures(p: Prize, timestamp: int)
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysFeeRecipientNew(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysUndeployedEmpty(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysClockStarted(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysKeysSeparate(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysRotationNoticed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysPrizeIdsPerOwner(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysPrizeWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysUncreatedEmpty(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysConserved(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysBalanceCovers(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysFeesAccounted(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysReservedMatchesAwards(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysNonnegative(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysAwardsWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysSplitWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysProposalCommittableBeforeBackstop(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysPendingSplitFits(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysOneObjection(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysPicksOnlyOnPicksPots(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysBindingsWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepTermsFixed(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepIdentityChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepSplitSignerChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepRegistrarChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepUnfrozenOnlyWithNoRotationPending(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepDepositsCloseAtWindowEnd(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepNoAwardBeforeWindowEnd(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepVoidOnlyByFrozenRegistrar(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepSplitCommitsAfterReview(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepPicksBeforePayoutDeadline(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepAwardsOnlyBySplitOrPicks(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepNoCancelWhileLocked(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReplacementWaits(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepUncoveredCancelCounts(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepVoidedBindingPaysNothing(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepPaidToPayableBinding(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepFrozenStopsAwardsBindingsAndPayments(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepNoWithdrawalWhileLocked(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReclaimAfterAYear(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReclaimedNeverPaid(p, tick(p, timestamp)))
{
  if inv(p) && canTick(p, timestamp) {
    var after := tick(p, timestamp);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeIdentityAuthority_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysFeeRecipientNew(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysUndeployedEmpty(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysClockStarted(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysKeysSeparate(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysRotationNoticed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysPrizeIdsPerOwner(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysPrizeWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysUncreatedEmpty(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysConserved(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysBalanceCovers(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysFeesAccounted(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysReservedMatchesAwards(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysNonnegative(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysAwardsWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysSplitWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysPendingSplitFits(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysOneObjection(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysPicksOnlyOnPicksPots(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysBindingsWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepTermsFixed(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepNoAwardBeforeWindowEnd(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReplacementWaits(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepUncoveredCancelCounts(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeIdentityAuthority(p, successor, by_)))
{
  if inv(p) && canProposeIdentityAuthority(p, successor, by_) {
    var after := proposeIdentityAuthority(p, successor, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelIdentityRotation_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysFeeRecipientNew(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysUndeployedEmpty(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysClockStarted(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysKeysSeparate(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysRotationNoticed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysPrizeIdsPerOwner(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysPrizeWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysUncreatedEmpty(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysConserved(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysBalanceCovers(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysFeesAccounted(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysReservedMatchesAwards(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysNonnegative(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysAwardsWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysSplitWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysPendingSplitFits(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysOneObjection(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysPicksOnlyOnPicksPots(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysBindingsWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepTermsFixed(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepNoAwardBeforeWindowEnd(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepSplitCommitsAfterReview(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepPicksBeforePayoutDeadline(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepNoCancelWhileLocked(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReplacementWaits(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepUncoveredCancelCounts(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepPaidToPayableBinding(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReclaimAfterAYear(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReclaimedNeverPaid(p, cancelIdentityRotation(p, by_)))
{
  if inv(p) && canCancelIdentityRotation(p, by_) {
    var after := cancelIdentityRotation(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma executeIdentityRotation_ensures(p: Prize)
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysFeeRecipientNew(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysUndeployedEmpty(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysClockStarted(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysKeysSeparate(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysRotationNoticed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysPrizeIdsPerOwner(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysPrizeWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysUncreatedEmpty(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysConserved(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysBalanceCovers(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysFeesAccounted(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysReservedMatchesAwards(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysNonnegative(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysAwardsWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysSplitWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysProposalCommittableBeforeBackstop(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysPendingSplitFits(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysOneObjection(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysPicksOnlyOnPicksPots(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysBindingsWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepTermsFixed(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepIdentityChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepRegistrarChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepDepositsCloseAtWindowEnd(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepNoAwardBeforeWindowEnd(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepVoidOnlyByFrozenRegistrar(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepSplitCommitsAfterReview(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepPicksBeforePayoutDeadline(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepAwardsOnlyBySplitOrPicks(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepNoCancelWhileLocked(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReplacementWaits(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepUncoveredCancelCounts(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepVoidedBindingPaysNothing(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepPaidToPayableBinding(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepNoWithdrawalWhileLocked(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReclaimAfterAYear(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReclaimedNeverPaid(p, executeIdentityRotation(p)))
{
  if inv(p) && canExecuteIdentityRotation(p) {
    var after := executeIdentityRotation(p);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeSplitSigner_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysFeeRecipientNew(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysUndeployedEmpty(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysClockStarted(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysKeysSeparate(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysRotationNoticed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysPrizeIdsPerOwner(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysPrizeWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysUncreatedEmpty(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysConserved(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysBalanceCovers(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysFeesAccounted(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysReservedMatchesAwards(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysNonnegative(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysAwardsWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysSplitWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysPendingSplitFits(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysOneObjection(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysPicksOnlyOnPicksPots(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysBindingsWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepTermsFixed(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepNoAwardBeforeWindowEnd(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReplacementWaits(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepUncoveredCancelCounts(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeSplitSigner(p, successor, by_)))
{
  if inv(p) && canProposeSplitSigner(p, successor, by_) {
    var after := proposeSplitSigner(p, successor, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelSplitSignerRotation_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysFeeRecipientNew(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysUndeployedEmpty(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysClockStarted(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysKeysSeparate(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysRotationNoticed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysPrizeIdsPerOwner(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysPrizeWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysUncreatedEmpty(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysConserved(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysBalanceCovers(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysFeesAccounted(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysReservedMatchesAwards(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysNonnegative(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysAwardsWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysSplitWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysPendingSplitFits(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysOneObjection(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysPicksOnlyOnPicksPots(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysBindingsWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepTermsFixed(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepNoAwardBeforeWindowEnd(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepSplitCommitsAfterReview(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepPicksBeforePayoutDeadline(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepNoCancelWhileLocked(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReplacementWaits(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepUncoveredCancelCounts(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepPaidToPayableBinding(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReclaimAfterAYear(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReclaimedNeverPaid(p, cancelSplitSignerRotation(p, by_)))
{
  if inv(p) && canCancelSplitSignerRotation(p, by_) {
    var after := cancelSplitSignerRotation(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma executeSplitSignerRotation_ensures(p: Prize)
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysFeeRecipientNew(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysUndeployedEmpty(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysClockStarted(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysKeysSeparate(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysRotationNoticed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysPrizeIdsPerOwner(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysPrizeWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysUncreatedEmpty(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysConserved(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysBalanceCovers(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysFeesAccounted(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysReservedMatchesAwards(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysNonnegative(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysAwardsWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysSplitWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysProposalCommittableBeforeBackstop(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysPendingSplitFits(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysOneObjection(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysPicksOnlyOnPicksPots(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysBindingsWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepTermsFixed(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepIdentityChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepRegistrarChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepDepositsCloseAtWindowEnd(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepNoAwardBeforeWindowEnd(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepVoidOnlyByFrozenRegistrar(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepSplitCommitsAfterReview(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepPicksBeforePayoutDeadline(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepAwardsOnlyBySplitOrPicks(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepNoCancelWhileLocked(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReplacementWaits(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepUncoveredCancelCounts(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepVoidedBindingPaysNothing(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepPaidToPayableBinding(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepNoWithdrawalWhileLocked(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReclaimAfterAYear(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReclaimedNeverPaid(p, executeSplitSignerRotation(p)))
{
  if inv(p) && canExecuteSplitSignerRotation(p) {
    var after := executeSplitSignerRotation(p);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeRegistrar_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysFeeRecipientNew(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysUndeployedEmpty(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysClockStarted(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysKeysSeparate(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysRotationNoticed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysPrizeIdsPerOwner(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysPrizeWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysUncreatedEmpty(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysConserved(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysBalanceCovers(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysFeesAccounted(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysReservedMatchesAwards(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysNonnegative(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysAwardsWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysSplitWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysPendingSplitFits(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysOneObjection(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysPicksOnlyOnPicksPots(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysBindingsWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepTermsFixed(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepNoAwardBeforeWindowEnd(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReplacementWaits(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepUncoveredCancelCounts(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeRegistrar(p, successor, by_)))
{
  if inv(p) && canProposeRegistrar(p, successor, by_) {
    var after := proposeRegistrar(p, successor, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelRegistrarTransfer_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysFeeRecipientNew(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysUndeployedEmpty(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysClockStarted(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysKeysSeparate(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysRotationNoticed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysPrizeIdsPerOwner(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysPrizeWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysUncreatedEmpty(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysConserved(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysBalanceCovers(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysFeesAccounted(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysReservedMatchesAwards(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysNonnegative(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysAwardsWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysSplitWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysPendingSplitFits(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysOneObjection(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysPicksOnlyOnPicksPots(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysBindingsWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepTermsFixed(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepNoAwardBeforeWindowEnd(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepSplitCommitsAfterReview(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepPicksBeforePayoutDeadline(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepNoCancelWhileLocked(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReplacementWaits(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepUncoveredCancelCounts(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepPaidToPayableBinding(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReclaimAfterAYear(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReclaimedNeverPaid(p, cancelRegistrarTransfer(p, by_)))
{
  if inv(p) && canCancelRegistrarTransfer(p, by_) {
    var after := cancelRegistrarTransfer(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma acceptRegistrar_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysFeeRecipientNew(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysUndeployedEmpty(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysClockStarted(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysKeysSeparate(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysRotationNoticed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysPrizeIdsPerOwner(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysPrizeWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysUncreatedEmpty(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysConserved(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysBalanceCovers(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysFeesAccounted(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysReservedMatchesAwards(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysNonnegative(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysAwardsWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysSplitWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysProposalCommittableBeforeBackstop(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysPendingSplitFits(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysOneObjection(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysPicksOnlyOnPicksPots(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysBindingsWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepTermsFixed(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepDepositsCloseAtWindowEnd(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepNoAwardBeforeWindowEnd(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepSplitCommitsAfterReview(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepPicksBeforePayoutDeadline(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepNoCancelWhileLocked(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReplacementWaits(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepUncoveredCancelCounts(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepVoidedBindingPaysNothing(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepPaidToPayableBinding(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepNoWithdrawalWhileLocked(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReclaimAfterAYear(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReclaimedNeverPaid(p, acceptRegistrar(p, by_)))
{
  if inv(p) && canAcceptRegistrar(p, by_) {
    var after := acceptRegistrar(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma freeze_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysFeeRecipientNew(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysUndeployedEmpty(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysClockStarted(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysKeysSeparate(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysRotationNoticed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysPrizeIdsPerOwner(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysPrizeWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysUncreatedEmpty(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysConserved(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysBalanceCovers(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysFeesAccounted(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysReservedMatchesAwards(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysNonnegative(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysAwardsWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysSplitWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysProposalCommittableBeforeBackstop(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysPendingSplitFits(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysOneObjection(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysPicksOnlyOnPicksPots(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysBindingsWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepTermsFixed(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepDepositsCloseAtWindowEnd(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepNoAwardBeforeWindowEnd(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepSplitCommitsAfterReview(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepPicksBeforePayoutDeadline(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepNoCancelWhileLocked(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReplacementWaits(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepUncoveredCancelCounts(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepVoidedBindingPaysNothing(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepPaidToPayableBinding(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepNoWithdrawalWhileLocked(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReclaimAfterAYear(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReclaimedNeverPaid(p, freeze(p, by_)))
{
  if inv(p) && canFreeze(p, by_) {
    var after := freeze(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma unfreeze_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysFeeRecipientNew(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysUndeployedEmpty(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysClockStarted(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysKeysSeparate(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysRotationNoticed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysPrizeIdsPerOwner(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysPrizeWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysUncreatedEmpty(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysConserved(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysBalanceCovers(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysFeesAccounted(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysReservedMatchesAwards(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysNonnegative(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysAwardsWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysSplitWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysProposalCommittableBeforeBackstop(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysPendingSplitFits(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysOneObjection(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysPicksOnlyOnPicksPots(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysBindingsWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepTermsFixed(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepDepositsCloseAtWindowEnd(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepNoAwardBeforeWindowEnd(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepSplitCommitsAfterReview(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepPicksBeforePayoutDeadline(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepNoCancelWhileLocked(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReplacementWaits(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepUncoveredCancelCounts(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepVoidedBindingPaysNothing(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepPaidToPayableBinding(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepNoWithdrawalWhileLocked(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReclaimAfterAYear(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReclaimedNeverPaid(p, unfreeze(p, by_)))
{
  if inv(p) && canUnfreeze(p, by_) {
    var after := unfreeze(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma deposit_ensures(p: Prize, amount: int, transferExact: bool)
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysFeeRecipientNew(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysUndeployedEmpty(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysClockStarted(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysKeysSeparate(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysRotationNoticed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysPrizeIdsPerOwner(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysPrizeWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysUncreatedEmpty(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysConserved(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysBalanceCovers(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysFeesAccounted(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysReservedMatchesAwards(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysNonnegative(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysAwardsWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysSplitWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysProposalCommittableBeforeBackstop(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysPendingSplitFits(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysOneObjection(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysPicksOnlyOnPicksPots(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysBindingsWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepTermsFixed(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepIdentityChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepSplitSignerChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepRegistrarChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepUnfrozenOnlyWithNoRotationPending(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepDepositsCloseAtWindowEnd(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepNoAwardBeforeWindowEnd(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepVoidOnlyByFrozenRegistrar(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepSplitCommitsAfterReview(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepPicksBeforePayoutDeadline(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepAwardsOnlyBySplitOrPicks(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepNoCancelWhileLocked(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReplacementWaits(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepUncoveredCancelCounts(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepVoidedBindingPaysNothing(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepPaidToPayableBinding(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepFrozenStopsAwardsBindingsAndPayments(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepNoWithdrawalWhileLocked(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReclaimAfterAYear(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReclaimedNeverPaid(p, deposit(p, amount, transferExact)))
{
  if inv(p) && canDeposit(p, amount, transferExact) {
    var after := deposit(p, amount, transferExact);
    SameAwardsAndBindings(p, after);
  }
}

lemma transferIn_ensures(p: Prize, amount: int)
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysFeeRecipientNew(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysUndeployedEmpty(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysClockStarted(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysKeysSeparate(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysRotationNoticed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysPrizeIdsPerOwner(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysPrizeWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysUncreatedEmpty(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysConserved(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysBalanceCovers(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysFeesAccounted(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysReservedMatchesAwards(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysNonnegative(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysAwardsWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysSplitWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysProposalCommittableBeforeBackstop(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysPendingSplitFits(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysOneObjection(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysPicksOnlyOnPicksPots(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysBindingsWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepTermsFixed(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepIdentityChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepSplitSignerChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepRegistrarChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepUnfrozenOnlyWithNoRotationPending(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepDepositsCloseAtWindowEnd(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepNoAwardBeforeWindowEnd(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepVoidOnlyByFrozenRegistrar(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepSplitCommitsAfterReview(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepPicksBeforePayoutDeadline(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepAwardsOnlyBySplitOrPicks(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepNoCancelWhileLocked(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReplacementWaits(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepUncoveredCancelCounts(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepVoidedBindingPaysNothing(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepPaidToPayableBinding(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepFrozenStopsAwardsBindingsAndPayments(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepNoWithdrawalWhileLocked(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReclaimAfterAYear(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReclaimedNeverPaid(p, transferIn(p, amount)))
{
  if inv(p) && canTransferIn(p, amount) {
    var after := transferIn(p, amount);
    SameAwardsAndBindings(p, after);
  }
}

lemma withdrawUnused_ensures(p: Prize, gross: int, by_: string)
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysFeeRecipientNew(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysUndeployedEmpty(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysClockStarted(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysKeysSeparate(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysRotationNoticed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysPrizeIdsPerOwner(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysPrizeWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysUncreatedEmpty(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysConserved(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysBalanceCovers(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysFeesAccounted(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysReservedMatchesAwards(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysNonnegative(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysAwardsWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysSplitWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysProposalCommittableBeforeBackstop(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysPendingSplitFits(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysOneObjection(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysPicksOnlyOnPicksPots(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysBindingsWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepTermsFixed(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepIdentityChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepDepositsCloseAtWindowEnd(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepNoAwardBeforeWindowEnd(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepVoidOnlyByFrozenRegistrar(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepSplitCommitsAfterReview(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepPicksBeforePayoutDeadline(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepNoCancelWhileLocked(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReplacementWaits(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepUncoveredCancelCounts(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepVoidedBindingPaysNothing(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepPaidToPayableBinding(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepNoWithdrawalWhileLocked(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReclaimAfterAYear(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReclaimedNeverPaid(p, withdrawUnused(p, gross, by_)))
{
  if inv(p) && canWithdrawUnused(p, gross, by_) {
    var after := withdrawUnused(p, gross, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma claimFees_ensures(p: Prize)
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysFeeRecipientNew(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysUndeployedEmpty(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysClockStarted(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysKeysSeparate(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysRotationNoticed(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysPrizeIdsPerOwner(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysPrizeWellFormed(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysUncreatedEmpty(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysConserved(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysBalanceCovers(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysFeesAccounted(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysReservedMatchesAwards(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysNonnegative(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysAwardsWellFormed(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysSplitWellFormed(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysProposalCommittableBeforeBackstop(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysPendingSplitFits(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysOneObjection(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysPicksOnlyOnPicksPots(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> alwaysBindingsWellFormed(claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepTermsFixed(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepIdentityChangesOnlyAfterNotice(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepRegistrarChangesOnlyAfterNotice(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepDepositsCloseAtWindowEnd(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepNoAwardBeforeWindowEnd(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepVoidOnlyByFrozenRegistrar(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepSplitCommitsAfterReview(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepPicksBeforePayoutDeadline(p, "claimFees", claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepAwardsOnlyBySplitOrPicks(p, "claimFees", claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepNoCancelWhileLocked(p, "claimFees", claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepReplacementWaits(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepUncoveredCancelCounts(p, "claimFees", claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepVoidedBindingPaysNothing(p, "claimFees", claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepPaidToPayableBinding(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepNoWithdrawalWhileLocked(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepReclaimAfterAYear(p, claimFees(p)))
  ensures (inv(p) ==> canClaimFees(p) ==> stepReclaimedNeverPaid(p, claimFees(p)))
{
  if inv(p) && canClaimFees(p) {
    var after := claimFees(p);
    SameAwardsAndBindings(p, after);
  }
}

lemma setAllowedToken_ensures(p: Prize, token: string, allowed: bool, by_: string)
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysFeeRecipientNew(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysUndeployedEmpty(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysClockStarted(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysKeysSeparate(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysRotationNoticed(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysPrizeIdsPerOwner(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysPrizeWellFormed(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysUncreatedEmpty(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysConserved(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysBalanceCovers(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysFeesAccounted(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysReservedMatchesAwards(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysNonnegative(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysAwardsWellFormed(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysSplitWellFormed(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysProposalCommittableBeforeBackstop(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysPendingSplitFits(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysOneObjection(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysPicksOnlyOnPicksPots(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> alwaysBindingsWellFormed(setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepTermsFixed(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepIdentityChangesOnlyAfterNotice(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepDepositsCloseAtWindowEnd(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepNoAwardBeforeWindowEnd(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepVoidOnlyByFrozenRegistrar(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepSplitCommitsAfterReview(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepPicksBeforePayoutDeadline(p, "setAllowedToken", setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "setAllowedToken", setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepNoCancelWhileLocked(p, "setAllowedToken", setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepReplacementWaits(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepUncoveredCancelCounts(p, "setAllowedToken", setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepVoidedBindingPaysNothing(p, "setAllowedToken", setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepPaidToPayableBinding(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepNoWithdrawalWhileLocked(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepReclaimAfterAYear(p, setAllowedToken(p, token, allowed, by_)))
  ensures (inv(p) ==> canSetAllowedToken(p, token, allowed, by_) ==> stepReclaimedNeverPaid(p, setAllowedToken(p, token, allowed, by_)))
{
  if inv(p) && canSetAllowedToken(p, token, allowed, by_) {
    var after := setAllowedToken(p, token, allowed, by_);
    SameAwardsAndBindings(p, after);
    SetAllowedTokenView(p, token, allowed, by_);
    if allowed {
      ProofLib.FilterMember((set_x: string) => !((set_x in p.allowedTokens)), [token], "");
    } else {
      ProofLib.FilterMember((set_x: string) => !((set_x in [token])), p.allowedTokens, "");
    }
  }
}

lemma createPrize_ensures(p: Prize, prizeId: int, token: string, windowStart: int, windowEnd: int, payoutDeadline: int, rule: AwardRule, stated: int, by_: string)
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysFeeRecipientNew(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysUndeployedEmpty(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysClockStarted(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysKeysSeparate(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysRotationNoticed(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPrizeIdsPerOwner(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPrizeWellFormed(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysUncreatedEmpty(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysConserved(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysBalanceCovers(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysFeesAccounted(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysReservedMatchesAwards(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysNonnegative(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysAwardsWellFormed(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysSplitWellFormed(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysProposalCommittableBeforeBackstop(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPendingSplitFits(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysOneObjection(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPicksOnlyOnPicksPots(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysBindingsWellFormed(createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepTermsFixed(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepIdentityChangesOnlyAfterNotice(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepDepositsCloseAtWindowEnd(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepNoAwardBeforeWindowEnd(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepVoidOnlyByFrozenRegistrar(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepSplitCommitsAfterReview(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepPicksBeforePayoutDeadline(p, "createPrize", createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "createPrize", createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepNoCancelWhileLocked(p, "createPrize", createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReplacementWaits(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepUncoveredCancelCounts(p, "createPrize", createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepVoidedBindingPaysNothing(p, "createPrize", createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepPaidToPayableBinding(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepNoWithdrawalWhileLocked(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReclaimAfterAYear(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReclaimedNeverPaid(p, createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
{
  if inv(p) && canCreatePrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_) {
    var after := createPrize(p, prizeId, token, windowStart, windowEnd, payoutDeadline, rule, stated, by_);
    SameAwardsAndBindings(p, after);
    AppendPrizeId(p, after, PrizeKey(by_, prizeId));
  }
}

lemma createOtherPrize_ensures(p: Prize, prizeId: int, by_: string)
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysFeeRecipientNew(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysUndeployedEmpty(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysClockStarted(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysKeysSeparate(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysRotationNoticed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysPrizeIdsPerOwner(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysPrizeWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysUncreatedEmpty(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysConserved(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysBalanceCovers(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysFeesAccounted(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysReservedMatchesAwards(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysNonnegative(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysAwardsWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysSplitWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysProposalCommittableBeforeBackstop(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysPendingSplitFits(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysOneObjection(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysPicksOnlyOnPicksPots(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysBindingsWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepTermsFixed(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepIdentityChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepDepositsCloseAtWindowEnd(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepNoAwardBeforeWindowEnd(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepVoidOnlyByFrozenRegistrar(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepSplitCommitsAfterReview(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepPicksBeforePayoutDeadline(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepNoCancelWhileLocked(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReplacementWaits(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepUncoveredCancelCounts(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepVoidedBindingPaysNothing(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepPaidToPayableBinding(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepNoWithdrawalWhileLocked(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReclaimAfterAYear(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReclaimedNeverPaid(p, createOtherPrize(p, prizeId, by_)))
{
  if inv(p) && canCreateOtherPrize(p, prizeId, by_) {
    var after := createOtherPrize(p, prizeId, by_);
    SameAwardsAndBindings(p, after);
    AppendPrizeId(p, after, PrizeKey(by_, prizeId));
  }
}

lemma proposeSplit_ensures(p: Prize, chunks: seq<seq<Entry>>, attested: bool)
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysFeeRecipientNew(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysUndeployedEmpty(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysClockStarted(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysKeysSeparate(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysRotationNoticed(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysPrizeIdsPerOwner(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysPrizeWellFormed(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysUncreatedEmpty(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysConserved(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysBalanceCovers(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysFeesAccounted(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysReservedMatchesAwards(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysNonnegative(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysAwardsWellFormed(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysSplitWellFormed(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysProposalCommittableBeforeBackstop(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysPendingSplitFits(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysOneObjection(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysPicksOnlyOnPicksPots(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> alwaysBindingsWellFormed(proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepTermsFixed(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepIdentityChangesOnlyAfterNotice(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepDepositsCloseAtWindowEnd(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepNoAwardBeforeWindowEnd(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepVoidOnlyByFrozenRegistrar(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepSplitCommitsAfterReview(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepPicksBeforePayoutDeadline(p, "proposeSplit", proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepAwardsOnlyBySplitOrPicks(p, "proposeSplit", proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepNoCancelWhileLocked(p, "proposeSplit", proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepReplacementWaits(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepUncoveredCancelCounts(p, "proposeSplit", proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepVoidedBindingPaysNothing(p, "proposeSplit", proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepPaidToPayableBinding(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepNoWithdrawalWhileLocked(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepReclaimAfterAYear(p, proposeSplit(p, chunks, attested)))
  ensures (inv(p) ==> canProposeSplit(p, chunks, attested) ==> stepReclaimedNeverPaid(p, proposeSplit(p, chunks, attested)))
{
  if inv(p) && canProposeSplit(p, chunks, attested) {
    var after := proposeSplit(p, chunks, attested);
    SameAwards(p, after);
    SameBindings(p, after);
    SplitView(after);
    IndexedFoldSpec([], chunks);
    RemainingOfIndexed(chunks);
    var entries := allEntries(chunks);
    AllEntriesPos(chunks);
    forall i | 0 <= i < |entries|
      ensures entries[i].gross > 0
    {
      assert entries[i] in entries;
    }
    TotalOfPos(entries);
    forall c | c in after.split.chunks
      ensures !c.committed
      ensures |ProofLib.Filter((o: Chunk) => (o.index == c.index), after.split.chunks)| == 1
      ensures forall e :: e in c.entries ==> e.gross > 0
    {
      var i :| 0 <= i < |chunks| && after.split.chunks[i] == c;
      assert c == Chunk(i, chunks[i], false);
      forall j | 0 <= j < |after.split.chunks| && j != i
        ensures after.split.chunks[j].index != c.index
      {
        assert after.split.chunks[j] == Chunk(j, chunks[j], false);
      }
      ProofLib.FilterOne((o: Chunk) => (o.index == c.index), after.split.chunks, i);
      forall e | e in c.entries
        ensures e.gross > 0
      {
        assert e in chunks[i];
        AllEntriesMember(chunks, i, e);
      }
    }
    assert after.split.chunks[0] in after.split.chunks && !after.split.chunks[0].committed;
    assert remaining(after) == entries;
  }
}

lemma objectSplit_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysFeeRecipientNew(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysUndeployedEmpty(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysClockStarted(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysKeysSeparate(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysRotationNoticed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysPrizeIdsPerOwner(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysPrizeWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysUncreatedEmpty(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysConserved(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysBalanceCovers(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysFeesAccounted(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysReservedMatchesAwards(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysNonnegative(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysAwardsWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysSplitWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysProposalCommittableBeforeBackstop(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysPendingSplitFits(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysOneObjection(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysPicksOnlyOnPicksPots(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysBindingsWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepTermsFixed(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepDepositsCloseAtWindowEnd(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepNoAwardBeforeWindowEnd(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepSplitCommitsAfterReview(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepPicksBeforePayoutDeadline(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepNoCancelWhileLocked(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReplacementWaits(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepUncoveredCancelCounts(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepVoidedBindingPaysNothing(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepPaidToPayableBinding(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepNoWithdrawalWhileLocked(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReclaimAfterAYear(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReclaimedNeverPaid(p, objectSplit(p, by_)))
{
  if inv(p) && canObjectSplit(p, by_) {
    var after := objectSplit(p, by_);
    SameAwardsAndBindings(p, after);
    assert !(exists c :: c in p.split.chunks && c.committed);
  }
}

lemma voidSplit_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysFeeRecipientNew(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysUndeployedEmpty(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysClockStarted(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysKeysSeparate(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysRotationNoticed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysPrizeIdsPerOwner(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysPrizeWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysUncreatedEmpty(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysConserved(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysBalanceCovers(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysFeesAccounted(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysReservedMatchesAwards(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysNonnegative(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysAwardsWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysSplitWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysProposalCommittableBeforeBackstop(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysPendingSplitFits(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysOneObjection(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysPicksOnlyOnPicksPots(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysBindingsWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepTermsFixed(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepDepositsCloseAtWindowEnd(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepNoAwardBeforeWindowEnd(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepSplitCommitsAfterReview(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepPicksBeforePayoutDeadline(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepNoCancelWhileLocked(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReplacementWaits(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepUncoveredCancelCounts(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepVoidedBindingPaysNothing(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepPaidToPayableBinding(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepNoWithdrawalWhileLocked(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReclaimAfterAYear(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReclaimedNeverPaid(p, voidSplit(p, by_)))
{
  if inv(p) && canVoidSplit(p, by_) {
    var after := voidSplit(p, by_);
    SameAwardsAndBindings(p, after);
    CommittedChunksView(p);
    forall i | 0 <= i < |p.split.chunks|
      ensures !p.split.chunks[i].committed
    {
      assert p.split.chunks[i] in p.split.chunks;
    }
    ProofLib.FilterNone((c: Chunk) => c.committed, p.split.chunks);
  }
}

lemma commitPicks_ensures(p: Prize, entries: seq<Entry>, batch: int, attested: bool, by_: string)
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysFeeRecipientNew(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysUndeployedEmpty(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysClockStarted(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysKeysSeparate(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysRotationNoticed(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysPrizeIdsPerOwner(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysPrizeWellFormed(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysUncreatedEmpty(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysConserved(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysBalanceCovers(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysFeesAccounted(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysReservedMatchesAwards(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysNonnegative(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysAwardsWellFormed(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysSplitWellFormed(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysProposalCommittableBeforeBackstop(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysPendingSplitFits(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysOneObjection(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysPicksOnlyOnPicksPots(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> alwaysBindingsWellFormed(commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepTermsFixed(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepIdentityChangesOnlyAfterNotice(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepDepositsCloseAtWindowEnd(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepNoAwardBeforeWindowEnd(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepVoidOnlyByFrozenRegistrar(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepSplitCommitsAfterReview(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepPicksBeforePayoutDeadline(p, "commitPicks", commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "commitPicks", commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepNoCancelWhileLocked(p, "commitPicks", commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepReplacementWaits(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepUncoveredCancelCounts(p, "commitPicks", commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepVoidedBindingPaysNothing(p, "commitPicks", commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepPaidToPayableBinding(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepNoWithdrawalWhileLocked(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepReclaimAfterAYear(p, commitPicks(p, entries, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, entries, batch, attested, by_) ==> stepReclaimedNeverPaid(p, commitPicks(p, entries, batch, attested, by_)))
{
  if inv(p) && canCommitPicks(p, entries, batch, attested, by_) {
    var q := recorded(entries, p);
    var after := commitPicks(p, entries, batch, attested, by_);
    RecordableDistinctSources(entries, p);
    RecordedSpec(p, entries);
    RecordedReclaimSteps(p, q);
    SameBindings(p, after);
    assert after == q.(picksBatches := batch);
    assert !splitPending(after);
  }
}

lemma commitSplitChunk_ensures(p: Prize, index: int, entries: seq<Entry>)
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysFeeRecipientNew(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysUndeployedEmpty(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysClockStarted(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysKeysSeparate(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysRotationNoticed(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysPrizeIdsPerOwner(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysPrizeWellFormed(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysUncreatedEmpty(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysConserved(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysBalanceCovers(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysFeesAccounted(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysReservedMatchesAwards(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysNonnegative(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysAwardsWellFormed(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysSplitWellFormed(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysProposalCommittableBeforeBackstop(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysPendingSplitFits(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysOneObjection(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysPicksOnlyOnPicksPots(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> alwaysBindingsWellFormed(commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepTermsFixed(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepIdentityChangesOnlyAfterNotice(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepRegistrarChangesOnlyAfterNotice(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepDepositsCloseAtWindowEnd(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepNoAwardBeforeWindowEnd(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepVoidOnlyByFrozenRegistrar(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepSplitCommitsAfterReview(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepPicksBeforePayoutDeadline(p, "commitSplitChunk", commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepAwardsOnlyBySplitOrPicks(p, "commitSplitChunk", commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepNoCancelWhileLocked(p, "commitSplitChunk", commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepReplacementWaits(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepUncoveredCancelCounts(p, "commitSplitChunk", commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepVoidedBindingPaysNothing(p, "commitSplitChunk", commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepPaidToPayableBinding(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepNoWithdrawalWhileLocked(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepReclaimAfterAYear(p, commitSplitChunk(p, index, entries)))
  ensures (inv(p) ==> canCommitSplitChunk(p, index, entries) ==> stepReclaimedNeverPaid(p, commitSplitChunk(p, index, entries)))
{
  if inv(p) && canCommitSplitChunk(p, index, entries) {
    var q := recorded(entries, p);
    var after := commitSplitChunk(p, index, entries);
    RecordableDistinctSources(entries, p);
    RecordedSpec(p, entries);
    RecordedReclaimSteps(p, q);
    SameBindings(p, after);
    CommitSplitChunkHelper(p, q, after, index, entries);
  }
}

lemma bindDestination_ensures(p: Prize, actor: int, walletSigned: bool, by_: string)
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysFeeRecipientNew(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysUndeployedEmpty(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysClockStarted(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysKeysSeparate(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysRotationNoticed(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysPrizeIdsPerOwner(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysPrizeWellFormed(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysUncreatedEmpty(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysConserved(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysBalanceCovers(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysFeesAccounted(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysReservedMatchesAwards(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysNonnegative(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysAwardsWellFormed(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysSplitWellFormed(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysProposalCommittableBeforeBackstop(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysPendingSplitFits(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysOneObjection(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysPicksOnlyOnPicksPots(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> alwaysBindingsWellFormed(bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepTermsFixed(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepIdentityChangesOnlyAfterNotice(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepDepositsCloseAtWindowEnd(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepNoAwardBeforeWindowEnd(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepVoidOnlyByFrozenRegistrar(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepSplitCommitsAfterReview(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepPicksBeforePayoutDeadline(p, "bindDestination", bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "bindDestination", bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepNoCancelWhileLocked(p, "bindDestination", bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepReplacementWaits(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepUncoveredCancelCounts(p, "bindDestination", bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepVoidedBindingPaysNothing(p, "bindDestination", bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepPaidToPayableBinding(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepNoWithdrawalWhileLocked(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepReclaimAfterAYear(p, bindDestination(p, actor, walletSigned, by_)))
  ensures (inv(p) ==> canBindDestination(p, actor, walletSigned, by_) ==> stepReclaimedNeverPaid(p, bindDestination(p, actor, walletSigned, by_)))
{
  if inv(p) && canBindDestination(p, actor, walletSigned, by_) {
    var after := bindDestination(p, actor, walletSigned, by_);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    var nb := (if (prev.version == 0) then prev.(actor := actor, version := 1, activatesAt := p.now, cancelled := false, prior := 0) else prev.(version := (prev.version + 1), activatesAt := (p.now + rebindDelay), cancelled := false, prior := (if (p.now < prev.activatesAt) then prev.prior else (if prev.cancelled then 0 else prev.version))));
    ReplaceBinding(p, after, nb);
  }
}

lemma cancelBinding_ensures(p: Prize, actor: int, by_: string)
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysFeeRecipientNew(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysUndeployedEmpty(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysClockStarted(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysKeysSeparate(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysRotationNoticed(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysPrizeIdsPerOwner(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysPrizeWellFormed(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysUncreatedEmpty(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysConserved(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysBalanceCovers(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysFeesAccounted(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysReservedMatchesAwards(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysNonnegative(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysAwardsWellFormed(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysSplitWellFormed(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysPendingSplitFits(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysOneObjection(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysPicksOnlyOnPicksPots(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> alwaysBindingsWellFormed(cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepTermsFixed(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepNoAwardBeforeWindowEnd(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepSplitCommitsAfterReview(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepPicksBeforePayoutDeadline(p, "cancelBinding", cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "cancelBinding", cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepNoCancelWhileLocked(p, "cancelBinding", cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepReplacementWaits(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepUncoveredCancelCounts(p, "cancelBinding", cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepVoidedBindingPaysNothing(p, "cancelBinding", cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepPaidToPayableBinding(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepNoWithdrawalWhileLocked(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepReclaimAfterAYear(p, cancelBinding(p, actor, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, by_) ==> stepReclaimedNeverPaid(p, cancelBinding(p, actor, by_)))
{
  if inv(p) && canCancelBinding(p, actor, by_) {
    var after := cancelBinding(p, actor, by_);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    assert prev in p.bindings;
    var cancels := (if (freeCancel(p, prev) || (p.pendingIdentity != "")) then prev.cancels else (prev.cancels + 1));
    var nb := (if pendingReplacement(p, prev) then prev.(cancelled := true, activatesAt := never, cancels := cancels) else prev.(cancelled := true, cancels := cancels));
    ReplaceBinding(p, after, nb);
    if p.now < p.payoutDeadline {
      assert pendingReplacement(p, prev);
      assert prev.activatesAt <= p.now + rebindDelay < never;
      assert nb in after.bindings && nb.activatesAt == never && bindingFor(p.bindings, nb.actor).activatesAt != never;
    }
  }
}

lemma voidBinding_ensures(p: Prize, actor: int, by_: string)
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysFeeRecipientNew(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysUndeployedEmpty(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysClockStarted(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysKeysSeparate(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysRotationNoticed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysPrizeIdsPerOwner(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysPrizeWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysUncreatedEmpty(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysConserved(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysBalanceCovers(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysFeesAccounted(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysReservedMatchesAwards(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysNonnegative(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysAwardsWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysSplitWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysProposalCommittableBeforeBackstop(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysPendingSplitFits(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysOneObjection(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysPicksOnlyOnPicksPots(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysBindingsWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepTermsFixed(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepDepositsCloseAtWindowEnd(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepNoAwardBeforeWindowEnd(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepSplitCommitsAfterReview(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepPicksBeforePayoutDeadline(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepNoCancelWhileLocked(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReplacementWaits(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepUncoveredCancelCounts(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepVoidedBindingPaysNothing(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepPaidToPayableBinding(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepNoWithdrawalWhileLocked(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReclaimAfterAYear(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReclaimedNeverPaid(p, voidBinding(p, actor, by_)))
{
  if inv(p) && canVoidBinding(p, actor, by_) {
    var after := voidBinding(p, actor, by_);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    assert prev in p.bindings;
    var nb := prev.(cancelled := true, activatesAt := p.now, prior := 0);
    ReplaceBinding(p, after, nb);
    assert payableVersion(after, nb) == 0;
  }
}

lemma pay_ensures(p: Prize, source: int)
  ensures (inv(p) ==> canPay(p, source) ==> alwaysFeeRecipientNew(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysUndeployedEmpty(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysClockStarted(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysKeysSeparate(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysRotationNoticed(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysPrizeIdsPerOwner(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysPrizeWellFormed(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysUncreatedEmpty(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysConserved(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysBalanceCovers(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysFeesAccounted(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysReservedMatchesAwards(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysNonnegative(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysAwardsWellFormed(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysSplitWellFormed(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysProposalCommittableBeforeBackstop(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysPendingSplitFits(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysOneObjection(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysPicksOnlyOnPicksPots(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> alwaysBindingsWellFormed(pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepTermsFixed(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepIdentityChangesOnlyAfterNotice(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepSplitSignerChangesOnlyAfterNotice(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepRegistrarChangesOnlyAfterNotice(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepUnfrozenOnlyWithNoRotationPending(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepDepositsCloseAtWindowEnd(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepNoAwardBeforeWindowEnd(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepVoidOnlyByFrozenRegistrar(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepSplitCommitsAfterReview(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepPicksBeforePayoutDeadline(p, "pay", pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepAwardsOnlyBySplitOrPicks(p, "pay", pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepNoCancelWhileLocked(p, "pay", pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepReplacementWaits(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepUncoveredCancelCounts(p, "pay", pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepVoidedBindingPaysNothing(p, "pay", pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepPaidToPayableBinding(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepFrozenStopsAwardsBindingsAndPayments(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepNoWithdrawalWhileLocked(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepReclaimAfterAYear(p, pay(p, source)))
  ensures (inv(p) ==> canPay(p, source) ==> stepReclaimedNeverPaid(p, pay(p, source)))
{
  if inv(p) && canPay(p, source) {
    var after := pay(p, source);
    var a := awardFor(p.awards, source);
    AwardForFound(p.awards, source);
    assert a in p.awards;
    var i :| 0 <= i < |p.awards| && p.awards[i] == a;
    var ua := a.(paid := true);
    WithAwardUpdate(p, after, i, ua);
    var b := bindingFor(p.bindings, a.actor);
    BindingForFound(p.bindings, a.actor);
    assert b in p.bindings;
    var nb := b.(paidVersion := payableVersion(p, b), cancels := 0);
    ReplaceBinding(p, after, nb);
    assert remaining(after) == remaining(p);
  }
}

lemma reclaimAward_ensures(p: Prize, source: int, by_: string)
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysFeeRecipientNew(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysUndeployedEmpty(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysClockStarted(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysKeysSeparate(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysRotationNoticed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysPrizeIdsPerOwner(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysPrizeWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysUncreatedEmpty(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysConserved(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysBalanceCovers(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysFeesAccounted(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysReservedMatchesAwards(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysNonnegative(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysAwardsWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysSplitWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysProposalCommittableBeforeBackstop(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysPendingSplitFits(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysOneObjection(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysPicksOnlyOnPicksPots(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysBindingsWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepTermsFixed(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepIdentityChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepDepositsCloseAtWindowEnd(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepNoAwardBeforeWindowEnd(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepVoidOnlyByFrozenRegistrar(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepSplitCommitsAfterReview(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepPicksBeforePayoutDeadline(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepAwardsOnlyBySplitOrPicks(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepNoCancelWhileLocked(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReplacementWaits(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepUncoveredCancelCounts(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepVoidedBindingPaysNothing(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepPaidToPayableBinding(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepNoWithdrawalWhileLocked(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReclaimAfterAYear(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReclaimedNeverPaid(p, reclaimAward(p, source, by_)))
{
  if inv(p) && canReclaimAward(p, source, by_) {
    var after := reclaimAward(p, source, by_);
    SameBindings(p, after);
    var a := awardFor(p.awards, source);
    AwardForFound(p.awards, source);
    assert a in p.awards;
    var i :| 0 <= i < |p.awards| && p.awards[i] == a;
    var ua := a.(reclaimed := true);
    WithAwardUpdate(p, after, i, ua);
    assert remaining(after) == remaining(p);
  }
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  hide *;
  reveal inv;
  InitialIs();
  Initial_alwaysFeeRecipientNew();
  Initial_alwaysUndeployedEmpty();
  Initial_alwaysClockStarted();
  Initial_alwaysKeysSeparate();
  Initial_alwaysRotationNoticed();
  Initial_alwaysPrizeIdsPerOwner();
  Initial_alwaysPrizeWellFormed();
  Initial_alwaysUncreatedEmpty();
  Initial_alwaysConserved();
  Initial_alwaysBalanceCovers();
  Initial_alwaysFeesAccounted();
  Initial_alwaysReservedMatchesAwards();
  Initial_alwaysNonnegative();
  Initial_alwaysAwardsWellFormed();
  Initial_alwaysSplitWellFormed();
  Initial_alwaysProposalCommittableBeforeBackstop();
  Initial_alwaysPendingSplitFits();
  Initial_alwaysOneObjection();
  Initial_alwaysPicksOnlyOnPicksPots();
  Initial_alwaysBindingsWellFormed();
}
