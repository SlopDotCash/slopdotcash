lemma ordinaryFeeBase_ensures(gross: int)
  ensures (ordinaryFeeBase(gross) >= 0)
  ensures ((gross <= 0) ==> (ordinaryFeeBase(gross) == 0))
  ensures ((gross > 0) ==> (ordinaryFeeBase(gross) <= gross))
  ensures ((gross > 0) ==> ((((ordinaryFeeBase(gross) - 1) * ordinaryFeeDivisor) < gross) && (gross <= (ordinaryFeeBase(gross) * ordinaryFeeDivisor))))
{
  if gross > 0 {
    var x := gross + ordinaryFeeDivisor - 1;
    assert ordinaryFeeDivisor > 0;
    assert JSTruncDiv(x, ordinaryFeeDivisor) == x / ordinaryFeeDivisor;
    assert ordinaryFeeBase(gross) == x / ordinaryFeeDivisor;
    assert x == (x / ordinaryFeeDivisor) * ordinaryFeeDivisor + x % ordinaryFeeDivisor;
  }
}

lemma ordinaryNetBase_ensures(gross: int)
  requires (gross >= 0)
  ensures (ordinaryNetBase(gross) >= 0)
  ensures (ordinaryNetBase(gross) <= gross)
  ensures ((ordinaryNetBase(gross) + ordinaryFeeBase(gross)) == gross)
{
  ordinaryFeeBase_ensures(gross);
}

lemma poolFeeBase_ensures(gross: int, month: int)
  ensures (poolFeeBase(gross, month) >= 0)
  ensures ((gross <= 0) ==> (poolFeeBase(gross, month) == 0))
  ensures ((gross > 0) ==> (poolFeeBase(gross, month) <= gross))
  ensures ((gross > 0) ==> ((((poolFeeBase(gross, month) - 1) * poolFeeDivisor(month)) < gross) && (gross <= (poolFeeBase(gross, month) * poolFeeDivisor(month)))))
  ensures ((poolFeeDivisor(month) == ordinaryFeeDivisor) ==> (poolFeeBase(gross, month) == ordinaryFeeBase(gross)))
{
  if gross > 0 {
    var d := poolFeeDivisor(month);
    var x := gross + d - 1;
    assert d == 10 || d == 50;
    assert JSTruncDiv(x, d) == x / d;
    assert poolFeeBase(gross, month) == x / d;
    assert x == (x / d) * d + x % d;
  }
}

lemma bountyFeeBase_ensures(gross: int)
  requires (gross > 0)
  requires (JSRem(gross, 4) == 0)
  ensures (bountyFeeBase(gross) > 0)
  ensures ((bountyFeeBase(gross) * 4) == gross)
  ensures ((gross - bountyFeeBase(gross)) == (3 * bountyFeeBase(gross)))
{
  assert JSRem(gross, 4) == gross % 4;
  assert JSTruncDiv(gross, 4) == gross / 4;
  assert gross == (gross / 4) * 4 + gross % 4;
}

lemma bountyResearcherBase_ensures(gross: int)
  requires (gross > 0)
  requires (JSRem(gross, 4) == 0)
  ensures (bountyResearcherBase(gross) > 0)
  ensures ((bountyResearcherBase(gross) * 4) == (3 * gross))
{
  assert JSRem(gross, 4) == gross % 4;
  assert JSTruncDiv(gross, 4) == gross / 4;
  assert gross == (gross / 4) * 4 + gross % 4;
}

lemma securityFeeOnTopBase_ensures(award: int)
  ensures (securityFeeOnTopBase(award) >= 0)
  ensures ((award <= 0) ==> (securityFeeOnTopBase(award) == 0))
  ensures ((award > 0) ==> ((1 <= securityFeeOnTopBase(award)) && (securityFeeOnTopBase(award) <= award)))
  ensures ((award > 0) ==> ((((securityFeeOnTopBase(award) - 1) * basisPointsScale) < (award * securityFeeOnTopBasisPoints)) && ((award * securityFeeOnTopBasisPoints) <= (securityFeeOnTopBase(award) * basisPointsScale))))
{
  if award > 0 {
    var x := award * securityFeeOnTopBasisPoints + basisPointsScale - 1;
    var r := x / basisPointsScale;
    assert basisPointsScale == 10000 && securityFeeOnTopBasisPoints == 1500;
    assert JSTruncDiv(x, basisPointsScale) == r;
    assert securityFeeOnTopBase(award) == r;
    assert x == r * basisPointsScale + x % basisPointsScale;
    assert 0 <= x % basisPointsScale < basisPointsScale;
    assert r * 10000 <= 1500 * award + 9999;
    assert 1500 * award + 9999 < r * 10000 + 10000;
    if r > award {
      assert r >= award + 1;
      assert r * 10000 >= award * 10000 + 10000;
      assert false;
    }
    if r < 1 {
      assert r <= 0;
      assert r * 10000 <= 0;
      assert false;
    }
  }
}

lemma sponsoredReservedBase_ensures(award: int)
  requires (award > 0)
  ensures (sponsoredReservedBase(award) > award)
  ensures ((sponsoredReservedBase(award) - securityFeeOnTopBase(award)) == award)
{
  securityFeeOnTopBase_ensures(award);
}

lemma onTopFeeAccepted_ensures(gross: int, fee: int)
  ensures (onTopFeeAccepted(gross, fee) <==> (((0 < fee) && (fee < gross)) && (fee == securityFeeOnTopBase((gross - fee)))))
{
}

lemma payoutFeeAccepted_ensures(gross: int, fee: int, bounty: bool, month: int)
  requires (gross > 0)
  ensures (payoutFeeAccepted(gross, fee, bounty, month) <==> (if bounty then ((JSRem(gross, 4) == 0) && ((fee * 4) == gross)) else (fee == poolFeeBase(gross, month))))
  ensures (payoutFeeAccepted(gross, fee, bounty, month) ==> ((0 <= fee) && (fee <= gross)))
{
  if !bounty {
    poolFeeBase_ensures(gross, month);
  }
}

lemma payoutAmountsAccepted_ensures(gross: int, fee: int, net: int, bounty: bool, month: int, maximum: int)
  ensures (payoutAmountsAccepted(gross, fee, net, bounty, month, maximum) <==> ((((gross > 0) && (gross <= maximum)) && payoutFeeAccepted(gross, fee, bounty, month)) && (gross == (fee + net))))
  ensures (payoutAmountsAccepted(gross, fee, net, bounty, month, maximum) ==> ((((0 <= fee) && (fee <= gross)) && (0 <= net)) && (net <= gross)))
{
  if gross > 0 {
    payoutFeeAccepted_ensures(gross, fee, bounty, month);
  }
}
