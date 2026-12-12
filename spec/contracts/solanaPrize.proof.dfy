// spec/contracts/solanaPrize.md, "Solana prize program"

lemma AwardsView(p: Prize)
  ensures alwaysAwardsWellFormed(p) == !((exists a :: a in p.awards && !((((((((((|ProofLib.Filter((o: Award) => (o.source == a.source), p.awards)| == 1) && (a.actor > 0)) && (a.gross > 0)) && (a.source > 0)) && (a.fee == settlement__money_ordinaryFee(a.gross))) && (a.committedAt >= p.windowEnd)) && (a.committedAt <= p.now)) && !((a.paid && a.reclaimed))) && (if (a.listNo == 0) then ((p.split.committed && (a.committedAt == p.split.committedAt)) && (Entry(a.actor, a.gross, a.source) in p.split.entries)) else (((batchFor(p.batches, a.listNo).batch == a.listNo) && (a.committedAt == batchFor(p.batches, a.listNo).committedAt)) && (Entry(a.actor, a.gross, a.source) in batchFor(p.batches, a.listNo).entries)))))))
{
}

lemma BindingsView(p: Prize)
  ensures alwaysBindingsWellFormed(p) == !((exists b :: b in p.bindings && !(((((((((((((|ProofLib.Filter((o: Binding) => (o.actor == b.actor), p.bindings)| == 1) && (b.actor > 0)) && (b.version > 0)) && (b.paidVersion >= 0)) && (b.paidVersion <= b.version)) && (b.cancels >= 0)) && (b.cancels <= maxCancels)) && (b.prior >= 0)) && (b.prior < b.version)) && (!((b.version == 1)) || (b.prior == 0))) && (b.activatesAt > 0)) && ((b.activatesAt <= (p.now + rebindDelay)) || (b.cancelled && (b.activatesAt == never)))))))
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
  ensures stepFrozenReclaimOnlyAtLongStop(before, after)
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
  ensures (|after.awards| == |before.awards| && after.paid == before.paid && after.split.round == before.split.round && after.split.committed == before.split.committed && |after.batches| == |before.batches|) ==> stepFrozenStopsAwardsBindingsAndPayments(before, after)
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
  ensures stepFrozenReclaimOnlyAtLongStop(before, after)
  ensures stepReclaimedNeverPaid(before, after)
  ensures stepPaidToPayableBinding(before, after)
  ensures stepReplacementWaits(before, after)
  ensures (after.paid == before.paid && after.split.round == before.split.round && after.split.committed == before.split.committed && |after.batches| == |before.batches|) ==> stepFrozenStopsAwardsBindingsAndPayments(before, after)
{
  SameAwards(before, after);
  SameBindings(before, after);
}

lemma InitialIs() ensures initialHolds() == initial { }
lemma Initial_alwaysConfigWellFormed() ensures alwaysConfigWellFormed(initial) { }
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
lemma Initial_alwaysListsReserved() ensures alwaysListsReserved(initial) { }
lemma Initial_alwaysNonnegative() ensures alwaysNonnegative(initial) { }
lemma Initial_alwaysStagingWellFormed() ensures alwaysStagingWellFormed(initial) { }
lemma Initial_alwaysSplitWellFormed() ensures alwaysSplitWellFormed(initial) { }
lemma Initial_alwaysProposalCommittableBeforeBackstop() ensures alwaysProposalCommittableBeforeBackstop(initial) { }
lemma Initial_alwaysPendingSplitFits() ensures alwaysPendingSplitFits(initial) { }
lemma Initial_alwaysOneObjection() ensures alwaysOneObjection(initial) { }
lemma Initial_alwaysBatchesWellFormed() ensures alwaysBatchesWellFormed(initial) { }
lemma Initial_alwaysAwardsWellFormed() ensures alwaysAwardsWellFormed(initial) { }
lemma Initial_alwaysAwardedMatchesAwards() ensures alwaysAwardedMatchesAwards(initial) { }
lemma Initial_alwaysBindingsWellFormed() ensures alwaysBindingsWellFormed(initial) { }

