// The places are the numbers 0 to 36 in order.
lemma PresentationPlaces()
  ensures |decimalPlaces| == 37
  ensures forall i :: 0 <= i < 37 ==> decimalPlaces[i] == i
{
}

// From a place at or above the power on, the fold behind tenTo leaves its start unchanged.
lemma PresentationTenFoldRest(power: int, a: int, k: int)
  requires 0 <= k <= 37 && power <= k
  ensures Std.Collections.Seq.FoldLeft((product: int, place: int) => (if (place < power) then (product * 10) else product), a, decimalPlaces[k..]) == a
  decreases 37 - k
{
  PresentationPlaces();
  if k == 37 {
    assert decimalPlaces[k..] == [];
  } else {
    var s := decimalPlaces[k..];
    assert s[0] == k;
    assert s[1..] == decimalPlaces[k + 1..];
    PresentationTenFoldRest(power, a, k + 1);
  }
}

// From any place up to p on, raising the power from p to p + 1 multiplies the fold by ten.
lemma PresentationTenFoldStep(p: int, a: int, k: int)
  requires 0 <= k <= p < 36
  ensures Std.Collections.Seq.FoldLeft((product: int, place: int) => (if (place < (p + 1)) then (product * 10) else product), a, decimalPlaces[k..])
    == 10 * Std.Collections.Seq.FoldLeft((product: int, place: int) => (if (place < p) then (product * 10) else product), a, decimalPlaces[k..])
  decreases p - k
{
  PresentationPlaces();
  var s := decimalPlaces[k..];
  assert s[0] == k;
  assert s[1..] == decimalPlaces[k + 1..];
  if k == p {
    PresentationTenFoldRest(p + 1, a * 10, k + 1);
    PresentationTenFoldRest(p, a, k + 1);
  } else {
    PresentationTenFoldStep(p, a * 10, k + 1);
  }
}

lemma PresentationTenToZero()
  ensures tenTo(0) == 1
{
  PresentationTenFoldRest(0, 1, 0);
  assert decimalPlaces[0..] == decimalPlaces;
}

lemma PresentationTenToStep(p: int)
  requires 0 <= p < 36
  ensures tenTo(p + 1) == 10 * tenTo(p)
{
  PresentationTenFoldStep(p, 1, 0);
  assert decimalPlaces[0..] == decimalPlaces;
}

lemma PresentationTenToPositive(p: int)
  requires 0 <= p <= 36
  ensures tenTo(p) > 0
  decreases p
{
  if p == 0 {
    PresentationTenToZero();
  } else {
    PresentationTenToPositive(p - 1);
    PresentationTenToStep(p - 1);
  }
}

// Exact division: a multiple of x divides back to its factor with nothing left over.
lemma PresentationDivExact(x: int, m: int)
  requires x > 0 && m >= 0
  ensures (x * m) / x == m && (x * m) % x == 0
{
  var q := (x * m) / x;
  var rem := (x * m) % x;
  assert x * m == x * q + rem;
  assert x * (m - q) == rem;
  if m - q >= 1 {
    assert x * (m - q) >= x * 1;
  } else if m - q <= -1 {
    assert x * (m - q) <= x * -1;
  }
}

lemma PresentationQuotient(a: int, b: int)
  requires a >= 0 && b > 0
  ensures quotient_frontend__presentation(a, b) == a / b
  ensures remainder_frontend__presentation(a, b) == a % b
{
}

// The fold behind trailingZeros keeps the largest place, at most the decimals, at which the remainder is a multiple of that power.
lemma PresentationZerosFold(r: int, d: int, z0: int, k: int)
  requires 0 <= k <= 37 && 0 <= z0 && (k == 0 ==> z0 == 0) && (k > 0 ==> z0 < k)
  requires z0 <= d && belowScale(r, z0) == 0
  ensures z0 <= Std.Collections.Seq.FoldLeft((zeros: int, place: int) => (if ((place <= d) && (belowScale(r, place) == 0)) then place else zeros), z0, decimalPlaces[k..]) <= d
  ensures belowScale(r, Std.Collections.Seq.FoldLeft((zeros: int, place: int) => (if ((place <= d) && (belowScale(r, place) == 0)) then place else zeros), z0, decimalPlaces[k..])) == 0
  ensures forall x {:trigger belowScale(r, x)} :: k <= x < 37 && x <= d && belowScale(r, x) == 0 ==>
    x <= Std.Collections.Seq.FoldLeft((zeros: int, place: int) => (if ((place <= d) && (belowScale(r, place) == 0)) then place else zeros), z0, decimalPlaces[k..])
  decreases 37 - k
{
  PresentationPlaces();
  var f := (zeros: int, place: int) => (if ((place <= d) && (belowScale(r, place) == 0)) then place else zeros);
  if k == 37 {
    assert decimalPlaces[k..] == [];
    assert Std.Collections.Seq.FoldLeft(f, z0, decimalPlaces[k..]) == z0;
  } else {
    var s := decimalPlaces[k..];
    assert s[0] == k;
    assert s[1..] == decimalPlaces[k + 1..];
    var next := f(z0, k);
    assert Std.Collections.Seq.FoldLeft(f, z0, s) == Std.Collections.Seq.FoldLeft(f, next, decimalPlaces[k + 1..]);
    PresentationZerosFold(r, d, next, k + 1);
    var z := Std.Collections.Seq.FoldLeft(f, z0, s);
    forall x {:trigger belowScale(r, x)} | k <= x < 37 && x <= d && belowScale(r, x) == 0
      ensures x <= z
    {
      if x == k {
        assert next == k;
      }
    }
  }
}

