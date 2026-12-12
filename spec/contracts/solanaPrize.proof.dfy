// spec/contracts/solanaPrize.md, "Solana prize program"

lemma AwardsView(p: Prize)
  ensures alwaysAwardsWellFormed(p) ==> forall a :: a in p.awards ==> |ProofLib.Filter((o: Award) => (o.source == a.source), p.awards)| == 1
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
