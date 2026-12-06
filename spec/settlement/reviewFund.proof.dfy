// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
lemma lawOwnPrGetsNoReceipt_ensures(d: settlement__maintainerShare_Decision, exclusions: seq<settlement__payoutExclusions_Exclusion>, period: int, terms: FundTerms)
  ensures (lawOwnPrGetsNoReceipt(d, exclusions, period, terms) == true)
{
  if d.decider == d.author && activeTerms(terms) {
    SettleDecisionsFilter([d], exclusions, period, terms);
    var p := (x: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(x);
    ProofLib.FilterCons(p, [d]);
    ProofLib.FilterNil(p, [d][1..]);
    ProofLib.FilterSamePredicate(p, (d: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(d), [d]);
    assert ProofLib.Filter((d: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(d), [d]) == [];
  }
}

lemma settleMonth_ensures(f: ReviewFundMonth, by_: string)
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysTermsValid(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysTotalPaidValid(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysPaidWithinFundBudget(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysMaintainersWithinCap(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysPaidReceiptsExactFlatFee(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysNoOwnPrPaid(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysExcludedGetsNoPayment(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysTotalsConserved(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysSettledOnlyFromCompleteRead(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysCompleteReadIsTheMonth(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> alwaysReadOnlyWhenActive(settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> stepTermsStartNextMonth(f, "settleMonth", settleMonth(f, by_)))
  ensures (inv(f) ==> canSettleMonth(f, by_) ==> stepRevisionAfterCloseWaitsAMonth(f, "settleMonth", settleMonth(f, by_)))
{
  if inv(f) && canSettleMonth(f, by_) {
    var after := settleMonth(f, by_);
    var res := settleDecisions(f.record.decisions, f.exclusions, f.period, f.monthTerms);
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    settlement__money_lawZeroOrder_ensures(f.monthTerms.monthlyBudget);
    settlement__money_lawZeroOrder_ensures(f.monthTerms.maintainerCap);
    if !activeTerms(f.monthTerms) {
      assert res == SettlementAcc([], settlement__money_zero);
      MaintainerPayoutsFilter(f.record.deciders, res.receipts);
      ProofLib.FilterNone((a: int) => (exists r :: r in res.receipts && ((r.decider == a) && r.status.Paid?)), f.record.deciders);
      assert after.payouts == [];
      assert receiptTotal([]) == settlement__money_zero;
      assert payoutTotal([]) == settlement__money_zero;
    } else {
      assert f.read.ReadComplete?;
      assert settlement__maintainerShare_validRecord(f.record, f.period, f.repositories);
      SettleDecisionsFilter(f.record.decisions, f.exclusions, f.period, f.monthTerms);
      var counted := ProofLib.Filter((d: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(d), f.record.decisions);
      forall d | d in counted
        ensures settlement__maintainerShare_countedDecision(d) && d.decider in f.record.deciders
      {
        ProofLib.FilterMember((d: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(d), f.record.decisions, d);
        assert d in f.record.decisions;
      }
      var initAcc := SettlementAcc([], settlement__money_zero);
      forall a: int
        ensures settlement__money_compareAmounts(actorPaidSoFar(initAcc.receipts, a), f.monthTerms.maintainerCap) <= 0
      {
        ActorPaidEmpty(a);
      }
      FoldSettlePreserves(initAcc, counted, f.record.deciders, f.exclusions, f.period, f.monthTerms);
      assert res == Std.Collections.Seq.FoldLeft((acc: SettlementAcc, d: settlement__maintainerShare_Decision) => applyDecision(acc, d, f.exclusions, f.period, f.monthTerms), initAcc, counted);
      DecidersDistinct(f.record, f.period, f.repositories);
      forall p | p in after.payouts
        ensures settlement__money_compareAmounts(p.amount, f.monthTerms.maintainerCap) <= 0
        ensures !settlement__payoutExclusions_excludedIn(f.exclusions, p.actor, f.period)
      {
        PayoutFromDeciders(f.record.deciders, res.receipts, p);
        PayoutAmountEqActorPaid(res.receipts, p.actor);
        assert p.amount == actorPaidSoFar(res.receipts, p.actor);
      }
      PayoutsConserveReceipts(f.record.deciders, res.receipts);
      settlement__money_lawEqualSubstitution_ensures(receiptTotal(res.receipts), res.fundSpent, payoutTotal(after.payouts));
    }
  }
}

lemma SettleDecisionsFilter(decisions: seq<settlement__maintainerShare_Decision>, exclusions: seq<settlement__payoutExclusions_Exclusion>, period: int, terms: FundTerms)
  requires activeTerms(terms)
  ensures settleDecisions(decisions, exclusions, period, terms) == Std.Collections.Seq.FoldLeft((acc: SettlementAcc, d: settlement__maintainerShare_Decision) => applyDecision(acc, d, exclusions, period, terms), SettlementAcc([], settlement__money_zero), ProofLib.Filter((d: settlement__maintainerShare_Decision) => settlement__maintainerShare_countedDecision(d), decisions))
{
}

lemma ActorPaidFilter(rs: seq<DecisionReceipt>, a: int)
  ensures actorPaidSoFar(rs, a) == receiptTotal(ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs))
{
}

lemma PayoutForActorFilter(a: int, rs: seq<DecisionReceipt>)
  ensures payoutForActor(a, rs).amount == receiptTotal(ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, ProofLib.Filter((r: DecisionReceipt) => (r.decider == a), rs)))
{
}

lemma MaintainerPayoutsFilter(deciders: seq<int>, receipts: seq<DecisionReceipt>)
  ensures var s_map := ProofLib.Filter((a: int) => (exists r :: r in receipts && ((r.decider == a) && r.status.Paid?)), deciders); maintainerPayouts(deciders, receipts) == seq(|s_map|, i_map requires 0 <= i_map < |s_map| => payoutForActor(s_map[i_map], receipts))
{
}

lemma ValidRecordDecidersFilter(record: settlement__maintainerShare_DecisionRecord, period: int, repos: seq<int>)
  requires settlement__maintainerShare_validRecord(record, period, repos)
  ensures forall a :: a in record.deciders ==> |ProofLib.Filter((o: int) => (o == a), record.deciders)| == 1
{
}

lemma ActorPaidEmpty(a: int)
  ensures actorPaidSoFar([], a) == settlement__money_zero
{
  ActorPaidFilter([], a);
  ProofLib.FilterNil((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), []);
}

lemma PayoutAmountEqActorPaid(rs: seq<DecisionReceipt>, a: int)
  ensures payoutForActor(a, rs).amount == actorPaidSoFar(rs, a)
{
  PayoutForActorFilter(a, rs);
  ActorPaidFilter(rs, a);
  FilterAndEq(rs, a);
}

lemma ReceiptTotalValid(rs: seq<DecisionReceipt>)
  requires forall r :: r in rs ==> settlement__money_validAmount(r.amount)
  ensures settlement__money_validAmount(receiptTotal(rs))
  decreases |rs|
{
  if |rs| > 0 {
    var prefix := rs[..|rs| - 1];
    var last := rs[|rs| - 1];
    assert rs == prefix + [last];
    ReceiptTotalValid(prefix);
    ReceiptTotalAppend(prefix, last);
    settlement__money_lawAdditionValid_ensures(receiptTotal(prefix), last.amount);
  }
}

lemma ReceiptTotalAppend(rs: seq<DecisionReceipt>, r: DecisionReceipt)
  ensures receiptTotal(rs + [r]) == settlement__money_addAmounts(receiptTotal(rs), r.amount)
{
  ProofLib.FoldLeftAppend((sum: settlement__money_Amount, x: DecisionReceipt) => settlement__money_addAmounts(sum, x.amount), settlement__money_zero, rs, r);
}

lemma PayoutTotalAppend(ps: seq<MaintainerPayout>, p: MaintainerPayout)
  ensures payoutTotal(ps + [p]) == settlement__money_addAmounts(payoutTotal(ps), p.amount)
{
  ProofLib.FoldLeftAppend((sum: settlement__money_Amount, x: MaintainerPayout) => settlement__money_addAmounts(sum, x.amount), settlement__money_zero, ps, p);
}

lemma PayoutTotalValid(ps: seq<MaintainerPayout>)
  requires forall p :: p in ps ==> settlement__money_validAmount(p.amount)
  ensures settlement__money_validAmount(payoutTotal(ps))
  decreases |ps|
{
  if |ps| > 0 {
    var prefix := ps[..|ps| - 1];
    var last := ps[|ps| - 1];
    assert ps == prefix + [last];
    PayoutTotalValid(prefix);
    PayoutTotalAppend(prefix, last);
    settlement__money_lawAdditionValid_ensures(payoutTotal(prefix), last.amount);
  }
}

lemma FilterAndEq(rs: seq<DecisionReceipt>, a: int)
  ensures ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, ProofLib.Filter((r: DecisionReceipt) => (r.decider == a), rs)) == ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs)
  decreases |rs|
{
  if |rs| == 0 {
    ProofLib.FilterNil((r: DecisionReceipt) => (r.decider == a), rs);
    ProofLib.FilterNil((r: DecisionReceipt) => r.status.Paid?, []);
    ProofLib.FilterNil((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs);
  } else {
    ProofLib.FilterCons((r: DecisionReceipt) => (r.decider == a), rs);
    ProofLib.FilterCons((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs);
    FilterAndEq(rs[1..], a);
    var tailDec := ProofLib.Filter((r: DecisionReceipt) => (r.decider == a), rs[1..]);
    if rs[0].decider == a {
      assert ProofLib.Filter((r: DecisionReceipt) => (r.decider == a), rs) == [rs[0]] + tailDec;
      ProofLib.FilterCons((r: DecisionReceipt) => r.status.Paid?, [rs[0]] + tailDec);
      assert ([rs[0]] + tailDec)[0] == rs[0];
      assert ([rs[0]] + tailDec)[1..] == tailDec;
    } else {
      assert ProofLib.Filter((r: DecisionReceipt) => (r.decider == a), rs) == tailDec;
      assert ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs) == ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs[1..]);
    }
  }
}

lemma ActorPaidAppend(rs: seq<DecisionReceipt>, r: DecisionReceipt, a: int)
  ensures actorPaidSoFar(rs + [r], a) == (if r.decider == a && r.status.Paid? then settlement__money_addAmounts(actorPaidSoFar(rs, a), r.amount) else actorPaidSoFar(rs, a))
{
  ActorPaidFilter(rs, a);
  ActorPaidFilter(rs + [r], a);
  ProofLib.FilterAppend((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs, r);
  var f := ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs);
  if r.decider == a && r.status.Paid? {
    assert ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs + [r]) == f + [r];
    ReceiptTotalAppend(f, r);
  } else {
    assert ProofLib.Filter((r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs + [r]) == f;
  }
}

lemma ApplyDecisionPreserves(acc: SettlementAcc, d: settlement__maintainerShare_Decision, deciders: seq<int>, exclusions: seq<settlement__payoutExclusions_Exclusion>, period: int, terms: FundTerms)
  requires activeTerms(terms)
  requires settlement__maintainerShare_countedDecision(d)
  requires d.decider in deciders
  requires settlement__money_validAmount(acc.fundSpent)
  requires settlement__money_compareAmounts(acc.fundSpent, terms.monthlyBudget) <= 0
  requires settlement__money_equalAmounts(receiptTotal(acc.receipts), acc.fundSpent)
  requires forall r :: r in acc.receipts ==> r.decider != r.author && r.decider > 0 && r.decider in deciders
  requires forall r :: r in acc.receipts ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in acc.receipts ==> (r.status.Paid? ==> settlement__money_equalAmounts(r.amount, terms.feePerDecision)) && (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero))
  requires forall r :: r in acc.receipts ==> (settlement__payoutExclusions_excludedIn(exclusions, r.decider, period) ==> !r.status.Paid?)
  requires forall a: int :: settlement__money_compareAmounts(actorPaidSoFar(acc.receipts, a), terms.maintainerCap) <= 0
  ensures var nxt := applyDecision(acc, d, exclusions, period, terms);
    settlement__money_validAmount(nxt.fundSpent)
    && settlement__money_compareAmounts(nxt.fundSpent, terms.monthlyBudget) <= 0
    && settlement__money_equalAmounts(receiptTotal(nxt.receipts), nxt.fundSpent)
    && (forall r :: r in nxt.receipts ==> r.decider != r.author && r.decider > 0 && r.decider in deciders)
    && (forall r :: r in nxt.receipts ==> settlement__money_validAmount(r.amount))
    && (forall r :: r in nxt.receipts ==> (r.status.Paid? ==> settlement__money_equalAmounts(r.amount, terms.feePerDecision)) && (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero)))
    && (forall r :: r in nxt.receipts ==> (settlement__payoutExclusions_excludedIn(exclusions, r.decider, period) ==> !r.status.Paid?))
    && (forall a: int :: settlement__money_compareAmounts(actorPaidSoFar(nxt.receipts, a), terms.maintainerCap) <= 0)
{
  var receipt := decideReceipt(d, acc.receipts, acc.fundSpent, exclusions, period, terms);
  var nxt := applyDecision(acc, d, exclusions, period, terms);
  ReceiptTotalValid(acc.receipts);
  ReceiptTotalAppend(acc.receipts, receipt);
  settlement__money_lawEqualReflexive_ensures(terms.feePerDecision);
  settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  if receipt.status.Paid? {
    settlement__money_lawAdditionValid_ensures(acc.fundSpent, receipt.amount);
    settlement__money_lawAddCongruence_ensures(receiptTotal(acc.receipts), acc.fundSpent, receipt.amount);
  } else {
    settlement__money_lawZeroIdentity_ensures(receiptTotal(acc.receipts));
    settlement__money_lawEqualSubstitution_ensures(receiptTotal(nxt.receipts), receiptTotal(acc.receipts), acc.fundSpent);
  }
  forall a: int
    ensures settlement__money_compareAmounts(actorPaidSoFar(nxt.receipts, a), terms.maintainerCap) <= 0
  {
    ActorPaidAppend(acc.receipts, receipt, a);
  }
}

lemma FoldSettlePreserves(acc: SettlementAcc, ds: seq<settlement__maintainerShare_Decision>, deciders: seq<int>, exclusions: seq<settlement__payoutExclusions_Exclusion>, period: int, terms: FundTerms)
  requires activeTerms(terms)
  requires forall d :: d in ds ==> settlement__maintainerShare_countedDecision(d) && d.decider in deciders
  requires settlement__money_validAmount(acc.fundSpent)
  requires settlement__money_compareAmounts(acc.fundSpent, terms.monthlyBudget) <= 0
  requires settlement__money_equalAmounts(receiptTotal(acc.receipts), acc.fundSpent)
  requires forall r :: r in acc.receipts ==> r.decider != r.author && r.decider > 0 && r.decider in deciders
  requires forall r :: r in acc.receipts ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in acc.receipts ==> (r.status.Paid? ==> settlement__money_equalAmounts(r.amount, terms.feePerDecision)) && (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero))
  requires forall r :: r in acc.receipts ==> (settlement__payoutExclusions_excludedIn(exclusions, r.decider, period) ==> !r.status.Paid?)
  requires forall a: int :: settlement__money_compareAmounts(actorPaidSoFar(acc.receipts, a), terms.maintainerCap) <= 0
  ensures var res := Std.Collections.Seq.FoldLeft((a: SettlementAcc, d: settlement__maintainerShare_Decision) => applyDecision(a, d, exclusions, period, terms), acc, ds);
    settlement__money_validAmount(res.fundSpent)
    && settlement__money_compareAmounts(res.fundSpent, terms.monthlyBudget) <= 0
    && settlement__money_equalAmounts(receiptTotal(res.receipts), res.fundSpent)
    && (forall r :: r in res.receipts ==> r.decider != r.author && r.decider > 0 && r.decider in deciders)
    && (forall r :: r in res.receipts ==> settlement__money_validAmount(r.amount))
    && (forall r :: r in res.receipts ==> (r.status.Paid? ==> settlement__money_equalAmounts(r.amount, terms.feePerDecision)) && (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero)))
    && (forall r :: r in res.receipts ==> (settlement__payoutExclusions_excludedIn(exclusions, r.decider, period) ==> !r.status.Paid?))
    && (forall a: int :: settlement__money_compareAmounts(actorPaidSoFar(res.receipts, a), terms.maintainerCap) <= 0)
  decreases |ds|
{
  if |ds| > 0 {
    ApplyDecisionPreserves(acc, ds[0], deciders, exclusions, period, terms);
    var nxt := applyDecision(acc, ds[0], exclusions, period, terms);
    FoldSettlePreserves(nxt, ds[1..], deciders, exclusions, period, terms);
  }
}

lemma DecidersDistinct(record: settlement__maintainerShare_DecisionRecord, period: int, repos: seq<int>)
  requires settlement__maintainerShare_validRecord(record, period, repos)
  ensures ProofLib.Distinct(record.deciders)
{
  ValidRecordDecidersFilter(record, period, repos);
  forall i, j | 0 <= i < j < |record.deciders|
    ensures record.deciders[i] != record.deciders[j]
  {
    if record.deciders[i] == record.deciders[j] {
      var a := record.deciders[i];
      assert a in record.deciders;
      assert |ProofLib.Filter((o: int) => (o == a), record.deciders)| == 1;
      ProofLib.FilterTwo((o: int) => (o == a), record.deciders, i, j);
    }
  }
}

lemma PayoutFromDeciders(deciders: seq<int>, receipts: seq<DecisionReceipt>, p: MaintainerPayout)
  requires p in maintainerPayouts(deciders, receipts)
  ensures p.actor in deciders
  ensures p == payoutForActor(p.actor, receipts)
  ensures exists r :: r in receipts && r.decider == p.actor && r.status.Paid?
{
  MaintainerPayoutsFilter(deciders, receipts);
  var pred := (a: int) => (exists r :: r in receipts && ((r.decider == a) && r.status.Paid?));
  var s_map := ProofLib.Filter(pred, deciders);
  assert |maintainerPayouts(deciders, receipts)| == |s_map|;
  var i :| 0 <= i < |s_map| && maintainerPayouts(deciders, receipts)[i] == p;
  assert p == payoutForActor(s_map[i], receipts);
  ProofLib.FilterMember(pred, deciders, s_map[i]);
}

lemma ReceiptTotalEqualsPaid(rs: seq<DecisionReceipt>)
  requires forall r :: r in rs ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in rs ==> (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero))
  ensures settlement__money_equalAmounts(receiptTotal(rs), receiptTotal(ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, rs)))
  decreases |rs|
{
  if |rs| == 0 {
    ProofLib.FilterNil((r: DecisionReceipt) => r.status.Paid?, rs);
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  } else {
    var prefix := rs[..|rs| - 1];
    var last := rs[|rs| - 1];
    assert rs == prefix + [last];
    ReceiptTotalEqualsPaid(prefix);
    ProofLib.FilterAppend((r: DecisionReceipt) => r.status.Paid?, prefix, last);
    ReceiptTotalAppend(prefix, last);
    ReceiptTotalValid(prefix);
    var paidPrefix := ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, prefix);
    forall r | r in paidPrefix
      ensures settlement__money_validAmount(r.amount)
    {
      ProofLib.FilterMember((r: DecisionReceipt) => r.status.Paid?, prefix, r);
    }
    ReceiptTotalValid(paidPrefix);
    if last.status.Paid? {
      assert ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, rs) == paidPrefix + [last];
      ReceiptTotalAppend(paidPrefix, last);
      settlement__money_lawAddCongruence_ensures(receiptTotal(prefix), receiptTotal(paidPrefix), last.amount);
    } else {
      assert ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, rs) == paidPrefix;
      settlement__money_lawAddCongruence_ensures(last.amount, settlement__money_zero, receiptTotal(prefix));
      settlement__money_lawZeroIdentity_ensures(receiptTotal(prefix));
      settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(receiptTotal(prefix), last.amount), settlement__money_addAmounts(receiptTotal(prefix), settlement__money_zero), receiptTotal(prefix));
      settlement__money_lawEqualSubstitution_ensures(receiptTotal(rs), receiptTotal(prefix), receiptTotal(paidPrefix));
    }
  }
}

lemma FilterPartitionSum(rs: seq<DecisionReceipt>, p1: DecisionReceipt -> bool, p2: DecisionReceipt -> bool)
  requires forall r :: r in rs ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in rs ==> !(p1(r) && p2(r))
  ensures settlement__money_equalAmounts(receiptTotal(ProofLib.Filter((r: DecisionReceipt) => p1(r) || p2(r), rs)), settlement__money_addAmounts(receiptTotal(ProofLib.Filter(p1, rs)), receiptTotal(ProofLib.Filter(p2, rs))))
  decreases |rs|
{
  if |rs| == 0 {
    ProofLib.FilterNil((r: DecisionReceipt) => p1(r) || p2(r), rs);
    ProofLib.FilterNil(p1, rs);
    ProofLib.FilterNil(p2, rs);
    settlement__money_lawZeroIdentity_ensures(settlement__money_zero);
    settlement__money_lawEqualSymmetric_ensures(settlement__money_addAmounts(settlement__money_zero, settlement__money_zero), settlement__money_zero);
  } else {
    var prefix := rs[..|rs| - 1];
    var last := rs[|rs| - 1];
    assert rs == prefix + [last];
    FilterPartitionSum(prefix, p1, p2);
    ProofLib.FilterAppend((r: DecisionReceipt) => p1(r) || p2(r), prefix, last);
    ProofLib.FilterAppend(p1, prefix, last);
    ProofLib.FilterAppend(p2, prefix, last);
    var f12 := ProofLib.Filter((r: DecisionReceipt) => p1(r) || p2(r), prefix);
    var f1 := ProofLib.Filter(p1, prefix);
    var f2 := ProofLib.Filter(p2, prefix);
    forall r | r in f12 ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember((r: DecisionReceipt) => p1(r) || p2(r), prefix, r); }
    forall r | r in f1 ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember(p1, prefix, r); }
    forall r | r in f2 ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember(p2, prefix, r); }
    ReceiptTotalValid(f12);
    ReceiptTotalValid(f1);
    ReceiptTotalValid(f2);
    var s12 := receiptTotal(f12);
    var s1 := receiptTotal(f1);
    var s2 := receiptTotal(f2);
    settlement__money_lawAdditionValid_ensures(s1, s2);
    if p1(last) {
      assert !p2(last);
      assert ProofLib.Filter((r: DecisionReceipt) => p1(r) || p2(r), rs) == f12 + [last];
      assert ProofLib.Filter(p1, rs) == f1 + [last];
      assert ProofLib.Filter(p2, rs) == f2;
      ReceiptTotalAppend(f12, last);
      ReceiptTotalAppend(f1, last);
      settlement__money_lawAddCongruence_ensures(s12, settlement__money_addAmounts(s1, s2), last.amount);
      settlement__money_lawAddAssociative_ensures(s1, s2, last.amount);
      settlement__money_lawAddCommutative_ensures(s2, last.amount);
      settlement__money_lawAddAssociative_ensures(s1, last.amount, s2);
      settlement__money_lawEqualSymmetric_ensures(settlement__money_addAmounts(settlement__money_addAmounts(s1, last.amount), s2), settlement__money_addAmounts(s1, settlement__money_addAmounts(last.amount, s2)));
      settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(settlement__money_addAmounts(s1, s2), last.amount), settlement__money_addAmounts(s1, settlement__money_addAmounts(s2, last.amount)), settlement__money_addAmounts(settlement__money_addAmounts(s1, last.amount), s2));
      settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(s12, last.amount), settlement__money_addAmounts(settlement__money_addAmounts(s1, s2), last.amount), settlement__money_addAmounts(settlement__money_addAmounts(s1, last.amount), s2));
    } else if p2(last) {
      assert ProofLib.Filter((r: DecisionReceipt) => p1(r) || p2(r), rs) == f12 + [last];
      assert ProofLib.Filter(p1, rs) == f1;
      assert ProofLib.Filter(p2, rs) == f2 + [last];
      ReceiptTotalAppend(f12, last);
      ReceiptTotalAppend(f2, last);
      settlement__money_lawAddCongruence_ensures(s12, settlement__money_addAmounts(s1, s2), last.amount);
      settlement__money_lawAddAssociative_ensures(s1, s2, last.amount);
      settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(s12, last.amount), settlement__money_addAmounts(settlement__money_addAmounts(s1, s2), last.amount), settlement__money_addAmounts(s1, settlement__money_addAmounts(s2, last.amount)));
    } else {
      assert ProofLib.Filter((r: DecisionReceipt) => p1(r) || p2(r), rs) == f12;
      assert ProofLib.Filter(p1, rs) == f1;
      assert ProofLib.Filter(p2, rs) == f2;
    }
  }
}