lemma PresentationModLess(r: int, m: int)
  requires 0 < r < m
  ensures r % m == r
{
}

lemma PresentationTrailingZeros(r: int, d: int)
  requires 0 <= d <= 36 && 0 < r < tenTo(d)
  ensures 0 <= trailingZeros(r, d) < d
  ensures tenTo(trailingZeros(r, d)) > 0 && tenTo(trailingZeros(r, d) + 1) > 0
  ensures r % tenTo(trailingZeros(r, d)) == 0 && r % tenTo(trailingZeros(r, d) + 1) != 0
{
  hide *;
  PresentationTenToZero();
  PresentationQuotient(r, 1);
  assert belowScale(r, 0) == 0 by { reveal belowScale; }
  PresentationZerosFold(r, d, 0, 0);
  var z := trailingZeros(r, d);
  assert z == Std.Collections.Seq.FoldLeft((zeros: int, place: int) => (if ((place <= d) && (belowScale(r, place) == 0)) then place else zeros), 0, decimalPlaces[0..]) by {
    reveal trailingZeros;
    assert decimalPlaces[0..] == decimalPlaces;
  }
  assert 0 <= z <= d && belowScale(r, z) == 0;
  PresentationTenToPositive(z);
  PresentationTenToPositive(d);
  PresentationQuotient(r, tenTo(z));
  PresentationQuotient(r, tenTo(d));
  assert r % tenTo(z) == 0 by { reveal belowScale; }
  PresentationModLess(r, tenTo(d));
  assert belowScale(r, d) == r by { reveal belowScale; }
  assert z != d;
  PresentationTenToPositive(z + 1);
  PresentationQuotient(r, tenTo(z + 1));
  assert !(belowScale(r, z + 1) == 0);
  assert r % tenTo(z + 1) != 0 by { reveal belowScale; }
}

// Every remainder and quotient is taken with a positive power of ten.
lemma PresentationShown(units: int, decimals: int)
  requires units >= 0 && validDecimals(decimals)
  ensures tenTo(decimals) > 0
  ensures showAmount(units, decimals).whole == units / tenTo(decimals)
  ensures units % tenTo(decimals) == 0 ==> showAmount(units, decimals).fraction == 0 && showAmount(units, decimals).fractionDigits == 0
  ensures units % tenTo(decimals) != 0 ==>
    0 <= trailingZeros(units % tenTo(decimals), decimals) < decimals &&
    tenTo(trailingZeros(units % tenTo(decimals), decimals)) > 0 &&
    tenTo(trailingZeros(units % tenTo(decimals), decimals) + 1) > 0 &&
    showAmount(units, decimals).fractionDigits == decimals - trailingZeros(units % tenTo(decimals), decimals) &&
    showAmount(units, decimals).fraction == (units % tenTo(decimals)) / tenTo(trailingZeros(units % tenTo(decimals), decimals)) &&
    (units % tenTo(decimals)) % tenTo(trailingZeros(units % tenTo(decimals), decimals)) == 0 &&
    (units % tenTo(decimals)) % tenTo(trailingZeros(units % tenTo(decimals), decimals) + 1) != 0
{
  var T := tenTo(decimals);
  PresentationTenToPositive(decimals);
  PresentationQuotient(units, T);
  var r := units % T;
  assert belowScale(units, decimals) == r;
  assert scaledDown(units, decimals) == units / T;
  if r == 0 {
    PresentationQuotient(0, T);
    assert trailingZeros(r, decimals) == decimals;
  } else {
    PresentationTrailingZeros(r, decimals);
    var z := trailingZeros(r, decimals);
    PresentationQuotient(r, tenTo(z));
    assert scaledDown(r, z) == r / tenTo(z);
  }
}