lemma PrizeIdsView(p: Prize)
  ensures alwaysPrizeIdsPerOwner(p) == (!((exists k :: k in p.prizeIds && !(((|ProofLib.Filter((o: PrizeKey) => ((o.owner == k.owner) && (o.id == k.id)), p.prizeIds)| == 1) && (k.id > 0))))) && (!(p.created) || idTaken(p, p.prizeId, p.owner)))
{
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

lemma StagingView(p: Prize)
  ensures alwaysStagingWellFormed(p) == !((exists s :: s in p.staging && !((((s.stager != "") && (|ProofLib.Filter((o: Staged) => (o.stager == s.stager), p.staging)| == 1)) && wellFormedList(s.entries)))))
{
}

lemma WithoutStagingView(p: Prize, by_: string)
  ensures withoutStaging(p, by_) == ProofLib.Filter((s: Staged) => (s.stager != by_), p.staging)
{
}

lemma StagersDistinct(p: Prize)
  requires alwaysStagingWellFormed(p)
  ensures ProofLib.DistinctBy(p.staging, (o: Staged) => o.stager)
  ensures forall s :: s in p.staging ==> s.stager != "" && wellFormedList(s.entries)
{
  StagingView(p);
  forall i, j | 0 <= i < |p.staging| && 0 <= j < |p.staging| && i != j
    ensures p.staging[i].stager != p.staging[j].stager
  {
    var s := p.staging[i];
    assert s in p.staging;
    if p.staging[j].stager == s.stager {
      FilterOneIndex((o: Staged) => (o.stager == s.stager), p.staging, i, j);
    }
  }
}

lemma StagingFromDistinct(after: Prize)
  requires ProofLib.DistinctBy(after.staging, (o: Staged) => o.stager)
  requires forall s :: s in after.staging ==> s.stager != "" && wellFormedList(s.entries)
  ensures alwaysStagingWellFormed(after)
{
  StagingView(after);
  forall s | s in after.staging
    ensures |ProofLib.Filter((o: Staged) => (o.stager == s.stager), after.staging)| == 1
  {
    var i :| 0 <= i < |after.staging| && after.staging[i] == s;
    ProofLib.FilterCountOneIffUnique((o: Staged) => (o.stager == s.stager), after.staging, (o: Staged) => o.stager, i);
  }
}

lemma WellFormedEmpty()
  ensures wellFormedList([])
{
}

lemma WithoutStagingWellFormed(p: Prize, by_: string, after: Prize)
  requires alwaysStagingWellFormed(p)
  requires after.staging == withoutStaging(p, by_)
  ensures alwaysStagingWellFormed(after)
{
  StagersDistinct(p);
  WithoutStagingView(p, by_);
  ProofLib.FilterKeepsDistinctBy((s: Staged) => (s.stager != by_), p.staging, (o: Staged) => o.stager);
  forall s | s in after.staging
    ensures s.stager != "" && wellFormedList(s.entries)
  {
    ProofLib.FilterMember((s: Staged) => (s.stager != by_), p.staging, s);
  }
  StagingFromDistinct(after);
}

lemma OpenStagingWellFormed(p: Prize, by_: string, after: Prize)
  requires alwaysStagingWellFormed(p) && canOpenStaging(p, by_)
  requires after.staging == p.staging + [Staged(by_, [])]
  ensures alwaysStagingWellFormed(after)
{
  StagersDistinct(p);
  WellFormedEmpty();
  forall i, j | 0 <= i < |after.staging| && 0 <= j < |after.staging| && i != j
    ensures after.staging[i].stager != after.staging[j].stager
  {
    if i < |p.staging| && j < |p.staging| {
    } else if i < |p.staging| {
      assert p.staging[i] in p.staging;
    } else {
      assert p.staging[j] in p.staging;
    }
  }
  StagingFromDistinct(after);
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

lemma LastMapNone<A, T>(f: (A, T) -> A, p: T -> bool, g: T -> A, init: A, xs: seq<T>)
  requires forall acc, a :: f(acc, a) == (if p(a) then g(a) else acc)
  requires forall j :: 0 <= j < |xs| ==> !p(xs[j])
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init
  decreases |xs|
{
  if |xs| > 0 {
    LastMapNone(f, p, g, init, xs[1..]);
  }
}

lemma LastMap<A, T>(f: (A, T) -> A, p: T -> bool, g: T -> A, init: A, xs: seq<T>, i: int)
  requires forall acc, a :: f(acc, a) == (if p(a) then g(a) else acc)
  requires 0 <= i < |xs| && p(xs[i])
  requires forall j :: i < j < |xs| ==> !p(xs[j])
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == g(xs[i])
  decreases |xs|
{
  if i == 0 {
    LastMapNone(f, p, g, g(xs[0]), xs[1..]);
  } else {
    LastMap(f, p, g, f(init, xs[0]), xs[1..], i - 1);
  }
}

lemma StagedByAt(p: Prize, by_: string) returns (i: int)
  requires alwaysStagingWellFormed(p) && hasStaging(p, by_)
  ensures 0 <= i < |p.staging| && p.staging[i].stager == by_
  ensures stagedBy(p, by_) == p.staging[i].entries
  ensures forall j :: 0 <= j < |p.staging| && j != i ==> p.staging[j].stager != by_
  ensures wellFormedList(p.staging[i].entries)
{
  StagersDistinct(p);
  var s :| s in p.staging && s.stager == by_;
  i :| 0 <= i < |p.staging| && p.staging[i] == s;
  LastMap((acc: seq<Entry>, s: Staged) => (if (s.stager == by_) then s.entries else acc), (s: Staged) => s.stager == by_, (s: Staged) => s.entries, [], p.staging, i);
}

lemma StageEntriesWellFormed(p: Prize, entries: seq<Entry>, by_: string, after: Prize)
  requires alwaysStagingWellFormed(p) && canStageEntries(p, entries, by_)
  requires after.staging == Std.Collections.Seq.FoldLeft((acc: seq<Staged>, s: Staged) => (acc + [(if (s.stager == by_) then s.(entries := (s.entries + entries)) else s)]), [], p.staging)
  ensures alwaysStagingWellFormed(after)
{
  var i := StagedByAt(p, by_);
  StagersDistinct(p);
  MapFoldSpec((acc: seq<Staged>, s: Staged) => (acc + [(if (s.stager == by_) then s.(entries := (s.entries + entries)) else s)]), (s: Staged) => (if (s.stager == by_) then s.(entries := (s.entries + entries)) else s), [], p.staging);
  assert |after.staging| == |p.staging|;
  forall k | 0 <= k < |after.staging|
    ensures after.staging[k].stager == p.staging[k].stager
    ensures after.staging[k].stager != "" && wellFormedList(after.staging[k].entries)
  {
    assert p.staging[k] in p.staging;
    if k == i {
      assert after.staging[k].entries == stagedBy(p, by_) + entries;
    }
  }
  forall s | s in after.staging
    ensures s.stager != "" && wellFormedList(s.entries)
  {
    var k :| 0 <= k < |after.staging| && after.staging[k] == s;
  }
  StagingFromDistinct(after);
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

lemma WithAwardUpdate(p: Prize, after: Prize, i: int, updated: Award)
  requires alwaysAwardsWellFormed(p) && alwaysReservedMatchesAwards(p)
  requires 0 <= i < |p.awards|
  requires updated.source == p.awards[i].source && updated.actor == p.awards[i].actor
  requires updated.gross == p.awards[i].gross && updated.fee == p.awards[i].fee
  requires updated.committedAt == p.awards[i].committedAt && updated.listNo == p.awards[i].listNo
  requires !(updated.paid && updated.reclaimed)
  requires !p.awards[i].paid && !p.awards[i].reclaimed
  requires updated.paid || updated.reclaimed
  requires after.awards == withAward(p.awards, updated)
  requires after.windowEnd == p.windowEnd && after.now == p.now && after.split == p.split && after.batches == p.batches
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
  ensures forall n :: awardedFrom(after.awards, n) == awardedFrom(p.awards, n)
  ensures awardFor(p.awards, updated.source) == p.awards[i]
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
  AwardForAt(p, i);
  forall n
    ensures awardedFrom(ys, n) == awardedFrom(xs, n)
  {
    ProofLib.FoldLeftPointwise((s: int, a: Award) => (if (a.listNo == n) then (s + a.gross) else s), (s: int, a: Award) => (if (a.listNo == n) then (s + a.gross) else s), 0, ys, xs);
  }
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


lemma BatchesView(p: Prize)
  ensures alwaysBatchesWellFormed(p) == ((((!((|p.batches| > 0)) || p.rule.SponsorPicks?) && risingSources(allPicks(p))) && (p.lastPickSource == lastSource(allPicks(p)))) && !((exists b :: b in p.batches && !((((((((((((|ProofLib.Filter((o: Batch) => (o.batch <= b.batch), p.batches)| == b.batch) && (|ProofLib.Filter((o: Batch) => (o.batch == b.batch), p.batches)| == 1)) && (|b.entries| > 0)) && (|b.entries| <= maxPicksEntries)) && (b.total == totalOf(b.entries))) && (b.committedAt >= p.windowEnd)) && (b.committedAt < p.payoutDeadline)) && (b.committedAt <= p.now)) && (b.awarded >= 0)) && (b.awarded <= b.total)) && wellFormedList(b.entries))))))
{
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

lemma TotalNonneg(xs: seq<Entry>)
  requires forall e :: e in xs ==> e.gross > 0
  ensures totalOf(xs) >= 0
{
  forall i | 0 <= i < |xs|
    ensures xs[i].gross >= 0
  {
    assert xs[i] in xs;
  }
  SumFoldNonneg((s: int, e: Entry) => (s + e.gross), (e: Entry) => e.gross, 0, xs);
}

lemma RisingConcat(a: seq<Entry>, b: seq<Entry>)
  requires risingSources(a) && risingSources(b)
  requires |a| == 0 || |b| == 0 || a[|a| - 1].source < b[0].source
  ensures risingSources(a + b)
{
  RisingFoldSpec(0, a);
  RisingFoldSpec(0, b);
  RisingFoldSpec(0, a + b);
  var ab := a + b;
  if |a| == 0 {
    assert ab == b;
  } else if |b| == 0 {
    assert ab == a;
  } else {
    assert ab[0] == a[0];
    forall i, j | 0 <= i < j < |ab|
      ensures ab[i].source < ab[j].source
    {
      if j < |a| {
        assert ab[i] == a[i] && ab[j] == a[j];
      } else if i >= |a| {
        assert ab[i] == b[i - |a|] && ab[j] == b[j - |a|];
      } else {
        assert ab[i] == a[i] && ab[j] == b[j - |a|];
        if i < |a| - 1 {
          assert a[i].source < a[|a| - 1].source;
        }
        if j - |a| > 0 {
          assert b[0].source < b[j - |a|].source;
        }
      }
    }
  }
}

lemma RisingFirstPositive(xs: seq<Entry>)
  requires risingSources(xs) && |xs| > 0
  ensures xs[0].source > 0
  ensures forall i :: 0 <= i < |xs| ==> xs[i].source > 0
{
  RisingFoldSpec(0, xs);
  forall i | 0 <= i < |xs|
    ensures xs[i].source > 0
  {
    if i > 0 {
      assert xs[0].source < xs[i].source;
    }
  }
}

lemma LastSourceSpec(xs: seq<Entry>)
  ensures lastSource(xs) == (if |xs| == 0 then 0 else xs[|xs| - 1].source)
{
  if |xs| > 0 {
    assert xs == xs[..|xs| - 1] + [xs[|xs| - 1]];
    ProofLib.FoldLeftAppend((latest: int, e: Entry) => e.source, 0, xs[..|xs| - 1], xs[|xs| - 1]);
  }
}

lemma FirstStays(s: int, xs: seq<Entry>)
  requires s != 0
  ensures Std.Collections.Seq.FoldLeft((earliest: int, e: Entry) => (if (earliest == 0) then e.source else earliest), s, xs) == s
  decreases |xs|
{
  if |xs| > 0 {
    FirstStays(s, xs[1..]);
  }
}

lemma FirstSourceSpec(xs: seq<Entry>)
  requires |xs| > 0 && xs[0].source != 0
  ensures firstSource(xs) == xs[0].source
{
  FirstStays(xs[0].source, xs[1..]);
}

lemma BatchForIn(bs: seq<Batch>, k: int)
  ensures batchFor(bs, k) == noBatch || (batchFor(bs, k) in bs && batchFor(bs, k).batch == k)
{
  LastMatchIn((found: Batch, b: Batch) => (if (b.batch == k) then b else found), (b: Batch) => b.batch == k, noBatch, bs);
}

lemma BatchForAppend(bs: seq<Batch>, nb: Batch, k: int)
  requires nb.batch != k
  ensures batchFor(bs + [nb], k) == batchFor(bs, k)
{
  ProofLib.FoldLeftAppend((found: Batch, b: Batch) => (if (b.batch == k) then b else found), noBatch, bs, nb);
}

lemma BatchNumbers(p: Prize)
  requires alwaysBatchesWellFormed(p)
  ensures forall b :: b in p.batches ==> 1 <= b.batch <= |p.batches|
{
  BatchesView(p);
  forall b | b in p.batches
    ensures 1 <= b.batch <= |p.batches|
  {
    ProofLib.FilterMember((o: Batch) => (o.batch <= b.batch), p.batches, b);
  }
}

lemma BatchUnique(p: Prize, i: int, j: int)
  requires alwaysBatchesWellFormed(p)
  requires 0 <= i < |p.batches| && 0 <= j < |p.batches| && p.batches[i].batch == p.batches[j].batch
  ensures i == j
{
  BatchesView(p);
  var b := p.batches[i];
  assert b in p.batches;
  FilterOneIndex((o: Batch) => (o.batch == b.batch), p.batches, i, j);
}

lemma BatchForAt(p: Prize, i: int)
  requires alwaysBatchesWellFormed(p) && 0 <= i < |p.batches|
  ensures batchFor(p.batches, p.batches[i].batch) == p.batches[i]
{
  var k := p.batches[i].batch;
  forall j | i < j < |p.batches|
    ensures p.batches[j].batch != k
  {
    if p.batches[j].batch == k {
      BatchUnique(p, i, j);
    }
  }
  LastMatch((found: Batch, b: Batch) => (if (b.batch == k) then b else found), (b: Batch) => b.batch == k, noBatch, p.batches, i);
}

lemma SameBatches(before: Prize, after: Prize)
  requires alwaysBatchesWellFormed(before)
  requires after.batches == before.batches
  ensures forall b :: b in after.batches ==> batchFor(before.batches, b.batch) == b
  ensures after.split.released == before.split.released ==> stepReleaseAfterAYear(before, after) && stepFrozenReleaseOnlyAtLongStop(before, after)
{
  forall b | b in after.batches
    ensures batchFor(before.batches, b.batch) == b
  {
    var i :| 0 <= i < |before.batches| && before.batches[i] == b;
    BatchForAt(before, i);
  }
}

// The batch numbered `batch` is at one index k, and a map that changes only that batch leaves every other one as it was.
lemma BatchIndex(p: Prize, batch: int) returns (k: int)
  requires alwaysBatchesWellFormed(p)
  requires batch > 0 && batchFor(p.batches, batch).batch == batch
  ensures 0 <= k < |p.batches| && p.batches[k] == batchFor(p.batches, batch) && p.batches[k].batch == batch
  ensures forall i :: 0 <= i < |p.batches| && i != k ==> p.batches[i].batch != batch
{
  BatchForIn(p.batches, batch);
  assert batchFor(p.batches, batch) in p.batches;
  k :| 0 <= k < |p.batches| && p.batches[k] == batchFor(p.batches, batch);
  forall i | 0 <= i < |p.batches| && i != k
    ensures p.batches[i].batch != batch
  {
    if p.batches[i].batch == batch {
      BatchUnique(p, i, k);
    }
  }
}

lemma RemainderChangeOne(xs: seq<Batch>, ys: seq<Batch>, k: int)
  requires |xs| == |ys| && 0 <= k < |xs|
  requires forall j :: 0 <= j < |xs| && j != k ==> xs[j] == ys[j]
  ensures batchRemainder(ys) == batchRemainder(xs) + (if ys[k].released then 0 else ys[k].total - ys[k].awarded) - (if xs[k].released then 0 else xs[k].total - xs[k].awarded)
{
  SumFoldChangeOne((t: int, b: Batch) => (if b.released then t else ((t + b.total) - b.awarded)), (b: Batch) => (if b.released then 0 else b.total - b.awarded), 0, xs, ys, k);
}

lemma RemainderNonneg(xs: seq<Batch>)
  requires forall b :: b in xs ==> b.awarded <= b.total
  ensures batchRemainder(xs) >= 0
{
  forall i | 0 <= i < |xs|
    ensures (if xs[i].released then 0 else xs[i].total - xs[i].awarded) >= 0
  {
    assert xs[i] in xs;
  }
  SumFoldNonneg((t: int, b: Batch) => (if b.released then t else ((t + b.total) - b.awarded)), (b: Batch) => (if b.released then 0 else b.total - b.awarded), 0, xs);
}

lemma RemainderAtLeastOne(xs: seq<Batch>, k: int)
  requires forall b :: b in xs ==> b.awarded <= b.total
  requires 0 <= k < |xs|
  ensures batchRemainder(xs) >= (if xs[k].released then 0 else xs[k].total - xs[k].awarded)
{
  forall i | 0 <= i < |xs|
    ensures (if xs[i].released then 0 else xs[i].total - xs[i].awarded) >= 0
  {
    assert xs[i] in xs;
  }
  SumFoldAtLeastOne((t: int, b: Batch) => (if b.released then t else ((t + b.total) - b.awarded)), (b: Batch) => (if b.released then 0 else b.total - b.awarded), 0, xs, k);
}

lemma AwardListBound(p: Prize)
  requires alwaysBatchesWellFormed(p) && alwaysAwardsWellFormed(p)
  ensures forall a :: a in p.awards ==> 0 <= a.listNo <= |p.batches|
{
  BatchNumbers(p);
  forall a | a in p.awards
    ensures 0 <= a.listNo <= |p.batches|
  {
    if a.listNo != 0 {
      BatchForIn(p.batches, a.listNo);
    }
  }
}

lemma AwardedFromNone(awards: seq<Award>, k: int)
  requires forall a :: a in awards ==> a.listNo != k
  ensures awardedFrom(awards, k) == 0
{
  forall i | 0 <= i < |awards|
    ensures awards[i].listNo != k
  {
    assert awards[i] in awards;
  }
  LastMatchNoneInt((s: int, a: Award) => (if (a.listNo == k) then (s + a.gross) else s), (a: Award) => a.listNo == k, 0, awards);
}

lemma LastMatchNoneInt<T>(f: (int, T) -> int, p: T -> bool, init: int, xs: seq<T>)
  requires forall s, a :: !p(a) ==> f(s, a) == s
  requires forall j :: 0 <= j < |xs| ==> !p(xs[j])
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == init
  decreases |xs|
{
  if |xs| > 0 {
    LastMatchNoneInt(f, p, init, xs[1..]);
  }
}

lemma FilterAll<T>(p: T -> bool, xs: seq<T>)
  requires forall x :: x in xs ==> p(x)
  ensures |ProofLib.Filter(p, xs)| == |xs|
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(p, xs);
  } else {
    ProofLib.FilterCons(p, xs);
    assert forall x :: x in xs[1..] ==> x in xs;
    FilterAll(p, xs[1..]);
  }
}

lemma AppendAward(p: Prize, after: Prize, n: Award)
  requires alwaysAwardsWellFormed(p)
  requires after.awards == p.awards + [n]
  requires !n.paid && !n.reclaimed
  requires awardFor(p.awards, n.source).actor == 0
  ensures unpaidPrincipal(after.awards) == unpaidPrincipal(p.awards) + n.gross - n.fee
  ensures unpaidFees(after.awards) == unpaidFees(p.awards) + n.fee
  ensures forall k :: awardedFrom(after.awards, k) == awardedFrom(p.awards, k) + (if n.listNo == k then n.gross else 0)
  ensures stepReclaimAfterAYear(p, after) && stepReclaimedNeverPaid(p, after) && stepFrozenReclaimOnlyAtLongStop(p, after)
{
  ProofLib.FoldLeftAppend((s: int, a: Award) => (if (a.paid || a.reclaimed) then s else ((s + a.gross) - a.fee)), 0, p.awards, n);
  ProofLib.FoldLeftAppend((s: int, a: Award) => (if (a.paid || a.reclaimed) then s else (s + a.fee)), 0, p.awards, n);
  forall k
    ensures awardedFrom(after.awards, k) == awardedFrom(p.awards, k) + (if n.listNo == k then n.gross else 0)
  {
    ProofLib.FoldLeftAppend((s: int, a: Award) => (if (a.listNo == k) then (s + a.gross) else s), 0, p.awards, n);
  }
  AwardForFound(p.awards, n.source);
  assert !awardFor(p.awards, n.source).reclaimed;
  forall a | a in after.awards
    ensures !a.reclaimed || awardFor(p.awards, a.source).reclaimed
    ensures !awardFor(p.awards, a.source).reclaimed || (a.reclaimed && !a.paid)
  {
    if a in p.awards {
      var k :| 0 <= k < |p.awards| && p.awards[k] == a;
      AwardForAt(p, k);
    } else {
      assert a == n;
    }
  }
}

lemma AppendAwardWellFormed(p: Prize, after: Prize, n: Award)
  requires alwaysAwardsWellFormed(p)
  requires after.awards == p.awards + [n]
  requires awardFor(p.awards, n.source).actor == 0
  requires after.now == p.now && after.windowEnd == p.windowEnd
  requires after.split.committed == p.split.committed && after.split.committedAt == p.split.committedAt && after.split.entries == p.split.entries
  requires forall k :: batchFor(after.batches, k).batch == batchFor(p.batches, k).batch && batchFor(after.batches, k).committedAt == batchFor(p.batches, k).committedAt && batchFor(after.batches, k).entries == batchFor(p.batches, k).entries
  requires n.actor > 0 && n.gross > 0 && n.source > 0 && n.fee == settlement__money_ordinaryFee(n.gross)
  requires n.committedAt >= p.windowEnd && n.committedAt <= p.now && !(n.paid && n.reclaimed)
  requires if (n.listNo == 0) then ((p.split.committed && (n.committedAt == p.split.committedAt)) && (Entry(n.actor, n.gross, n.source) in p.split.entries)) else (((batchFor(p.batches, n.listNo).batch == n.listNo) && (n.committedAt == batchFor(p.batches, n.listNo).committedAt)) && (Entry(n.actor, n.gross, n.source) in batchFor(p.batches, n.listNo).entries))
  ensures alwaysAwardsWellFormed(after)
{
  AwardsView(p);
  AwardsView(after);
  forall i | 0 <= i < |p.awards|
    ensures p.awards[i].source != n.source
  {
    if p.awards[i].source == n.source {
      AwardForAt(p, i);
      assert p.awards[i] in p.awards;
    }
  }
  forall a | a in after.awards
    ensures |ProofLib.Filter((o: Award) => (o.source == a.source), after.awards)| == 1
  {
    ProofLib.FilterAppend((o: Award) => (o.source == a.source), p.awards, n);
    if a in p.awards {
      var i :| 0 <= i < |p.awards| && p.awards[i] == a;
      assert a.source != n.source;
    } else {
      assert a == n;
      ProofLib.FilterNone((o: Award) => (o.source == a.source), p.awards);
    }
  }
}

lemma CommitPicksFacts(p: Prize, batch: int, attested: bool, by_: string)
  requires inv(p) && canCommitPicks(p, batch, attested, by_)
  ensures alwaysNonnegative(commitPicks(p, batch, attested, by_))
  ensures alwaysListsReserved(commitPicks(p, batch, attested, by_))
  ensures alwaysBatchesWellFormed(commitPicks(p, batch, attested, by_))
  ensures alwaysAwardedMatchesAwards(commitPicks(p, batch, attested, by_))
  ensures alwaysAwardsWellFormed(commitPicks(p, batch, attested, by_))
  ensures stepReleaseAfterAYear(p, commitPicks(p, batch, attested, by_))
  ensures stepFrozenReleaseOnlyAtLongStop(p, commitPicks(p, batch, attested, by_))
{
  var after := commitPicks(p, batch, attested, by_);
  var i := StagedByAt(p, by_);
  var entries := stagedBy(p, by_);
  var nb := Batch(batch, entries, totalOf(entries), p.now, 0, false);
  assert after.batches == p.batches + [nb];
  assert wellFormedList(entries);
  assert forall e :: e in entries ==> e.gross > 0;
  TotalNonneg(entries);
  ProofLib.FoldLeftAppend((t: int, b: Batch) => (if b.released then t else ((t + b.total) - b.awarded)), 0, p.batches, nb);
  ProofLib.FoldLeftAppend((acc: seq<Entry>, b: Batch) => (acc + b.entries), [], p.batches, nb);
  assert allPicks(after) == allPicks(p) + entries;
  BatchNumbers(p);
  RisingFirstPositive(entries);
  FirstSourceSpec(entries);
  LastSourceSpec(entries);
  LastSourceSpec(allPicks(p));
  LastSourceSpec(allPicks(after));
  RisingConcat(allPicks(p), entries);
  BatchesView(p);
  BatchesView(after);
  forall b | b in after.batches
    ensures |ProofLib.Filter((o: Batch) => (o.batch <= b.batch), after.batches)| == b.batch
    ensures |ProofLib.Filter((o: Batch) => (o.batch == b.batch), after.batches)| == 1
  {
    ProofLib.FilterAppend((o: Batch) => (o.batch <= b.batch), p.batches, nb);
    ProofLib.FilterAppend((o: Batch) => (o.batch == b.batch), p.batches, nb);
    if b == nb {
      FilterAll((o: Batch) => (o.batch <= b.batch), p.batches);
      ProofLib.FilterNone((o: Batch) => (o.batch == b.batch), p.batches);
    } else {
      assert b in p.batches;
    }
  }
  forall b | b in after.batches
    ensures b.released ==> batchFor(p.batches, b.batch).released
  {
    if b != nb {
      var j :| 0 <= j < |p.batches| && p.batches[j] == b;
      BatchForAt(p, j);
    }
  }
  AwardListBound(p);
  AwardedFromNone(p.awards, batch);
  forall a | a in after.awards
    ensures batchFor(after.batches, a.listNo) == batchFor(p.batches, a.listNo)
  {
    BatchForAppend(p.batches, nb, a.listNo);
  }
  AwardsView(p);
  AwardsView(after);
}

lemma BatchForPointwise(xs: seq<Batch>, ys: seq<Batch>, k: int, ix: Batch, iy: Batch)
  requires |xs| == |ys|
  requires forall i :: 0 <= i < |xs| ==> ys[i].batch == xs[i].batch && ys[i].committedAt == xs[i].committedAt && ys[i].entries == xs[i].entries
  requires ix.batch == iy.batch && ix.committedAt == iy.committedAt && ix.entries == iy.entries
  ensures var rx := Std.Collections.Seq.FoldLeft((found: Batch, b: Batch) => (if (b.batch == k) then b else found), ix, xs);
    var ry := Std.Collections.Seq.FoldLeft((found: Batch, b: Batch) => (if (b.batch == k) then b else found), iy, ys);
    rx.batch == ry.batch && rx.committedAt == ry.committedAt && rx.entries == ry.entries
  decreases |xs|
{
  if |xs| > 0 {
    var f := (found: Batch, b: Batch) => (if (b.batch == k) then b else found);
    forall i | 0 <= i < |xs[1..]|
      ensures ys[1..][i].batch == xs[1..][i].batch && ys[1..][i].committedAt == xs[1..][i].committedAt && ys[1..][i].entries == xs[1..][i].entries
    {
      assert xs[1..][i] == xs[i + 1] && ys[1..][i] == ys[i + 1];
    }
    BatchForPointwise(xs[1..], ys[1..], k, f(ix, xs[0]), f(iy, ys[0]));
  }
}

lemma CommitSplitAwardFacts(p: Prize, entry: Entry)
  requires inv(p) && canCommitSplitAward(p, entry)
  ensures alwaysAwardsWellFormed(commitSplitAward(p, entry))
  ensures alwaysReservedMatchesAwards(commitSplitAward(p, entry))
  ensures alwaysAwardedMatchesAwards(commitSplitAward(p, entry))
  ensures stepReclaimAfterAYear(p, commitSplitAward(p, entry))
  ensures stepReclaimedNeverPaid(p, commitSplitAward(p, entry))
  ensures stepFrozenReclaimOnlyAtLongStop(p, commitSplitAward(p, entry))
{
  var after := commitSplitAward(p, entry);
  var n := Award(entry.source, entry.actor, entry.gross, settlement__money_ordinaryFee(entry.gross), 0, p.split.committedAt, false, false);
  assert after.awards == p.awards + [n];
  AppendAward(p, after, n);
  BatchNumbers(p);
  if p.split.round == 0 {
    assert p.split == noSplit;
  }
  assert wellFormedList(p.split.entries);
  var j :| 0 <= j < |p.split.entries| && p.split.entries[j] == entry;
  RisingFirstPositive(p.split.entries);
  FeeWithinGross(entry.gross);
  AwardForFound(p.awards, entry.source);
  AppendAwardWellFormed(p, after, n);
}

// A map over the batches that keeps each batch's number, entries, total and commit time, and keeps every award count
// within its total, keeps the batches well formed and every batch found where it was.
lemma MappedBatchesWellFormed(p: Prize, after: Prize)
  requires alwaysBatchesWellFormed(p)
  requires |after.batches| == |p.batches|
  requires forall i :: 0 <= i < |p.batches| ==> after.batches[i].batch == p.batches[i].batch && after.batches[i].entries == p.batches[i].entries && after.batches[i].total == p.batches[i].total && after.batches[i].committedAt == p.batches[i].committedAt && 0 <= after.batches[i].awarded <= after.batches[i].total
  requires after.rule == p.rule && after.lastPickSource == p.lastPickSource && after.now == p.now && after.windowEnd == p.windowEnd && after.payoutDeadline == p.payoutDeadline
  ensures alwaysBatchesWellFormed(after)
  ensures forall k :: batchFor(after.batches, k).batch == batchFor(p.batches, k).batch && batchFor(after.batches, k).committedAt == batchFor(p.batches, k).committedAt && batchFor(after.batches, k).entries == batchFor(p.batches, k).entries
{
  var xs := p.batches;
  var ys := after.batches;
  forall k
    ensures batchFor(ys, k).batch == batchFor(xs, k).batch && batchFor(ys, k).committedAt == batchFor(xs, k).committedAt && batchFor(ys, k).entries == batchFor(xs, k).entries
  {
    BatchForPointwise(xs, ys, k, noBatch, noBatch);
  }
  ProofLib.FoldLeftPointwise((acc: seq<Entry>, b: Batch) => (acc + b.entries), (acc: seq<Entry>, b: Batch) => (acc + b.entries), [], ys, xs);
  assert allPicks(after) == allPicks(p);
  BatchesView(p);
  BatchesView(after);
  forall b | b in ys
    ensures |ProofLib.Filter((o: Batch) => (o.batch <= b.batch), ys)| == b.batch
    ensures |ProofLib.Filter((o: Batch) => (o.batch == b.batch), ys)| == 1
    ensures |b.entries| > 0 && |b.entries| <= maxPicksEntries && b.total == totalOf(b.entries) && b.committedAt >= after.windowEnd && b.committedAt < after.payoutDeadline && b.committedAt <= after.now && b.awarded >= 0 && b.awarded <= b.total && wellFormedList(b.entries)
  {
    var k :| 0 <= k < |ys| && ys[k] == b;
    var x := xs[k];
    assert x in xs;
    ProofLib.FilterLengthPointwise((o: Batch) => (o.batch <= b.batch), (o: Batch) => (o.batch <= x.batch), ys, xs);
    ProofLib.FilterLengthPointwise((o: Batch) => (o.batch == b.batch), (o: Batch) => (o.batch == x.batch), ys, xs);
  }
}

lemma SplitRemainderNonneg(p: Prize)
  requires alwaysSplitWellFormed(p)
  ensures splitRemainder(p.split) >= 0
{
  if p.split.round == 0 {
    assert p.split == noSplit;
  }
}

lemma CommitPickAwardFacts(p: Prize, batch: int, entry: Entry)
  requires inv(p) && canCommitPickAward(p, batch, entry)
  ensures alwaysReservedMatchesAwards(commitPickAward(p, batch, entry))
  ensures alwaysAwardedMatchesAwards(commitPickAward(p, batch, entry))
  ensures stepReclaimAfterAYear(p, commitPickAward(p, batch, entry))
  ensures stepReclaimedNeverPaid(p, commitPickAward(p, batch, entry))
  ensures stepFrozenReclaimOnlyAtLongStop(p, commitPickAward(p, batch, entry))
  ensures |commitPickAward(p, batch, entry).batches| == |p.batches|
  ensures alwaysBatchesWellFormed(commitPickAward(p, batch, entry))
  ensures alwaysAwardsWellFormed(commitPickAward(p, batch, entry))
  ensures alwaysListsReserved(commitPickAward(p, batch, entry))
  ensures commitPickAward(p, batch, entry).reservedLists >= 0
  ensures stepReleaseAfterAYear(p, commitPickAward(p, batch, entry))
  ensures stepFrozenReleaseOnlyAtLongStop(p, commitPickAward(p, batch, entry))
{
  var after := commitPickAward(p, batch, entry);
  var bf := batchFor(p.batches, batch);
  var n := Award(entry.source, entry.actor, entry.gross, settlement__money_ordinaryFee(entry.gross), batch, bf.committedAt, false, false);
  assert after.awards == p.awards + [n];
  AppendAward(p, after, n);
  var g := (x: Batch) => (if (x.batch == batch) then x.(awarded := (x.awarded + entry.gross)) else x);
  MapFoldSpec((acc: seq<Batch>, x: Batch) => (acc + [(if (x.batch == batch) then x.(awarded := (x.awarded + entry.gross)) else x)]), g, [], p.batches);
  var xs := p.batches;
  var ys := after.batches;
  assert |ys| == |xs|;
  var k := BatchIndex(p, batch);
  assert forall i :: 0 <= i < |xs| ==> ys[i] == g(xs[i]);
  assert forall i :: 0 <= i < |xs| && i != k ==> ys[i] == xs[i];
  assert ys[k] == xs[k].(awarded := xs[k].awarded + entry.gross);
  BatchesView(p);
  assert xs[k] in xs;
  forall i | 0 <= i < |xs|
    ensures 0 <= ys[i].awarded <= ys[i].total
  {
    assert xs[i] in xs;
  }
  MappedBatchesWellFormed(p, after);
  forall b | b in ys
    ensures b.awarded == awardedFrom(after.awards, b.batch)
    ensures batchFor(xs, b.batch).released == b.released
    ensures b.awarded <= b.total
  {
    var i :| 0 <= i < |ys| && ys[i] == b;
    assert xs[i] in xs;
    BatchForAt(p, i);
  }
  RemainderChangeOne(xs, ys, k);
  RemainderNonneg(ys);
  SplitRemainderNonneg(p);
  assert wellFormedList(bf.entries);
  var j :| 0 <= j < |bf.entries| && bf.entries[j] == entry;
  RisingFirstPositive(bf.entries);
  FeeWithinGross(entry.gross);
  AwardForFound(p.awards, entry.source);
  AppendAwardWellFormed(p, after, n);
}

lemma ReleasePicksFacts(p: Prize, batch: int, by_: string)
  requires inv(p) && canReleaseUncommittedPicks(p, batch, by_)
  ensures alwaysAwardedMatchesAwards(releaseUncommittedPicks(p, batch, by_))
  ensures alwaysAwardsWellFormed(releaseUncommittedPicks(p, batch, by_))
  ensures alwaysBatchesWellFormed(releaseUncommittedPicks(p, batch, by_))
  ensures |releaseUncommittedPicks(p, batch, by_).batches| == |p.batches|
  ensures alwaysListsReserved(releaseUncommittedPicks(p, batch, by_))
  ensures releaseUncommittedPicks(p, batch, by_).reservedLists >= 0 && releaseUncommittedPicks(p, batch, by_).free >= 0
  ensures stepReleaseAfterAYear(p, releaseUncommittedPicks(p, batch, by_))
  ensures stepFrozenReleaseOnlyAtLongStop(p, releaseUncommittedPicks(p, batch, by_))
{
  var after := releaseUncommittedPicks(p, batch, by_);
  var g := (x: Batch) => (if (x.batch == batch) then x.(released := true) else x);
  MapFoldSpec((acc: seq<Batch>, x: Batch) => (acc + [(if (x.batch == batch) then x.(released := true) else x)]), g, [], p.batches);
  var xs := p.batches;
  var ys := after.batches;
  assert |ys| == |xs|;
  var k := BatchIndex(p, batch);
  assert forall i :: 0 <= i < |xs| ==> ys[i] == g(xs[i]);
  assert forall i :: 0 <= i < |xs| && i != k ==> ys[i] == xs[i];
  assert ys[k] == xs[k].(released := true);
  BatchesView(p);
  assert xs[k] in xs;
  forall i | 0 <= i < |xs|
    ensures 0 <= ys[i].awarded <= ys[i].total
  {
    assert xs[i] in xs;
  }
  MappedBatchesWellFormed(p, after);
  forall b | b in ys
    ensures b.awarded == awardedFrom(after.awards, b.batch)
    ensures b.awarded <= b.total
    ensures (b.released && !batchFor(xs, b.batch).released) ==> b == ys[k]
  {
    var i :| 0 <= i < |ys| && ys[i] == b;
    assert xs[i] in xs;
    BatchForAt(p, i);
  }
  RemainderChangeOne(xs, ys, k);
  RemainderNonneg(ys);
  SplitRemainderNonneg(p);
  AwardsView(p);
  AwardsView(after);
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  hide *;
  reveal inv;
  InitialIs();
  Initial_alwaysConfigWellFormed();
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
  Initial_alwaysListsReserved();
  Initial_alwaysNonnegative();
  Initial_alwaysStagingWellFormed();
  Initial_alwaysSplitWellFormed();
  Initial_alwaysProposalCommittableBeforeBackstop();
  Initial_alwaysPendingSplitFits();
  Initial_alwaysOneObjection();
  Initial_alwaysBatchesWellFormed();
  Initial_alwaysAwardsWellFormed();
  Initial_alwaysAwardedMatchesAwards();
  Initial_alwaysBindingsWellFormed();
}

lemma tick_ensures(p: Prize, timestamp: int)
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysConfigWellFormed(tick(p, timestamp)))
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
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysListsReserved(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysNonnegative(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysStagingWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysSplitWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysProposalCommittableBeforeBackstop(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysPendingSplitFits(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysOneObjection(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysBatchesWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysAwardsWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysAwardedMatchesAwards(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> alwaysBindingsWellFormed(tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepConfigOnlyByUpgradeAuthority(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepUpgradeAuthorityNeverReturns(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepTermsFixed(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepIdentityChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepSplitSignerChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepRegistrarChangesOnlyAfterNotice(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepUnfrozenOnlyWithNoRotationPending(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepDepositsCloseAtWindowEnd(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepVoidOnlyByFrozenRegistrar(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepSplitCommitsAfterReview(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepPicksBeforePayoutDeadline(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepAwardsOnlyFromCommittedLists(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReleaseAfterAYear(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepFrozenReleaseOnlyAtLongStop(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepNoCancelWhileLocked(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReplacementWaits(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepEveryCancelCounts(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepVoidedBindingPaysNothing(p, "tick", tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepPaidToPayableBinding(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepFrozenStopsAwardsBindingsAndPayments(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepNoWithdrawalWhileLocked(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReclaimAfterAYear(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepFrozenReclaimOnlyAtLongStop(p, tick(p, timestamp)))
  ensures (inv(p) ==> canTick(p, timestamp) ==> stepReclaimedNeverPaid(p, tick(p, timestamp)))
{
  if inv(p) && canTick(p, timestamp) {
    var after := tick(p, timestamp);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma removeUpgradeAuthority_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysConfigWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysClockStarted(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysKeysSeparate(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysRotationNoticed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysPrizeIdsPerOwner(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysPrizeWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysUncreatedEmpty(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysConserved(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysBalanceCovers(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysFeesAccounted(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysReservedMatchesAwards(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysListsReserved(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysNonnegative(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysStagingWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysSplitWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysProposalCommittableBeforeBackstop(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysPendingSplitFits(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysOneObjection(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysBatchesWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysAwardsWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysAwardedMatchesAwards(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> alwaysBindingsWellFormed(removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepTermsFixed(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepDepositsCloseAtWindowEnd(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepSplitCommitsAfterReview(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepPicksBeforePayoutDeadline(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "removeUpgradeAuthority", removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepReleaseAfterAYear(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepNoCancelWhileLocked(p, "removeUpgradeAuthority", removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepReplacementWaits(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepEveryCancelCounts(p, "removeUpgradeAuthority", removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepVoidedBindingPaysNothing(p, "removeUpgradeAuthority", removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepPaidToPayableBinding(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepNoWithdrawalWhileLocked(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepReclaimAfterAYear(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, removeUpgradeAuthority(p, by_)))
  ensures (inv(p) ==> canRemoveUpgradeAuthority(p, by_) ==> stepReclaimedNeverPaid(p, removeUpgradeAuthority(p, by_)))
{
  if inv(p) && canRemoveUpgradeAuthority(p, by_) {
    var after := removeUpgradeAuthority(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma setAllowedMint_ensures(p: Prize, mint: string, allowed: bool, admitted: bool, by_: string)
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysConfigWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysClockStarted(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysKeysSeparate(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysRotationNoticed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysPrizeIdsPerOwner(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysPrizeWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysUncreatedEmpty(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysConserved(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysBalanceCovers(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysFeesAccounted(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysReservedMatchesAwards(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysListsReserved(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysNonnegative(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysStagingWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysSplitWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysProposalCommittableBeforeBackstop(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysPendingSplitFits(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysOneObjection(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysBatchesWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysAwardsWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysAwardedMatchesAwards(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> alwaysBindingsWellFormed(setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepConfigOnlyByUpgradeAuthority(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepUpgradeAuthorityNeverReturns(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepTermsFixed(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepIdentityChangesOnlyAfterNotice(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepDepositsCloseAtWindowEnd(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepVoidOnlyByFrozenRegistrar(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepSplitCommitsAfterReview(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepPicksBeforePayoutDeadline(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepAwardsOnlyFromCommittedLists(p, "setAllowedMint", setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepReleaseAfterAYear(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepNoCancelWhileLocked(p, "setAllowedMint", setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepReplacementWaits(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepEveryCancelCounts(p, "setAllowedMint", setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepVoidedBindingPaysNothing(p, "setAllowedMint", setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepPaidToPayableBinding(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepNoWithdrawalWhileLocked(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepReclaimAfterAYear(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, setAllowedMint(p, mint, allowed, admitted, by_)))
  ensures (inv(p) ==> canSetAllowedMint(p, mint, allowed, admitted, by_) ==> stepReclaimedNeverPaid(p, setAllowedMint(p, mint, allowed, admitted, by_)))
{
  if inv(p) && canSetAllowedMint(p, mint, allowed, admitted, by_) {
    var after := setAllowedMint(p, mint, allowed, admitted, by_);
    if allowed {
      ProofLib.FilterMember((set_x: string) => !((set_x in p.allowedMints)), [mint], "");
    } else {
      ProofLib.FilterMember((set_x: string) => !((set_x in [mint])), p.allowedMints, "");
    }
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeIdentityAuthority_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysConfigWellFormed(proposeIdentityAuthority(p, successor, by_)))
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
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysListsReserved(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysNonnegative(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysStagingWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysSplitWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysPendingSplitFits(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysOneObjection(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysBatchesWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysAwardsWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysAwardedMatchesAwards(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> alwaysBindingsWellFormed(proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepConfigOnlyByUpgradeAuthority(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepUpgradeAuthorityNeverReturns(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepTermsFixed(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepAwardsOnlyFromCommittedLists(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReleaseAfterAYear(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReplacementWaits(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepEveryCancelCounts(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeIdentityAuthority", proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, proposeIdentityAuthority(p, successor, by_)))
  ensures (inv(p) ==> canProposeIdentityAuthority(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeIdentityAuthority(p, successor, by_)))
{
  if inv(p) && canProposeIdentityAuthority(p, successor, by_) {
    var after := proposeIdentityAuthority(p, successor, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelIdentityRotation_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysConfigWellFormed(cancelIdentityRotation(p, by_)))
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
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysListsReserved(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysNonnegative(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysStagingWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysSplitWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysPendingSplitFits(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysOneObjection(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysBatchesWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysAwardsWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysAwardedMatchesAwards(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> alwaysBindingsWellFormed(cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepTermsFixed(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepSplitCommitsAfterReview(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepPicksBeforePayoutDeadline(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReleaseAfterAYear(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepNoCancelWhileLocked(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReplacementWaits(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepEveryCancelCounts(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelIdentityRotation", cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepPaidToPayableBinding(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReclaimAfterAYear(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, cancelIdentityRotation(p, by_)))
  ensures (inv(p) ==> canCancelIdentityRotation(p, by_) ==> stepReclaimedNeverPaid(p, cancelIdentityRotation(p, by_)))
{
  if inv(p) && canCancelIdentityRotation(p, by_) {
    var after := cancelIdentityRotation(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma executeIdentityRotation_ensures(p: Prize)
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysConfigWellFormed(executeIdentityRotation(p)))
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
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysListsReserved(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysNonnegative(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysStagingWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysSplitWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysProposalCommittableBeforeBackstop(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysPendingSplitFits(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysOneObjection(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysBatchesWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysAwardsWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysAwardedMatchesAwards(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> alwaysBindingsWellFormed(executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepConfigOnlyByUpgradeAuthority(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepUpgradeAuthorityNeverReturns(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepTermsFixed(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepIdentityChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepRegistrarChangesOnlyAfterNotice(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepDepositsCloseAtWindowEnd(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepVoidOnlyByFrozenRegistrar(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepSplitCommitsAfterReview(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepPicksBeforePayoutDeadline(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepAwardsOnlyFromCommittedLists(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReleaseAfterAYear(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepFrozenReleaseOnlyAtLongStop(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepNoCancelWhileLocked(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReplacementWaits(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepEveryCancelCounts(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepVoidedBindingPaysNothing(p, "executeIdentityRotation", executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepPaidToPayableBinding(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepNoWithdrawalWhileLocked(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReclaimAfterAYear(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepFrozenReclaimOnlyAtLongStop(p, executeIdentityRotation(p)))
  ensures (inv(p) ==> canExecuteIdentityRotation(p) ==> stepReclaimedNeverPaid(p, executeIdentityRotation(p)))
{
  if inv(p) && canExecuteIdentityRotation(p) {
    var after := executeIdentityRotation(p);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeSplitSigner_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysConfigWellFormed(proposeSplitSigner(p, successor, by_)))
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
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysListsReserved(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysNonnegative(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysStagingWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysSplitWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysPendingSplitFits(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysOneObjection(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysBatchesWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysAwardsWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysAwardedMatchesAwards(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> alwaysBindingsWellFormed(proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepConfigOnlyByUpgradeAuthority(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepUpgradeAuthorityNeverReturns(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepTermsFixed(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepAwardsOnlyFromCommittedLists(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReleaseAfterAYear(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReplacementWaits(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepEveryCancelCounts(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeSplitSigner", proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, proposeSplitSigner(p, successor, by_)))
  ensures (inv(p) ==> canProposeSplitSigner(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeSplitSigner(p, successor, by_)))
{
  if inv(p) && canProposeSplitSigner(p, successor, by_) {
    var after := proposeSplitSigner(p, successor, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelSplitSignerRotation_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysConfigWellFormed(cancelSplitSignerRotation(p, by_)))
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
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysListsReserved(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysNonnegative(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysStagingWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysSplitWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysPendingSplitFits(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysOneObjection(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysBatchesWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysAwardsWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysAwardedMatchesAwards(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> alwaysBindingsWellFormed(cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepTermsFixed(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepSplitCommitsAfterReview(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepPicksBeforePayoutDeadline(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReleaseAfterAYear(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepNoCancelWhileLocked(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReplacementWaits(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepEveryCancelCounts(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelSplitSignerRotation", cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepPaidToPayableBinding(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReclaimAfterAYear(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, cancelSplitSignerRotation(p, by_)))
  ensures (inv(p) ==> canCancelSplitSignerRotation(p, by_) ==> stepReclaimedNeverPaid(p, cancelSplitSignerRotation(p, by_)))
{
  if inv(p) && canCancelSplitSignerRotation(p, by_) {
    var after := cancelSplitSignerRotation(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma executeSplitSignerRotation_ensures(p: Prize)
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysConfigWellFormed(executeSplitSignerRotation(p)))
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
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysListsReserved(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysNonnegative(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysStagingWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysSplitWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysProposalCommittableBeforeBackstop(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysPendingSplitFits(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysOneObjection(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysBatchesWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysAwardsWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysAwardedMatchesAwards(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> alwaysBindingsWellFormed(executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepConfigOnlyByUpgradeAuthority(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepUpgradeAuthorityNeverReturns(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepTermsFixed(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepIdentityChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepRegistrarChangesOnlyAfterNotice(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepDepositsCloseAtWindowEnd(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepVoidOnlyByFrozenRegistrar(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepSplitCommitsAfterReview(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepPicksBeforePayoutDeadline(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepAwardsOnlyFromCommittedLists(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReleaseAfterAYear(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepFrozenReleaseOnlyAtLongStop(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepNoCancelWhileLocked(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReplacementWaits(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepEveryCancelCounts(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepVoidedBindingPaysNothing(p, "executeSplitSignerRotation", executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepPaidToPayableBinding(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepNoWithdrawalWhileLocked(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReclaimAfterAYear(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepFrozenReclaimOnlyAtLongStop(p, executeSplitSignerRotation(p)))
  ensures (inv(p) ==> canExecuteSplitSignerRotation(p) ==> stepReclaimedNeverPaid(p, executeSplitSignerRotation(p)))
{
  if inv(p) && canExecuteSplitSignerRotation(p) {
    var after := executeSplitSignerRotation(p);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma proposeRegistrar_ensures(p: Prize, successor: string, by_: string)
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysConfigWellFormed(proposeRegistrar(p, successor, by_)))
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
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysListsReserved(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysNonnegative(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysStagingWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysSplitWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysPendingSplitFits(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysOneObjection(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysBatchesWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysAwardsWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysAwardedMatchesAwards(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> alwaysBindingsWellFormed(proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepConfigOnlyByUpgradeAuthority(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepUpgradeAuthorityNeverReturns(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepTermsFixed(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepSplitCommitsAfterReview(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepPicksBeforePayoutDeadline(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepAwardsOnlyFromCommittedLists(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReleaseAfterAYear(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepNoCancelWhileLocked(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReplacementWaits(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepEveryCancelCounts(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepVoidedBindingPaysNothing(p, "proposeRegistrar", proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepPaidToPayableBinding(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepNoWithdrawalWhileLocked(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReclaimAfterAYear(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, proposeRegistrar(p, successor, by_)))
  ensures (inv(p) ==> canProposeRegistrar(p, successor, by_) ==> stepReclaimedNeverPaid(p, proposeRegistrar(p, successor, by_)))
{
  if inv(p) && canProposeRegistrar(p, successor, by_) {
    var after := proposeRegistrar(p, successor, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma cancelRegistrarTransfer_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysConfigWellFormed(cancelRegistrarTransfer(p, by_)))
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
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysListsReserved(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysNonnegative(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysStagingWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysSplitWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysPendingSplitFits(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysOneObjection(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysBatchesWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysAwardsWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysAwardedMatchesAwards(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> alwaysBindingsWellFormed(cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepTermsFixed(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepSplitCommitsAfterReview(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepPicksBeforePayoutDeadline(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReleaseAfterAYear(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepNoCancelWhileLocked(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReplacementWaits(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepEveryCancelCounts(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepVoidedBindingPaysNothing(p, "cancelRegistrarTransfer", cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepPaidToPayableBinding(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepNoWithdrawalWhileLocked(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReclaimAfterAYear(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, cancelRegistrarTransfer(p, by_)))
  ensures (inv(p) ==> canCancelRegistrarTransfer(p, by_) ==> stepReclaimedNeverPaid(p, cancelRegistrarTransfer(p, by_)))
{
  if inv(p) && canCancelRegistrarTransfer(p, by_) {
    var after := cancelRegistrarTransfer(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma acceptRegistrar_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysConfigWellFormed(acceptRegistrar(p, by_)))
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
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysListsReserved(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysNonnegative(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysStagingWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysSplitWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysProposalCommittableBeforeBackstop(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysPendingSplitFits(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysOneObjection(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysBatchesWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysAwardsWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysAwardedMatchesAwards(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> alwaysBindingsWellFormed(acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepTermsFixed(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepDepositsCloseAtWindowEnd(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepSplitCommitsAfterReview(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepPicksBeforePayoutDeadline(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReleaseAfterAYear(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepNoCancelWhileLocked(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReplacementWaits(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepEveryCancelCounts(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepVoidedBindingPaysNothing(p, "acceptRegistrar", acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepPaidToPayableBinding(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepNoWithdrawalWhileLocked(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReclaimAfterAYear(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, acceptRegistrar(p, by_)))
  ensures (inv(p) ==> canAcceptRegistrar(p, by_) ==> stepReclaimedNeverPaid(p, acceptRegistrar(p, by_)))
{
  if inv(p) && canAcceptRegistrar(p, by_) {
    var after := acceptRegistrar(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma freeze_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysConfigWellFormed(freeze(p, by_)))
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
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysListsReserved(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysNonnegative(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysStagingWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysSplitWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysProposalCommittableBeforeBackstop(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysPendingSplitFits(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysOneObjection(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysBatchesWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysAwardsWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysAwardedMatchesAwards(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> alwaysBindingsWellFormed(freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepTermsFixed(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepDepositsCloseAtWindowEnd(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepSplitCommitsAfterReview(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepPicksBeforePayoutDeadline(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReleaseAfterAYear(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepNoCancelWhileLocked(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReplacementWaits(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepEveryCancelCounts(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepVoidedBindingPaysNothing(p, "freeze", freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepPaidToPayableBinding(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepNoWithdrawalWhileLocked(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReclaimAfterAYear(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, freeze(p, by_)))
  ensures (inv(p) ==> canFreeze(p, by_) ==> stepReclaimedNeverPaid(p, freeze(p, by_)))
{
  if inv(p) && canFreeze(p, by_) {
    var after := freeze(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma unfreeze_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysConfigWellFormed(unfreeze(p, by_)))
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
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysListsReserved(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysNonnegative(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysStagingWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysSplitWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysProposalCommittableBeforeBackstop(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysPendingSplitFits(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysOneObjection(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysBatchesWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysAwardsWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysAwardedMatchesAwards(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> alwaysBindingsWellFormed(unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepTermsFixed(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepDepositsCloseAtWindowEnd(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepSplitCommitsAfterReview(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepPicksBeforePayoutDeadline(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReleaseAfterAYear(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepNoCancelWhileLocked(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReplacementWaits(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepEveryCancelCounts(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepVoidedBindingPaysNothing(p, "unfreeze", unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepPaidToPayableBinding(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepNoWithdrawalWhileLocked(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReclaimAfterAYear(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, unfreeze(p, by_)))
  ensures (inv(p) ==> canUnfreeze(p, by_) ==> stepReclaimedNeverPaid(p, unfreeze(p, by_)))
{
  if inv(p) && canUnfreeze(p, by_) {
    var after := unfreeze(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma deposit_ensures(p: Prize, amount: int, transferExact: bool)
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysConfigWellFormed(deposit(p, amount, transferExact)))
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
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysListsReserved(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysNonnegative(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysStagingWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysSplitWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysProposalCommittableBeforeBackstop(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysPendingSplitFits(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysOneObjection(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysBatchesWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysAwardsWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysAwardedMatchesAwards(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> alwaysBindingsWellFormed(deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepConfigOnlyByUpgradeAuthority(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepUpgradeAuthorityNeverReturns(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepTermsFixed(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepIdentityChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepSplitSignerChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepRegistrarChangesOnlyAfterNotice(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepUnfrozenOnlyWithNoRotationPending(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepDepositsCloseAtWindowEnd(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepVoidOnlyByFrozenRegistrar(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepSplitCommitsAfterReview(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepPicksBeforePayoutDeadline(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepAwardsOnlyFromCommittedLists(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReleaseAfterAYear(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepFrozenReleaseOnlyAtLongStop(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepNoCancelWhileLocked(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReplacementWaits(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepEveryCancelCounts(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepVoidedBindingPaysNothing(p, "deposit", deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepPaidToPayableBinding(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepFrozenStopsAwardsBindingsAndPayments(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepNoWithdrawalWhileLocked(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReclaimAfterAYear(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepFrozenReclaimOnlyAtLongStop(p, deposit(p, amount, transferExact)))
  ensures (inv(p) ==> canDeposit(p, amount, transferExact) ==> stepReclaimedNeverPaid(p, deposit(p, amount, transferExact)))
{
  if inv(p) && canDeposit(p, amount, transferExact) {
    var after := deposit(p, amount, transferExact);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma transferIn_ensures(p: Prize, amount: int)
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysConfigWellFormed(transferIn(p, amount)))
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
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysListsReserved(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysNonnegative(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysStagingWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysSplitWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysProposalCommittableBeforeBackstop(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysPendingSplitFits(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysOneObjection(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysBatchesWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysAwardsWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysAwardedMatchesAwards(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> alwaysBindingsWellFormed(transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepConfigOnlyByUpgradeAuthority(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepUpgradeAuthorityNeverReturns(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepTermsFixed(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepIdentityChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepSplitSignerChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepRegistrarChangesOnlyAfterNotice(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepUnfrozenOnlyWithNoRotationPending(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepDepositsCloseAtWindowEnd(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepVoidOnlyByFrozenRegistrar(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepSplitCommitsAfterReview(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepPicksBeforePayoutDeadline(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepAwardsOnlyFromCommittedLists(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReleaseAfterAYear(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepFrozenReleaseOnlyAtLongStop(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepNoCancelWhileLocked(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReplacementWaits(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepEveryCancelCounts(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepVoidedBindingPaysNothing(p, "transferIn", transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepPaidToPayableBinding(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepFrozenStopsAwardsBindingsAndPayments(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepNoWithdrawalWhileLocked(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReclaimAfterAYear(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepFrozenReclaimOnlyAtLongStop(p, transferIn(p, amount)))
  ensures (inv(p) ==> canTransferIn(p, amount) ==> stepReclaimedNeverPaid(p, transferIn(p, amount)))
{
  if inv(p) && canTransferIn(p, amount) {
    var after := transferIn(p, amount);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma claimFees_ensures(p: Prize, recipient: string)
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysConfigWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysClockStarted(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysKeysSeparate(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysRotationNoticed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysPrizeIdsPerOwner(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysPrizeWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysUncreatedEmpty(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysConserved(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysBalanceCovers(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysFeesAccounted(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysReservedMatchesAwards(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysListsReserved(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysNonnegative(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysStagingWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysSplitWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysProposalCommittableBeforeBackstop(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysPendingSplitFits(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysOneObjection(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysBatchesWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysAwardsWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysAwardedMatchesAwards(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> alwaysBindingsWellFormed(claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepConfigOnlyByUpgradeAuthority(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepUpgradeAuthorityNeverReturns(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepTermsFixed(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepIdentityChangesOnlyAfterNotice(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepSplitSignerChangesOnlyAfterNotice(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepRegistrarChangesOnlyAfterNotice(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepUnfrozenOnlyWithNoRotationPending(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepDepositsCloseAtWindowEnd(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepVoidOnlyByFrozenRegistrar(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepSplitCommitsAfterReview(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepPicksBeforePayoutDeadline(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepAwardsOnlyFromCommittedLists(p, "claimFees", claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepReleaseAfterAYear(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepFrozenReleaseOnlyAtLongStop(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepNoCancelWhileLocked(p, "claimFees", claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepReplacementWaits(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepEveryCancelCounts(p, "claimFees", claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepVoidedBindingPaysNothing(p, "claimFees", claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepPaidToPayableBinding(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepFrozenStopsAwardsBindingsAndPayments(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepNoWithdrawalWhileLocked(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepReclaimAfterAYear(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepFrozenReclaimOnlyAtLongStop(p, claimFees(p, recipient)))
  ensures (inv(p) ==> canClaimFees(p, recipient) ==> stepReclaimedNeverPaid(p, claimFees(p, recipient)))
{
  if inv(p) && canClaimFees(p, recipient) {
    var after := claimFees(p, recipient);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma withdrawUnused_ensures(p: Prize, gross: int, by_: string)
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysConfigWellFormed(withdrawUnused(p, gross, by_)))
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
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysListsReserved(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysNonnegative(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysStagingWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysSplitWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysProposalCommittableBeforeBackstop(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysPendingSplitFits(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysOneObjection(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysBatchesWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysAwardsWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysAwardedMatchesAwards(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> alwaysBindingsWellFormed(withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepConfigOnlyByUpgradeAuthority(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepUpgradeAuthorityNeverReturns(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepTermsFixed(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepIdentityChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepDepositsCloseAtWindowEnd(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepVoidOnlyByFrozenRegistrar(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepSplitCommitsAfterReview(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepPicksBeforePayoutDeadline(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepAwardsOnlyFromCommittedLists(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReleaseAfterAYear(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepNoCancelWhileLocked(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReplacementWaits(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepEveryCancelCounts(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepVoidedBindingPaysNothing(p, "withdrawUnused", withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepPaidToPayableBinding(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepNoWithdrawalWhileLocked(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReclaimAfterAYear(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, withdrawUnused(p, gross, by_)))
  ensures (inv(p) ==> canWithdrawUnused(p, gross, by_) ==> stepReclaimedNeverPaid(p, withdrawUnused(p, gross, by_)))
{
  if inv(p) && canWithdrawUnused(p, gross, by_) {
    var after := withdrawUnused(p, gross, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
  }
}

lemma objectSplit_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysConfigWellFormed(objectSplit(p, by_)))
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
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysListsReserved(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysNonnegative(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysStagingWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysSplitWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysProposalCommittableBeforeBackstop(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysPendingSplitFits(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysOneObjection(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysBatchesWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysAwardsWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysAwardedMatchesAwards(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> alwaysBindingsWellFormed(objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepTermsFixed(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepDepositsCloseAtWindowEnd(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepSplitCommitsAfterReview(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepPicksBeforePayoutDeadline(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReleaseAfterAYear(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepNoCancelWhileLocked(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReplacementWaits(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepEveryCancelCounts(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepVoidedBindingPaysNothing(p, "objectSplit", objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepPaidToPayableBinding(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepNoWithdrawalWhileLocked(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReclaimAfterAYear(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, objectSplit(p, by_)))
  ensures (inv(p) ==> canObjectSplit(p, by_) ==> stepReclaimedNeverPaid(p, objectSplit(p, by_)))
{
  if inv(p) && canObjectSplit(p, by_) {
    var after := objectSplit(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma voidSplit_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysConfigWellFormed(voidSplit(p, by_)))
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
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysListsReserved(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysNonnegative(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysStagingWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysSplitWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysProposalCommittableBeforeBackstop(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysPendingSplitFits(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysOneObjection(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysBatchesWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysAwardsWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysAwardedMatchesAwards(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> alwaysBindingsWellFormed(voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepTermsFixed(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepDepositsCloseAtWindowEnd(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepSplitCommitsAfterReview(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepPicksBeforePayoutDeadline(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReleaseAfterAYear(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepNoCancelWhileLocked(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReplacementWaits(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepEveryCancelCounts(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepVoidedBindingPaysNothing(p, "voidSplit", voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepPaidToPayableBinding(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepNoWithdrawalWhileLocked(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReclaimAfterAYear(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, voidSplit(p, by_)))
  ensures (inv(p) ==> canVoidSplit(p, by_) ==> stepReclaimedNeverPaid(p, voidSplit(p, by_)))
{
  if inv(p) && canVoidSplit(p, by_) {
    var after := voidSplit(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma commitSplit_ensures(p: Prize)
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysConfigWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysClockStarted(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysKeysSeparate(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysRotationNoticed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysPrizeIdsPerOwner(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysPrizeWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysUncreatedEmpty(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysConserved(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysBalanceCovers(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysFeesAccounted(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysReservedMatchesAwards(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysListsReserved(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysNonnegative(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysStagingWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysSplitWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysProposalCommittableBeforeBackstop(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysPendingSplitFits(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysOneObjection(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysBatchesWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysAwardsWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysAwardedMatchesAwards(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> alwaysBindingsWellFormed(commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepConfigOnlyByUpgradeAuthority(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepUpgradeAuthorityNeverReturns(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepTermsFixed(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepIdentityChangesOnlyAfterNotice(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepRegistrarChangesOnlyAfterNotice(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepDepositsCloseAtWindowEnd(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepVoidOnlyByFrozenRegistrar(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepSplitCommitsAfterReview(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepPicksBeforePayoutDeadline(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepAwardsOnlyFromCommittedLists(p, "commitSplit", commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepReleaseAfterAYear(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepFrozenReleaseOnlyAtLongStop(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepNoCancelWhileLocked(p, "commitSplit", commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepReplacementWaits(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepEveryCancelCounts(p, "commitSplit", commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepVoidedBindingPaysNothing(p, "commitSplit", commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepPaidToPayableBinding(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepNoWithdrawalWhileLocked(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepReclaimAfterAYear(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepFrozenReclaimOnlyAtLongStop(p, commitSplit(p)))
  ensures (inv(p) ==> canCommitSplit(p) ==> stepReclaimedNeverPaid(p, commitSplit(p)))
{
  if inv(p) && canCommitSplit(p) {
    var after := commitSplit(p);
    SameAwardsAndBindings(p, after);
  }
}

lemma createOtherPrize_ensures(p: Prize, prizeId: int, by_: string)
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysConfigWellFormed(createOtherPrize(p, prizeId, by_)))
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
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysListsReserved(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysNonnegative(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysStagingWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysSplitWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysProposalCommittableBeforeBackstop(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysPendingSplitFits(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysOneObjection(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysBatchesWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysAwardsWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysAwardedMatchesAwards(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> alwaysBindingsWellFormed(createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepConfigOnlyByUpgradeAuthority(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepUpgradeAuthorityNeverReturns(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepTermsFixed(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepIdentityChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepDepositsCloseAtWindowEnd(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepVoidOnlyByFrozenRegistrar(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepSplitCommitsAfterReview(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepPicksBeforePayoutDeadline(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepAwardsOnlyFromCommittedLists(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReleaseAfterAYear(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepNoCancelWhileLocked(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReplacementWaits(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepEveryCancelCounts(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepVoidedBindingPaysNothing(p, "createOtherPrize", createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepPaidToPayableBinding(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepNoWithdrawalWhileLocked(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReclaimAfterAYear(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, createOtherPrize(p, prizeId, by_)))
  ensures (inv(p) ==> canCreateOtherPrize(p, prizeId, by_) ==> stepReclaimedNeverPaid(p, createOtherPrize(p, prizeId, by_)))
{
  if inv(p) && canCreateOtherPrize(p, prizeId, by_) {
    var after := createOtherPrize(p, prizeId, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
    AppendPrizeId(p, after, PrizeKey(by_, prizeId));
  }
}

lemma openStaging_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysConfigWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysClockStarted(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysKeysSeparate(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysRotationNoticed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysPrizeIdsPerOwner(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysPrizeWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysUncreatedEmpty(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysConserved(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysBalanceCovers(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysFeesAccounted(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysReservedMatchesAwards(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysListsReserved(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysNonnegative(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysStagingWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysSplitWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysProposalCommittableBeforeBackstop(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysPendingSplitFits(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysOneObjection(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysBatchesWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysAwardsWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysAwardedMatchesAwards(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> alwaysBindingsWellFormed(openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepTermsFixed(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepDepositsCloseAtWindowEnd(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepSplitCommitsAfterReview(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepPicksBeforePayoutDeadline(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "openStaging", openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepReleaseAfterAYear(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepNoCancelWhileLocked(p, "openStaging", openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepReplacementWaits(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepEveryCancelCounts(p, "openStaging", openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepVoidedBindingPaysNothing(p, "openStaging", openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepPaidToPayableBinding(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepNoWithdrawalWhileLocked(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepReclaimAfterAYear(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, openStaging(p, by_)))
  ensures (inv(p) ==> canOpenStaging(p, by_) ==> stepReclaimedNeverPaid(p, openStaging(p, by_)))
{
  if inv(p) && canOpenStaging(p, by_) {
    var after := openStaging(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
    OpenStagingWellFormed(p, by_, after);
  }
}

lemma closeStaging_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysConfigWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysClockStarted(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysKeysSeparate(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysRotationNoticed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysPrizeIdsPerOwner(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysPrizeWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysUncreatedEmpty(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysConserved(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysBalanceCovers(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysFeesAccounted(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysReservedMatchesAwards(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysListsReserved(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysNonnegative(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysStagingWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysSplitWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysProposalCommittableBeforeBackstop(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysPendingSplitFits(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysOneObjection(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysBatchesWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysAwardsWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysAwardedMatchesAwards(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> alwaysBindingsWellFormed(closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepTermsFixed(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepDepositsCloseAtWindowEnd(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepSplitCommitsAfterReview(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepPicksBeforePayoutDeadline(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "closeStaging", closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepReleaseAfterAYear(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepNoCancelWhileLocked(p, "closeStaging", closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepReplacementWaits(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepEveryCancelCounts(p, "closeStaging", closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepVoidedBindingPaysNothing(p, "closeStaging", closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepPaidToPayableBinding(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepNoWithdrawalWhileLocked(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepReclaimAfterAYear(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, closeStaging(p, by_)))
  ensures (inv(p) ==> canCloseStaging(p, by_) ==> stepReclaimedNeverPaid(p, closeStaging(p, by_)))
{
  if inv(p) && canCloseStaging(p, by_) {
    var after := closeStaging(p, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
    WithoutStagingWellFormed(p, by_, after);
  }
}

lemma stageEntries_ensures(p: Prize, entries: seq<Entry>, by_: string)
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysConfigWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysClockStarted(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysKeysSeparate(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysRotationNoticed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysPrizeIdsPerOwner(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysPrizeWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysUncreatedEmpty(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysConserved(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysBalanceCovers(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysFeesAccounted(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysReservedMatchesAwards(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysListsReserved(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysNonnegative(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysStagingWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysSplitWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysProposalCommittableBeforeBackstop(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysPendingSplitFits(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysOneObjection(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysBatchesWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysAwardsWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysAwardedMatchesAwards(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> alwaysBindingsWellFormed(stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepConfigOnlyByUpgradeAuthority(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepUpgradeAuthorityNeverReturns(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepTermsFixed(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepIdentityChangesOnlyAfterNotice(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepDepositsCloseAtWindowEnd(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepVoidOnlyByFrozenRegistrar(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepSplitCommitsAfterReview(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepPicksBeforePayoutDeadline(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepAwardsOnlyFromCommittedLists(p, "stageEntries", stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepReleaseAfterAYear(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepNoCancelWhileLocked(p, "stageEntries", stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepReplacementWaits(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepEveryCancelCounts(p, "stageEntries", stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepVoidedBindingPaysNothing(p, "stageEntries", stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepPaidToPayableBinding(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepNoWithdrawalWhileLocked(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepReclaimAfterAYear(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, stageEntries(p, entries, by_)))
  ensures (inv(p) ==> canStageEntries(p, entries, by_) ==> stepReclaimedNeverPaid(p, stageEntries(p, entries, by_)))
{
  if inv(p) && canStageEntries(p, entries, by_) {
    var after := stageEntries(p, entries, by_);
    SameBatches(p, after);
    SameAwardsAndBindings(p, after);
    StageEntriesWellFormed(p, entries, by_, after);
  }
}

lemma createPrize_ensures(p: Prize, prizeId: int, mint: string, windowStart: int, windowEnd: int, payoutDeadline: int, rule: AwardRule, stated: int, by_: string)
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysConfigWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysClockStarted(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysKeysSeparate(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysRotationNoticed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPrizeIdsPerOwner(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPrizeWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysUncreatedEmpty(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysConserved(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysBalanceCovers(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysFeesAccounted(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysReservedMatchesAwards(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysListsReserved(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysNonnegative(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysStagingWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysSplitWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysProposalCommittableBeforeBackstop(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysPendingSplitFits(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysOneObjection(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysBatchesWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysAwardsWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysAwardedMatchesAwards(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> alwaysBindingsWellFormed(createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepConfigOnlyByUpgradeAuthority(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepUpgradeAuthorityNeverReturns(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepTermsFixed(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepIdentityChangesOnlyAfterNotice(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepDepositsCloseAtWindowEnd(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepVoidOnlyByFrozenRegistrar(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepSplitCommitsAfterReview(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepPicksBeforePayoutDeadline(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepAwardsOnlyFromCommittedLists(p, "createPrize", createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReleaseAfterAYear(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepNoCancelWhileLocked(p, "createPrize", createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReplacementWaits(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepEveryCancelCounts(p, "createPrize", createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepVoidedBindingPaysNothing(p, "createPrize", createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepPaidToPayableBinding(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepNoWithdrawalWhileLocked(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReclaimAfterAYear(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
  ensures (inv(p) ==> canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) ==> stepReclaimedNeverPaid(p, createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_)))
{
  if inv(p) && canCreatePrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_) {
    var after := createPrize(p, prizeId, mint, windowStart, windowEnd, payoutDeadline, rule, stated, by_);
    SameAwardsAndBindings(p, after);
    AppendPrizeId(p, after, PrizeKey(by_, prizeId));
  }
}

lemma bindWallet_ensures(p: Prize, actor: int, expectedVersion: int, walletSigned: bool, by_: string)
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysConfigWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysClockStarted(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysKeysSeparate(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysRotationNoticed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysPrizeIdsPerOwner(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysPrizeWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysUncreatedEmpty(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysConserved(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysBalanceCovers(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysFeesAccounted(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysReservedMatchesAwards(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysListsReserved(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysNonnegative(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysStagingWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysSplitWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysProposalCommittableBeforeBackstop(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysPendingSplitFits(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysOneObjection(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysBatchesWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysAwardsWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysAwardedMatchesAwards(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> alwaysBindingsWellFormed(bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepConfigOnlyByUpgradeAuthority(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepUpgradeAuthorityNeverReturns(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepTermsFixed(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepIdentityChangesOnlyAfterNotice(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepDepositsCloseAtWindowEnd(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepVoidOnlyByFrozenRegistrar(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepSplitCommitsAfterReview(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepPicksBeforePayoutDeadline(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepAwardsOnlyFromCommittedLists(p, "bindWallet", bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepReleaseAfterAYear(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepNoCancelWhileLocked(p, "bindWallet", bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepReplacementWaits(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepEveryCancelCounts(p, "bindWallet", bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepVoidedBindingPaysNothing(p, "bindWallet", bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepPaidToPayableBinding(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepNoWithdrawalWhileLocked(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepReclaimAfterAYear(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
  ensures (inv(p) ==> canBindWallet(p, actor, expectedVersion, walletSigned, by_) ==> stepReclaimedNeverPaid(p, bindWallet(p, actor, expectedVersion, walletSigned, by_)))
{
  if inv(p) && canBindWallet(p, actor, expectedVersion, walletSigned, by_) {
    var after := bindWallet(p, actor, expectedVersion, walletSigned, by_);
    SameBatches(p, after);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    var nb := (if (prev.version == 0) then prev.(actor := actor, version := 1, activatesAt := p.now, cancelled := false, prior := 0) else prev.(version := (prev.version + 1), activatesAt := (p.now + rebindDelay), cancelled := false, prior := (if (p.now < prev.activatesAt) then prev.prior else (if prev.cancelled then 0 else prev.version))));
    ReplaceBinding(p, after, nb);
  }
}

lemma cancelBinding_ensures(p: Prize, actor: int, expectedVersion: int, source: int, by_: string)
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysConfigWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysClockStarted(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysKeysSeparate(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysRotationNoticed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysPrizeIdsPerOwner(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysPrizeWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysUncreatedEmpty(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysConserved(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysBalanceCovers(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysFeesAccounted(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysReservedMatchesAwards(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysListsReserved(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysNonnegative(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysStagingWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysSplitWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysProposalCommittableBeforeBackstop(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysPendingSplitFits(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysOneObjection(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysBatchesWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysAwardsWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysAwardedMatchesAwards(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> alwaysBindingsWellFormed(cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepConfigOnlyByUpgradeAuthority(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepUpgradeAuthorityNeverReturns(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepTermsFixed(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepIdentityChangesOnlyAfterNotice(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepDepositsCloseAtWindowEnd(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepVoidOnlyByFrozenRegistrar(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepSplitCommitsAfterReview(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepPicksBeforePayoutDeadline(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepAwardsOnlyFromCommittedLists(p, "cancelBinding", cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepReleaseAfterAYear(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepNoCancelWhileLocked(p, "cancelBinding", cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepReplacementWaits(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepEveryCancelCounts(p, "cancelBinding", cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepVoidedBindingPaysNothing(p, "cancelBinding", cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepPaidToPayableBinding(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepNoWithdrawalWhileLocked(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepReclaimAfterAYear(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, cancelBinding(p, actor, expectedVersion, source, by_)))
  ensures (inv(p) ==> canCancelBinding(p, actor, expectedVersion, source, by_) ==> stepReclaimedNeverPaid(p, cancelBinding(p, actor, expectedVersion, source, by_)))
{
  if inv(p) && canCancelBinding(p, actor, expectedVersion, source, by_) {
    var after := cancelBinding(p, actor, expectedVersion, source, by_);
    SameBatches(p, after);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    assert prev in p.bindings;
    var cancels := (if (p.pendingIdentity != "") then prev.cancels else (prev.cancels + 1));
    var nb := (if pendingReplacement(p, prev) then prev.(cancelled := true, activatesAt := never, cancels := cancels) else prev.(cancelled := true, cancels := cancels));
    ReplaceBinding(p, after, nb);
    if p.now < p.payoutDeadline && prev.activatesAt != never {
      assert pendingReplacement(p, prev);
      assert nb in after.bindings && nb.activatesAt == never && bindingFor(p.bindings, nb.actor).activatesAt != never;
    }
  }
}

lemma voidBinding_ensures(p: Prize, actor: int, by_: string)
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysConfigWellFormed(voidBinding(p, actor, by_)))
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
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysListsReserved(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysNonnegative(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysStagingWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysSplitWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysProposalCommittableBeforeBackstop(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysPendingSplitFits(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysOneObjection(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysBatchesWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysAwardsWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysAwardedMatchesAwards(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> alwaysBindingsWellFormed(voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepConfigOnlyByUpgradeAuthority(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepUpgradeAuthorityNeverReturns(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepTermsFixed(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepIdentityChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepDepositsCloseAtWindowEnd(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepVoidOnlyByFrozenRegistrar(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepSplitCommitsAfterReview(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepPicksBeforePayoutDeadline(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepAwardsOnlyFromCommittedLists(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReleaseAfterAYear(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepNoCancelWhileLocked(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReplacementWaits(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepEveryCancelCounts(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepVoidedBindingPaysNothing(p, "voidBinding", voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepPaidToPayableBinding(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepNoWithdrawalWhileLocked(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReclaimAfterAYear(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, voidBinding(p, actor, by_)))
  ensures (inv(p) ==> canVoidBinding(p, actor, by_) ==> stepReclaimedNeverPaid(p, voidBinding(p, actor, by_)))
{
  if inv(p) && canVoidBinding(p, actor, by_) {
    var after := voidBinding(p, actor, by_);
    SameBatches(p, after);
    SameAwards(p, after);
    var prev := bindingFor(p.bindings, actor);
    BindingForFound(p.bindings, actor);
    assert prev in p.bindings;
    var nb := prev.(cancelled := true, activatesAt := p.now, prior := 0);
    ReplaceBinding(p, after, nb);
    assert payableVersion(after, nb) == 0;
  }
}

lemma pay_ensures(p: Prize, source: int, expectedVersion: int)
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysConfigWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysClockStarted(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysKeysSeparate(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysRotationNoticed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysPrizeIdsPerOwner(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysPrizeWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysUncreatedEmpty(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysConserved(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysBalanceCovers(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysFeesAccounted(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysReservedMatchesAwards(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysListsReserved(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysNonnegative(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysStagingWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysSplitWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysProposalCommittableBeforeBackstop(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysPendingSplitFits(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysOneObjection(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysBatchesWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysAwardsWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysAwardedMatchesAwards(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> alwaysBindingsWellFormed(pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepConfigOnlyByUpgradeAuthority(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepUpgradeAuthorityNeverReturns(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepTermsFixed(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepIdentityChangesOnlyAfterNotice(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepSplitSignerChangesOnlyAfterNotice(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepRegistrarChangesOnlyAfterNotice(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepUnfrozenOnlyWithNoRotationPending(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepDepositsCloseAtWindowEnd(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepVoidOnlyByFrozenRegistrar(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepSplitCommitsAfterReview(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepPicksBeforePayoutDeadline(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepAwardsOnlyFromCommittedLists(p, "pay", pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepReleaseAfterAYear(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepFrozenReleaseOnlyAtLongStop(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepNoCancelWhileLocked(p, "pay", pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepReplacementWaits(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepEveryCancelCounts(p, "pay", pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepVoidedBindingPaysNothing(p, "pay", pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepPaidToPayableBinding(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepFrozenStopsAwardsBindingsAndPayments(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepNoWithdrawalWhileLocked(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepReclaimAfterAYear(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepFrozenReclaimOnlyAtLongStop(p, pay(p, source, expectedVersion)))
  ensures (inv(p) ==> canPay(p, source, expectedVersion) ==> stepReclaimedNeverPaid(p, pay(p, source, expectedVersion)))
{
  if inv(p) && canPay(p, source, expectedVersion) {
    var after := pay(p, source, expectedVersion);
    SameBatches(p, after);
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
  }
}

lemma reclaimAward_ensures(p: Prize, source: int, by_: string)
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysConfigWellFormed(reclaimAward(p, source, by_)))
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
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysListsReserved(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysNonnegative(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysStagingWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysSplitWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysProposalCommittableBeforeBackstop(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysPendingSplitFits(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysOneObjection(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysBatchesWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysAwardsWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysAwardedMatchesAwards(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> alwaysBindingsWellFormed(reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepConfigOnlyByUpgradeAuthority(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepUpgradeAuthorityNeverReturns(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepTermsFixed(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepIdentityChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepDepositsCloseAtWindowEnd(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepVoidOnlyByFrozenRegistrar(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepSplitCommitsAfterReview(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepPicksBeforePayoutDeadline(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepAwardsOnlyFromCommittedLists(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReleaseAfterAYear(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepNoCancelWhileLocked(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReplacementWaits(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepEveryCancelCounts(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepVoidedBindingPaysNothing(p, "reclaimAward", reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepPaidToPayableBinding(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepNoWithdrawalWhileLocked(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReclaimAfterAYear(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, reclaimAward(p, source, by_)))
  ensures (inv(p) ==> canReclaimAward(p, source, by_) ==> stepReclaimedNeverPaid(p, reclaimAward(p, source, by_)))
{
  if inv(p) && canReclaimAward(p, source, by_) {
    var after := reclaimAward(p, source, by_);
    SameBatches(p, after);
    SameBindings(p, after);
    var a := awardFor(p.awards, source);
    AwardForFound(p.awards, source);
    assert a in p.awards;
    var i :| 0 <= i < |p.awards| && p.awards[i] == a;
    var ua := a.(reclaimed := true);
    WithAwardUpdate(p, after, i, ua);
  }
}

lemma commitPicks_ensures(p: Prize, batch: int, attested: bool, by_: string)
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysConfigWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysClockStarted(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysKeysSeparate(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysRotationNoticed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysPrizeIdsPerOwner(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysPrizeWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysUncreatedEmpty(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysConserved(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysBalanceCovers(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysFeesAccounted(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysReservedMatchesAwards(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysListsReserved(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysNonnegative(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysStagingWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysSplitWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysProposalCommittableBeforeBackstop(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysPendingSplitFits(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysOneObjection(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysBatchesWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysAwardsWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysAwardedMatchesAwards(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> alwaysBindingsWellFormed(commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepConfigOnlyByUpgradeAuthority(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepUpgradeAuthorityNeverReturns(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepTermsFixed(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepIdentityChangesOnlyAfterNotice(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepDepositsCloseAtWindowEnd(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepVoidOnlyByFrozenRegistrar(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepSplitCommitsAfterReview(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepPicksBeforePayoutDeadline(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepAwardsOnlyFromCommittedLists(p, "commitPicks", commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepReleaseAfterAYear(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepNoCancelWhileLocked(p, "commitPicks", commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepReplacementWaits(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepEveryCancelCounts(p, "commitPicks", commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepVoidedBindingPaysNothing(p, "commitPicks", commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepPaidToPayableBinding(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepNoWithdrawalWhileLocked(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepReclaimAfterAYear(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, commitPicks(p, batch, attested, by_)))
  ensures (inv(p) ==> canCommitPicks(p, batch, attested, by_) ==> stepReclaimedNeverPaid(p, commitPicks(p, batch, attested, by_)))
{
  if inv(p) && canCommitPicks(p, batch, attested, by_) {
    var after := commitPicks(p, batch, attested, by_);
    SameAwardsAndBindings(p, after);
    WithoutStagingWellFormed(p, by_, after);
    CommitPicksFacts(p, batch, attested, by_);
  }
}

lemma proposeSplit_ensures(p: Prize, attested: bool, by_: string)
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysConfigWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysClockStarted(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysKeysSeparate(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysRotationNoticed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysPrizeIdsPerOwner(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysPrizeWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysUncreatedEmpty(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysConserved(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysBalanceCovers(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysFeesAccounted(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysReservedMatchesAwards(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysListsReserved(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysNonnegative(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysStagingWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysSplitWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysProposalCommittableBeforeBackstop(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysPendingSplitFits(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysOneObjection(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysBatchesWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysAwardsWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysAwardedMatchesAwards(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> alwaysBindingsWellFormed(proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepConfigOnlyByUpgradeAuthority(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepUpgradeAuthorityNeverReturns(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepTermsFixed(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepIdentityChangesOnlyAfterNotice(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepDepositsCloseAtWindowEnd(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepVoidOnlyByFrozenRegistrar(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepSplitCommitsAfterReview(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepPicksBeforePayoutDeadline(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepAwardsOnlyFromCommittedLists(p, "proposeSplit", proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepReleaseAfterAYear(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepNoCancelWhileLocked(p, "proposeSplit", proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepReplacementWaits(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepEveryCancelCounts(p, "proposeSplit", proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepVoidedBindingPaysNothing(p, "proposeSplit", proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepPaidToPayableBinding(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepNoWithdrawalWhileLocked(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepReclaimAfterAYear(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, proposeSplit(p, attested, by_)))
  ensures (inv(p) ==> canProposeSplit(p, attested, by_) ==> stepReclaimedNeverPaid(p, proposeSplit(p, attested, by_)))
{
  if inv(p) && canProposeSplit(p, attested, by_) {
    var after := proposeSplit(p, attested, by_);
    SameAwardsAndBindings(p, after);
    WithoutStagingWellFormed(p, by_, after);
    var i := StagedByAt(p, by_);
    assert forall e :: e in stagedBy(p, by_) ==> e.gross > 0;
    TotalNonneg(stagedBy(p, by_));
  }
}

lemma commitSplitAward_ensures(p: Prize, entry: Entry)
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysConfigWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysClockStarted(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysKeysSeparate(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysRotationNoticed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysPrizeIdsPerOwner(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysPrizeWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysUncreatedEmpty(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysConserved(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysBalanceCovers(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysFeesAccounted(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysReservedMatchesAwards(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysListsReserved(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysNonnegative(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysStagingWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysSplitWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysProposalCommittableBeforeBackstop(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysPendingSplitFits(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysOneObjection(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysBatchesWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysAwardsWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysAwardedMatchesAwards(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> alwaysBindingsWellFormed(commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepConfigOnlyByUpgradeAuthority(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepUpgradeAuthorityNeverReturns(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepTermsFixed(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepIdentityChangesOnlyAfterNotice(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepRegistrarChangesOnlyAfterNotice(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepDepositsCloseAtWindowEnd(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepVoidOnlyByFrozenRegistrar(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepSplitCommitsAfterReview(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepPicksBeforePayoutDeadline(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepAwardsOnlyFromCommittedLists(p, "commitSplitAward", commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepReleaseAfterAYear(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepFrozenReleaseOnlyAtLongStop(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepNoCancelWhileLocked(p, "commitSplitAward", commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepReplacementWaits(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepEveryCancelCounts(p, "commitSplitAward", commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepVoidedBindingPaysNothing(p, "commitSplitAward", commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepPaidToPayableBinding(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepNoWithdrawalWhileLocked(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepReclaimAfterAYear(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepFrozenReclaimOnlyAtLongStop(p, commitSplitAward(p, entry)))
  ensures (inv(p) ==> canCommitSplitAward(p, entry) ==> stepReclaimedNeverPaid(p, commitSplitAward(p, entry)))
{
  if inv(p) && canCommitSplitAward(p, entry) {
    var after := commitSplitAward(p, entry);
    if p.split.round == 0 {
      assert p.split == noSplit;
    }
    assert p.split.committedAt <= p.now;
    SameBindings(p, after);
    CommitSplitAwardFacts(p, entry);
  }
}

lemma commitPickAward_ensures(p: Prize, batch: int, entry: Entry)
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysConfigWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysClockStarted(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysKeysSeparate(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysRotationNoticed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysPrizeIdsPerOwner(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysPrizeWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysUncreatedEmpty(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysConserved(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysBalanceCovers(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysFeesAccounted(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysReservedMatchesAwards(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysListsReserved(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysNonnegative(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysStagingWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysSplitWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysProposalCommittableBeforeBackstop(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysPendingSplitFits(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysOneObjection(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysBatchesWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysAwardsWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysAwardedMatchesAwards(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> alwaysBindingsWellFormed(commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepConfigOnlyByUpgradeAuthority(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepUpgradeAuthorityNeverReturns(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepTermsFixed(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepIdentityChangesOnlyAfterNotice(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepSplitSignerChangesOnlyAfterNotice(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepRegistrarChangesOnlyAfterNotice(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepUnfrozenOnlyWithNoRotationPending(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepDepositsCloseAtWindowEnd(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepVoidOnlyByFrozenRegistrar(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepSplitCommitsAfterReview(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepPicksBeforePayoutDeadline(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepAwardsOnlyFromCommittedLists(p, "commitPickAward", commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepReleaseAfterAYear(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepFrozenReleaseOnlyAtLongStop(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepNoCancelWhileLocked(p, "commitPickAward", commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepReplacementWaits(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepEveryCancelCounts(p, "commitPickAward", commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepVoidedBindingPaysNothing(p, "commitPickAward", commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepPaidToPayableBinding(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepFrozenStopsAwardsBindingsAndPayments(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepNoWithdrawalWhileLocked(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepReclaimAfterAYear(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepFrozenReclaimOnlyAtLongStop(p, commitPickAward(p, batch, entry)))
  ensures (inv(p) ==> canCommitPickAward(p, batch, entry) ==> stepReclaimedNeverPaid(p, commitPickAward(p, batch, entry)))
{
  if inv(p) && canCommitPickAward(p, batch, entry) {
    var after := commitPickAward(p, batch, entry);
    SameBindings(p, after);
    CommitPickAwardFacts(p, batch, entry);
  }
}

lemma releaseUncommittedSplit_ensures(p: Prize, by_: string)
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysConfigWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysClockStarted(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysKeysSeparate(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysRotationNoticed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysPrizeIdsPerOwner(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysPrizeWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysUncreatedEmpty(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysConserved(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysBalanceCovers(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysFeesAccounted(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysReservedMatchesAwards(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysListsReserved(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysNonnegative(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysStagingWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysSplitWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysProposalCommittableBeforeBackstop(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysPendingSplitFits(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysOneObjection(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysBatchesWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysAwardsWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysAwardedMatchesAwards(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> alwaysBindingsWellFormed(releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepConfigOnlyByUpgradeAuthority(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepUpgradeAuthorityNeverReturns(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepTermsFixed(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepIdentityChangesOnlyAfterNotice(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepDepositsCloseAtWindowEnd(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepVoidOnlyByFrozenRegistrar(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepSplitCommitsAfterReview(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepPicksBeforePayoutDeadline(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepAwardsOnlyFromCommittedLists(p, "releaseUncommittedSplit", releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepReleaseAfterAYear(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepNoCancelWhileLocked(p, "releaseUncommittedSplit", releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepReplacementWaits(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepEveryCancelCounts(p, "releaseUncommittedSplit", releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepVoidedBindingPaysNothing(p, "releaseUncommittedSplit", releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepPaidToPayableBinding(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepNoWithdrawalWhileLocked(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepReclaimAfterAYear(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, releaseUncommittedSplit(p, by_)))
  ensures (inv(p) ==> canReleaseUncommittedSplit(p, by_) ==> stepReclaimedNeverPaid(p, releaseUncommittedSplit(p, by_)))
{
  if inv(p) && canReleaseUncommittedSplit(p, by_) {
    var after := releaseUncommittedSplit(p, by_);
    SameAwardsAndBindings(p, after);
  }
}

lemma releaseUncommittedPicks_ensures(p: Prize, batch: int, by_: string)
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysConfigWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysClockStarted(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysKeysSeparate(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysRotationNoticed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysPrizeIdsPerOwner(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysPrizeWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysUncreatedEmpty(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysConserved(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysBalanceCovers(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysFeesAccounted(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysReservedMatchesAwards(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysListsReserved(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysNonnegative(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysStagingWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysSplitWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysProposalCommittableBeforeBackstop(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysPendingSplitFits(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysOneObjection(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysBatchesWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysAwardsWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysAwardedMatchesAwards(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> alwaysBindingsWellFormed(releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepConfigOnlyByUpgradeAuthority(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepUpgradeAuthorityNeverReturns(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepTermsFixed(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepIdentityChangesOnlyAfterNotice(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepSplitSignerChangesOnlyAfterNotice(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepRegistrarChangesOnlyAfterNotice(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepUnfrozenOnlyWithNoRotationPending(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepDepositsCloseAtWindowEnd(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepVoidOnlyByFrozenRegistrar(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepSplitCommitsAfterReview(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepPicksBeforePayoutDeadline(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepAwardsOnlyFromCommittedLists(p, "releaseUncommittedPicks", releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepReleaseAfterAYear(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepFrozenReleaseOnlyAtLongStop(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepNoCancelWhileLocked(p, "releaseUncommittedPicks", releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepReplacementWaits(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepEveryCancelCounts(p, "releaseUncommittedPicks", releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepVoidedBindingPaysNothing(p, "releaseUncommittedPicks", releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepPaidToPayableBinding(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepFrozenStopsAwardsBindingsAndPayments(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepNoWithdrawalWhileLocked(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepReclaimAfterAYear(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepFrozenReclaimOnlyAtLongStop(p, releaseUncommittedPicks(p, batch, by_)))
  ensures (inv(p) ==> canReleaseUncommittedPicks(p, batch, by_) ==> stepReclaimedNeverPaid(p, releaseUncommittedPicks(p, batch, by_)))
{
  if inv(p) && canReleaseUncommittedPicks(p, batch, by_) {
    var after := releaseUncommittedPicks(p, batch, by_);
    SameAwardsAndBindings(p, after);
    ReleasePicksFacts(p, batch, by_);
  }
}
