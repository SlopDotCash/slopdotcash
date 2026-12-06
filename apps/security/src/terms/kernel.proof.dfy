// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
lemma feeOnTop_ensures(award: int)
  requires (award > 0)
  ensures (1 <= feeOnTop(award))
  ensures (feeOnTop(award) <= award)
  ensures (((feeOnTop(award) - 1) * basisPointsScale) < (award * securityFeeOnTopBasisPoints))
  ensures ((award * securityFeeOnTopBasisPoints) <= (feeOnTop(award) * basisPointsScale))
{
  var x := award * securityFeeOnTopBasisPoints + basisPointsScale - 1;
  var r := x / basisPointsScale;
  assert basisPointsScale == 10000 && securityFeeOnTopBasisPoints == 1500;
  assert JSTruncDiv(x, basisPointsScale) == r;
  assert feeOnTop(award) == r;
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

lemma researcherShare_ensures(gross: int, full: bool)
  requires (gross > 0)
  requires (full || (JSRem(gross, 4) == 0))
  ensures (full ==> (researcherShare(gross, full) == gross))
  ensures (!(full) ==> ((researcherShare(gross, full) * 4) == (gross * 3)))
{
  if !full {
    assert JSRem(gross, 4) == gross % 4;
    assert JSTruncDiv(gross, 4) == gross / 4;
    assert gross == (gross / 4) * 4 + gross % 4;
  }
}

lemma platformShare_ensures(gross: int, full: bool)
  requires (gross > 0)
  requires (full || (JSRem(gross, 4) == 0))
  ensures (platformShare(gross, full) >= 0)
  ensures ((researcherShare(gross, full) + platformShare(gross, full)) == gross)
{
  if !full {
    assert JSRem(gross, 4) == gross % 4;
    assert JSTruncDiv(gross, 4) == gross / 4;
    assert gross == (gross / 4) * 4 + gross % 4;
  }
}