// Division with a positive divisor splits a number into quotient and remainder.
lemma PresentationDivMod(a: int, b: int)
  requires b > 0
  ensures a == b * (a / b) + a % b
{
}

// Whole part times the scale plus fraction times its own scale gives back the units.
lemma lawShownAmountRoundTrips_ensures(units: int, decimals: int)
  ensures (lawShownAmountRoundTrips(units, decimals) == true)
{
  if units >= 0 && validDecimals(decimals) {
    PresentationShown(units, decimals);
    var T := tenTo(decimals);
    var r := units % T;
    var s := showAmount(units, decimals);
    var w := units / T;
    PresentationDivMod(units, T);
    assert s.whole == w;
    assert s.whole * T == T * w;
    if r == 0 {
      assert s.fraction == 0;
      assert s.fraction * tenTo(decimals - s.fractionDigits) == 0;
    } else {
      var z := trailingZeros(r, decimals);
      var P := tenTo(z);
      assert decimals - s.fractionDigits == z;
      PresentationDivMod(r, P);
      assert s.fraction == r / P;
      assert s.fraction * tenTo(decimals - s.fractionDigits) == s.fraction * P;
      assert s.fraction * P == P * (r / P);
      assert s.fraction * tenTo(decimals - s.fractionDigits) == r;
    }
    assert s.whole * T + s.fraction * tenTo(decimals - s.fractionDigits) == units;
  }
}

lemma lawNoTrailingFractionZero_ensures(units: int, decimals: int)
  ensures (lawNoTrailingFractionZero(units, decimals) == true)
{
  hide *;
  reveal lawNoTrailingFractionZero, validDecimals;
  if units >= 0 && validDecimals(decimals) && showAmount(units, decimals).fractionDigits > 0 {
    PresentationShown(units, decimals);
    var T := tenTo(decimals);
    var r := units % T;
    var s := showAmount(units, decimals);
    var z := trailingZeros(r, decimals);
    var P := tenTo(z);
    PresentationTenToPositive(z);
    PresentationTenToPositive(decimals);
    assert r != 0;
    assert s.fraction >= 0;
    PresentationQuotient(s.fraction, 10);
    if s.fraction % 10 == 0 {
      var m := s.fraction / 10;
      PresentationDivMod(s.fraction, 10);
      PresentationDivMod(r, P);
      assert s.fraction == 10 * m;
      assert r == P * s.fraction;
      assert r == (10 * P) * m;
      assert m >= 0;
      PresentationDivExact(10 * P, m);
      PresentationTenToStep(z);
      assert tenTo(z + 1) == 10 * P;
      assert false;
    }
  }
}

// spec/frontend/presentation.md, "A run of rows from one sender with one subject inside a section reads as one bundle"
lemma InboxBundleKeysAppend(bundles: seq<NoticeBundle>, last: NoticeBundle)
  ensures bundleKeys(bundles + [last]) == bundleKeys(bundles) + last.eventKeys
  ensures bundleUnread(bundles + [last]) == bundleUnread(bundles) + last.unread
{
  ProofLib.FoldLeftAppend((listed: seq<string>, each: NoticeBundle) => (listed + each.eventKeys), [], bundles, last);
  ProofLib.FoldLeftAppend((unread: int, each: NoticeBundle) => (unread + each.unread), 0, bundles, last);
}

lemma InboxBundleFold(rows: seq<InboxRow>)
  ensures bundleKeys(Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).closed)
    + Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.eventKeys
    == seq(|rows|, i_map requires 0 <= i_map < |rows| => var row := rows[i_map]; row.key)
  ensures bundleUnread(Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).closed)
    + Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.unread
    == rowsUnread(rows)
  ensures forall each :: each in Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).closed ==> |each.eventKeys| > 0
  ensures |Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.eventKeys| == 0
    ==> Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.unread == 0
  ensures forall each :: each in Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).closed && each.awaiting ==> |each.eventKeys| == 1
  ensures Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.awaiting ==> |Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows).open.eventKeys| == 1
  decreases |rows|
{
  if |rows| == 0 {
    assert bundleKeys([]) == [];
    assert bundleUnread([]) == 0;
    assert rowsUnread(rows) == 0;
  } else {
    var front := rows[..|rows| - 1];
    var last := rows[|rows| - 1];
    assert rows == front + [last];
    InboxBundleFold(front);
    var st := Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), front);
    ProofLib.FoldLeftAppend((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), front, last);
    ProofLib.FoldLeftAppend((unread: int, row: InboxRow) => (unread + unreadMark(row)), 0, front, last);
    InboxBundleKeysAppend(st.closed, st.open);
    var shown := seq(|rows|, i_map requires 0 <= i_map < |rows| => var row := rows[i_map]; row.key);
    var shownFront := seq(|front|, i_map requires 0 <= i_map < |front| => var row := front[i_map]; row.key);
    assert shown == shownFront + [last.key];
  }
}