lemma MaintainerPayoutsAppend(deciders: seq<int>, a: int, receipts: seq<DecisionReceipt>)
  ensures maintainerPayouts(deciders + [a], receipts) == maintainerPayouts(deciders, receipts) + (if exists r :: r in receipts && r.decider == a && r.status.Paid? then [payoutForActor(a, receipts)] else [])
{
  MaintainerPayoutsFilter(deciders, receipts);
  MaintainerPayoutsFilter(deciders + [a], receipts);
  ProofLib.FilterAppend((a: int) => (exists r :: r in receipts && ((r.decider == a) && r.status.Paid?)), deciders, a);
}

lemma PayoutsConserveSubset(deciders: seq<int>, rs: seq<DecisionReceipt>, pAll: DecisionReceipt -> bool)
  requires ProofLib.Distinct(deciders)
  requires forall r :: r in rs ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in rs ==> pAll(r) == (r.status.Paid? && r.decider in deciders)
  ensures settlement__money_equalAmounts(payoutTotal(maintainerPayouts(deciders, rs)), receiptTotal(ProofLib.Filter(pAll, rs)))
  decreases |deciders|
{
  if |deciders| == 0 {
    MaintainerPayoutsFilter(deciders, rs);
    ProofLib.FilterNil((a: int) => (exists r :: r in rs && ((r.decider == a) && r.status.Paid?)), deciders);
    assert maintainerPayouts(deciders, rs) == [];
    ProofLib.FilterNone(pAll, rs);
    assert ProofLib.Filter(pAll, rs) == [];
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  } else {
    var prefix := deciders[..|deciders| - 1];
    var a := deciders[|deciders| - 1];
    assert deciders == prefix + [a];
    assert a !in prefix;
    var pPrefix := (r: DecisionReceipt) => r.status.Paid? && r.decider in prefix;
    var pActor := (r: DecisionReceipt) => r.status.Paid? && r.decider == a;
    PayoutsConserveSubset(prefix, rs, pPrefix);
    MaintainerPayoutsAppend(prefix, a, rs);
    ProofLib.FilterSamePredicate(pAll, (r: DecisionReceipt) => pPrefix(r) || pActor(r), rs);
    FilterPartitionSum(rs, pPrefix, pActor);
    PayoutAmountEqActorPaid(rs, a);
    ActorPaidFilter(rs, a);
    ProofLib.FilterSamePredicate(pActor, (r: DecisionReceipt) => ((r.decider == a) && r.status.Paid?), rs);
    assert payoutForActor(a, rs).amount == receiptTotal(ProofLib.Filter(pActor, rs));
    var fPrefix := ProofLib.Filter(pPrefix, rs);
    var fActor := ProofLib.Filter(pActor, rs);
    var fUnion := ProofLib.Filter((r: DecisionReceipt) => pPrefix(r) || pActor(r), rs);
    assert fUnion == ProofLib.Filter(pAll, rs);
    forall r | r in fPrefix ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember(pPrefix, rs, r); }
    forall r | r in fActor ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember(pActor, rs, r); }
    ReceiptTotalValid(fPrefix);
    ReceiptTotalValid(fActor);
    forall p | p in maintainerPayouts(prefix, rs)
      ensures settlement__money_validAmount(p.amount)
    {
      PayoutFromDeciders(prefix, rs, p);
      PayoutAmountEqActorPaid(rs, p.actor);
      ActorPaidFilter(rs, p.actor);
      var fP := ProofLib.Filter((r: DecisionReceipt) => ((r.decider == p.actor) && r.status.Paid?), rs);
      forall r | r in fP ensures settlement__money_validAmount(r.amount) { ProofLib.FilterMember((r: DecisionReceipt) => ((r.decider == p.actor) && r.status.Paid?), rs, r); }
      ReceiptTotalValid(fP);
    }
    PayoutTotalValid(maintainerPayouts(prefix, rs));
    if exists r :: r in rs && r.decider == a && r.status.Paid? {
      assert maintainerPayouts(deciders, rs) == maintainerPayouts(prefix, rs) + [payoutForActor(a, rs)];
      PayoutTotalAppend(maintainerPayouts(prefix, rs), payoutForActor(a, rs));
      assert payoutTotal(maintainerPayouts(deciders, rs)) == settlement__money_addAmounts(payoutTotal(maintainerPayouts(prefix, rs)), receiptTotal(fActor));
      settlement__money_lawAddCongruence_ensures(payoutTotal(maintainerPayouts(prefix, rs)), receiptTotal(fPrefix), receiptTotal(fActor));
      settlement__money_lawEqualSymmetric_ensures(receiptTotal(fUnion), settlement__money_addAmounts(receiptTotal(fPrefix), receiptTotal(fActor)));
      settlement__money_lawEqualSubstitution_ensures(payoutTotal(maintainerPayouts(deciders, rs)), settlement__money_addAmounts(receiptTotal(fPrefix), receiptTotal(fActor)), receiptTotal(fUnion));
    } else {
      assert maintainerPayouts(deciders, rs) == maintainerPayouts(prefix, rs);
      ProofLib.FilterNone(pActor, rs);
      assert fActor == [];
      assert receiptTotal(fActor) == settlement__money_zero;
      settlement__money_lawZeroIdentity_ensures(receiptTotal(fPrefix));
      settlement__money_lawEqualSymmetric_ensures(receiptTotal(fUnion), settlement__money_addAmounts(receiptTotal(fPrefix), settlement__money_zero));
      settlement__money_lawEqualSubstitution_ensures(receiptTotal(fUnion), settlement__money_addAmounts(receiptTotal(fPrefix), settlement__money_zero), receiptTotal(fPrefix));
      settlement__money_lawEqualSymmetric_ensures(receiptTotal(fUnion), receiptTotal(fPrefix));
      settlement__money_lawEqualSubstitution_ensures(payoutTotal(maintainerPayouts(prefix, rs)), receiptTotal(fPrefix), receiptTotal(fUnion));
    }
  }
}

lemma PayoutsConserveReceipts(deciders: seq<int>, rs: seq<DecisionReceipt>)
  requires ProofLib.Distinct(deciders)
  requires forall r :: r in rs ==> settlement__money_validAmount(r.amount)
  requires forall r :: r in rs ==> (!r.status.Paid? ==> settlement__money_equalAmounts(r.amount, settlement__money_zero))
  requires forall r :: r in rs ==> r.decider in deciders
  ensures settlement__money_equalAmounts(payoutTotal(maintainerPayouts(deciders, rs)), receiptTotal(rs))
{
  var pSub := (r: DecisionReceipt) => r.status.Paid? && r.decider in deciders;
  PayoutsConserveSubset(deciders, rs, pSub);
  ProofLib.FilterSamePredicate(pSub, (r: DecisionReceipt) => r.status.Paid?, rs);
  ReceiptTotalEqualsPaid(rs);
  settlement__money_lawEqualSymmetric_ensures(receiptTotal(rs), receiptTotal(ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, rs)));
  settlement__money_lawEqualSubstitution_ensures(payoutTotal(maintainerPayouts(deciders, rs)), receiptTotal(ProofLib.Filter((r: DecisionReceipt) => r.status.Paid?, rs)), receiptTotal(rs));
}