lemma InboxBundleRun(rows: seq<InboxRow>)
  ensures bundleKeys(bundleRun(rows)) == seq(|rows|, i_map requires 0 <= i_map < |rows| => var row := rows[i_map]; row.key)
  ensures bundleUnread(bundleRun(rows)) == rowsUnread(rows)
  ensures forall each :: each in bundleRun(rows) ==> |each.eventKeys| > 0
  ensures forall each :: each in bundleRun(rows) && each.awaiting ==> |each.eventKeys| == 1
{
  InboxBundleFold(rows);
  var st := Std.Collections.Seq.FoldLeft((sofar: BundleRun, row: InboxRow) => joinRun(sofar, row), BundleRun([], noBundle), rows);
  InboxBundleKeysAppend(st.closed, st.open);
  if |st.open.eventKeys| == 0 {
    assert st.open.eventKeys == [];
    assert bundleKeys(st.closed) + st.open.eventKeys == bundleKeys(st.closed);
  }
}

lemma lawBundlesKeepEveryRowInOrder_ensures(rows: seq<InboxRow>)
  ensures (lawBundlesKeepEveryRowInOrder(rows) == true)
{
  InboxBundleRun(rows);
}

lemma lawBundlesKeepEveryUnreadMark_ensures(rows: seq<InboxRow>)
  ensures (lawBundlesKeepEveryUnreadMark(rows) == true)
{
  InboxBundleRun(rows);
}

lemma lawNoBundleIsEmpty_ensures(rows: seq<InboxRow>)
  ensures (lawNoBundleIsEmpty(rows) == true)
{
  InboxBundleRun(rows);
}

lemma lawAwaitingNoticeStandsAlone_ensures(rows: seq<InboxRow>)
  ensures (lawAwaitingNoticeStandsAlone(rows) == true)
{
  InboxBundleRun(rows);
}

// spec/frontend/presentation.md, "Rows fall into Today, Yesterday, This week and Earlier sections by the reader's calendar day, keeping the store's order"
lemma lawSectionBundlesKeepTheSectionRows_ensures(rows: seq<InboxRow>, inboxFilter: InboxFilter, nowMinute: int, day: DaySection)
  ensures (lawSectionBundlesKeepTheSectionRows(rows, inboxFilter, nowMinute, day) == true)
{
  InboxBundleRun(sectionRows(rows, inboxFilter, nowMinute, day));
}

// spec/frontend/presentation.md, "Marking read takes only the unread notices the filter shows"
lemma InboxShownUnreadOne(row: InboxRow, inboxFilter: InboxFilter)
  ensures shownUnreadKeys([row], inboxFilter) == (if inboxShows(inboxFilter, row) && row.unread then [row.key] else [])
{
  reveal Std.Collections.Seq.Filter();
  var p := (r: InboxRow) => (inboxShows(inboxFilter, r) && r.unread);
  assert [row][1..] == [];
  assert Std.Collections.Seq.Filter(p, [row][1..]) == [];
  assert Std.Collections.Seq.Filter(p, [row]) == (if p(row) then [row] else []) + Std.Collections.Seq.Filter(p, [row][1..]);
}

lemma lawMarkingSkipsHiddenRows_ensures(row: InboxRow, inboxFilter: InboxFilter)
  ensures (lawMarkingSkipsHiddenRows(row, inboxFilter) == true)
{
  InboxShownUnreadOne(row, inboxFilter);
}

lemma lawMarkingSkipsReadRows_ensures(row: InboxRow, inboxFilter: InboxFilter)
  ensures (lawMarkingSkipsReadRows(row, inboxFilter) == true)
{
  InboxShownUnreadOne(row, inboxFilter);
}

lemma lawMarkingTakesShownUnreadRows_ensures(row: InboxRow, inboxFilter: InboxFilter)
  ensures (lawMarkingTakesShownUnreadRows(row, inboxFilter) == true)
{
  InboxShownUnreadOne(row, inboxFilter);
}
