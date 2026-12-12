// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"

lemma neutralize_ensures(text: string)
  ensures (|neutralize(text)| <= echoLimit)
  ensures isNeutral(neutralize(text))
{
  var t := boundedSource(text);
  NeutralizedFromFacts(t, 0);
  var n := neutralizedFrom(t, 0);
  var out := cut(n);
  assert neutralize(text) == out;
  forall k: int | 0 <= k < |out|
    ensures !unsafeAt(out, k)
  {
    if |n| > echoLimit {
      assert out == n[0..echoLimit] || out == n[0..echoLimit - 1];
      assert out == n[0..|out|];
      PrefixUnsafe(n, |out|, k);
    }
  }
  NeutralFromAll(out, 0);
}

lemma NeutralFromAll(s: string, i: int)
  requires 0 <= i <= |s|
  ensures neutralFrom(s, i) <==> (forall k: int :: i <= k < |s| ==> !unsafeAt(s, k))
  decreases |s| - i
{
  if i < |s| {
    NeutralFromAll(s, i + 1);
  }
}

lemma PrefixUnsafe(s: string, m: int, k: int)
  requires 0 <= k < m <= |s|
  ensures !unsafeAt(s, k) ==> !unsafeAt(s[0..m], k)
{
  var p := s[0..m];
  assert |p| == m;
  assert forall d: int :: 0 <= d < m ==> p[d] == s[d];
}

lemma ShiftUnsafe(p: string, r: string, j: int)
  requires 0 <= j < |r|
  ensures unsafeAt(p + r, |p| + j) ==> unsafeAt(r, j) || wwwDotAt(p + r, |p| + j) || ghHyphenAt(p + r, |p| + j)
  ensures 3 <= j ==> (wwwDotAt(p + r, |p| + j) <==> wwwDotAt(r, j))
  ensures 2 <= j ==> (ghHyphenAt(p + r, |p| + j) <==> ghHyphenAt(r, j))
{
  var s := p + r;
  assert |s| == |p| + |r|;
  assert forall d: int :: 0 <= d < |r| ==> s[|p| + d] == r[d];
}

lemma ZeroWidthSpaceIs()
  ensures |zeroWidthSpace| == 1
  ensures (zeroWidthSpace[0] as int) == 8203
{
}

lemma PieceFacts(t: string, i: int)
  requires 0 <= i < |t|
  ensures (t[i] as int) == 64 ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 64 && (piece(t, i)[1] as int) == 8203
  ensures (t[i] as int) == 60 ==> |piece(t, i)| == 4 && (piece(t, i)[0] as int) == 38 && (piece(t, i)[1] as int) == 108 && (piece(t, i)[2] as int) == 116 && (piece(t, i)[3] as int) == 59
  ensures (t[i] as int) == 93 && i + 1 < |t| && ((t[i + 1] as int) == 40 || (t[i + 1] as int) == 58) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 93 && (piece(t, i)[1] as int) == 32
  ensures (t[i] as int) == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47 ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 58 && (piece(t, i)[1] as int) == 8203
  ensures wwwDotAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 8203 && (piece(t, i)[1] as int) == 46
  ensures hashAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 35 && (piece(t, i)[1] as int) == 8203
  ensures ghHyphenAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 45 && (piece(t, i)[1] as int) == 8203
  ensures (t[i] as int) != 64 && (t[i] as int) != 60
    && !((t[i] as int) == 93 && i + 1 < |t| && ((t[i + 1] as int) == 40 || (t[i + 1] as int) == 58))
    && !((t[i] as int) == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47)
    && !wwwDotAt(t, i) && !hashAt(t, i) && !ghHyphenAt(t, i)
    ==> |piece(t, i)| == 1 && (piece(t, i)[0] as int) == (t[i] as int)
{
  ZeroWidthSpaceIs();
  var c := t[i] as int;
  if c == 64 {
    assert piece(t, i) == "@" + zeroWidthSpace;
    assert ("@"[0] as int) == 64;
  } else if c == 60 {
    assert piece(t, i) == "&lt;";
    assert ("&lt;"[0] as int) == 38;
    assert ("&lt;"[1] as int) == 108;
    assert ("&lt;"[2] as int) == 116;
    assert ("&lt;"[3] as int) == 59;
  } else if c == 93 && i + 1 < |t| && ((t[i + 1] as int) == 40 || (t[i + 1] as int) == 58) {
    assert piece(t, i) == "] ";
    assert ("] "[0] as int) == 93;
    assert ("] "[1] as int) == 32;
  } else if c == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47 {
    assert piece(t, i) == ":" + zeroWidthSpace;
    assert (":"[0] as int) == 58;
  } else if wwwDotAt(t, i) {
    assert piece(t, i) == zeroWidthSpace + ".";
    assert ("."[0] as int) == 46;
  } else if hashAt(t, i) {
    assert piece(t, i) == "#" + zeroWidthSpace;
    assert ("#"[0] as int) == 35;
  } else if ghHyphenAt(t, i) {
    assert piece(t, i) == "-" + zeroWidthSpace;
    assert ("-"[0] as int) == 45;
  } else {
    assert piece(t, i) == t[i..(i + 1)];
  }
}

lemma RunFacts(t: string, i: int)
  requires 0 <= i <= |t|
  ensures |neutralizedFrom(t, i)| > 0 && (neutralizedFrom(t, i)[0] as int) == 46
    ==> i < |t| && (t[i] as int) == 46 && !wwwDotAt(t, i)
  ensures |neutralizedFrom(t, i)| > 1
    && ((neutralizedFrom(t, i)[0] as int) == 87 || (neutralizedFrom(t, i)[0] as int) == 119)
    && (neutralizedFrom(t, i)[1] as int) == 46
    ==> i + 1 < |t| && ((t[i] as int) == 87 || (t[i] as int) == 119) && (t[i + 1] as int) == 46 && !wwwDotAt(t, i + 1)
  ensures |neutralizedFrom(t, i)| > 2
    && ((neutralizedFrom(t, i)[0] as int) == 87 || (neutralizedFrom(t, i)[0] as int) == 119)
    && ((neutralizedFrom(t, i)[1] as int) == 87 || (neutralizedFrom(t, i)[1] as int) == 119)
    && (neutralizedFrom(t, i)[2] as int) == 46
    ==> i + 2 < |t| && ((t[i] as int) == 87 || (t[i] as int) == 119) && ((t[i + 1] as int) == 87 || (t[i + 1] as int) == 119) && (t[i + 2] as int) == 46 && !wwwDotAt(t, i + 2)
  ensures |neutralizedFrom(t, i)| > 3 ==> !wwwDotAt(neutralizedFrom(t, i), 3)
  decreases |t| - i
{
  if i < |t| {
    RunFacts(t, i + 1);
    PieceFacts(t, i);
    ZeroWidthSpaceIs();
    var p := piece(t, i);
    var r := neutralizedFrom(t, i + 1);
    var n := neutralizedFrom(t, i);
    assert n == p + r;
    assert |n| == |p| + |r|;
    assert n[0] == p[0];
    if |p| == 1 {
      if |r| > 0 {
        assert n[1] == r[0];
      }
      if |r| > 1 {
        assert n[2] == r[1];
      }
      if |r| > 2 {
        assert n[3] == r[2];
      }
      if |n| > 3 && wwwDotAt(n, 3) {
        assert (t[i] as int) == 87 || (t[i] as int) == 119;
        assert wwwDotAt(t, i + 3);
      }
    }
  }
}

lemma JoinNoWwwDot(t: string, i: int, r: string)
  requires 0 <= i < |t|
  requires r == neutralizedFrom(t, i + 1)
  requires forall k: int :: 0 <= k < |r| ==> !unsafeAt(r, k)
  ensures forall k: int :: 0 <= k < |neutralizedFrom(t, i)| ==> !wwwDotAt(neutralizedFrom(t, i), k)
{
  PieceFacts(t, i);
  ZeroWidthSpaceIs();
  RunFacts(t, i);
  var p := piece(t, i);
  var n := neutralizedFrom(t, i);
  assert n == p + r;
  assert |n| == |p| + |r|;
  forall k: int | 0 <= k < |n|
    ensures !wwwDotAt(n, k)
  {
    if wwwDotAt(n, k) && k != 3 {
      if k - 3 >= |p| {
        ShiftUnsafe(p, r, k - |p|);
        assert !unsafeAt(r, k - |p|);
      } else {
        assert n[k - 3] == p[k - 3];
      }
    }
  }
}

lemma RunFactsGh(t: string, i: int)
  requires 0 <= i <= |t|
  ensures |neutralizedFrom(t, i)| > 0 && (neutralizedFrom(t, i)[0] as int) >= 48 && (neutralizedFrom(t, i)[0] as int) <= 57
    ==> i < |t| && (t[i] as int) >= 48 && (t[i] as int) <= 57
  ensures |neutralizedFrom(t, i)| > 1 && (neutralizedFrom(t, i)[0] as int) == 45
    && (neutralizedFrom(t, i)[1] as int) >= 48 && (neutralizedFrom(t, i)[1] as int) <= 57
    ==> i + 1 < |t| && (t[i] as int) == 45 && (t[i + 1] as int) >= 48 && (t[i + 1] as int) <= 57 && !ghHyphenAt(t, i)
  ensures |neutralizedFrom(t, i)| > 2
    && ((neutralizedFrom(t, i)[0] as int) == 72 || (neutralizedFrom(t, i)[0] as int) == 104)
    && (neutralizedFrom(t, i)[1] as int) == 45
    && (neutralizedFrom(t, i)[2] as int) >= 48 && (neutralizedFrom(t, i)[2] as int) <= 57
    ==> i + 2 < |t| && ((t[i] as int) == 72 || (t[i] as int) == 104) && (t[i + 1] as int) == 45 && (t[i + 2] as int) >= 48 && (t[i + 2] as int) <= 57 && !ghHyphenAt(t, i + 1)
  ensures |neutralizedFrom(t, i)| > 3
    && ((neutralizedFrom(t, i)[0] as int) == 71 || (neutralizedFrom(t, i)[0] as int) == 103)
    && ((neutralizedFrom(t, i)[1] as int) == 72 || (neutralizedFrom(t, i)[1] as int) == 104)
    && (neutralizedFrom(t, i)[2] as int) == 45
    && (neutralizedFrom(t, i)[3] as int) >= 48 && (neutralizedFrom(t, i)[3] as int) <= 57
    ==> i + 3 < |t| && ((t[i] as int) == 71 || (t[i] as int) == 103) && ((t[i + 1] as int) == 72 || (t[i + 1] as int) == 104) && (t[i + 2] as int) == 45 && (t[i + 3] as int) >= 48 && (t[i + 3] as int) <= 57 && !ghHyphenAt(t, i + 2)
  ensures |neutralizedFrom(t, i)| > 3 ==> !ghHyphenAt(neutralizedFrom(t, i), 2)
  decreases |t| - i
{
  if i < |t| {
    RunFactsGh(t, i + 1);
    PieceFacts(t, i);
    ZeroWidthSpaceIs();
    var p := piece(t, i);
    var r := neutralizedFrom(t, i + 1);
    var n := neutralizedFrom(t, i);
    assert n == p + r;
    assert |n| == |p| + |r|;
    assert n[0] == p[0];
    if |p| == 1 {
      if |r| > 0 {
        assert n[1] == r[0];
      }
      if |r| > 1 {
        assert n[2] == r[1];
      }
      if |r| > 2 {
        assert n[3] == r[2];
      }
      if |n| > 3 && ghHyphenAt(n, 2) {
        assert (t[i] as int) == 71 || (t[i] as int) == 103;
        assert ghHyphenAt(t, i + 2);
      }
    }
  }
}

lemma JoinNoGhHyphen(t: string, i: int, r: string)
  requires 0 <= i < |t|
  requires r == neutralizedFrom(t, i + 1)
  requires forall k: int :: 0 <= k < |r| ==> !unsafeAt(r, k)
  ensures forall k: int :: 0 <= k < |neutralizedFrom(t, i)| ==> !ghHyphenAt(neutralizedFrom(t, i), k)
{
  PieceFacts(t, i);
  ZeroWidthSpaceIs();
  RunFactsGh(t, i);
  var p := piece(t, i);
  var n := neutralizedFrom(t, i);
  assert n == p + r;
  assert |n| == |p| + |r|;
  forall k: int | 0 <= k < |n|
    ensures !ghHyphenAt(n, k)
  {
    if ghHyphenAt(n, k) && k != 2 {
      if k - 2 >= |p| {
        ShiftUnsafe(p, r, k - |p|);
        assert !unsafeAt(r, k - |p|);
      } else {
        assert n[k - 2] == p[k - 2];
      }
    }
  }
}

lemma NeutralizedFromFacts(t: string, i: int)
  requires 0 <= i <= |t|
  ensures i == |t| ==> |neutralizedFrom(t, i)| == 0
  ensures i < |t| ==> |neutralizedFrom(t, i)| > 0
  ensures i < |t| && (t[i] as int) == 60 ==> (neutralizedFrom(t, i)[0] as int) == 38
  ensures i < |t| && wwwDotAt(t, i) ==> (neutralizedFrom(t, i)[0] as int) == 8203
  ensures i < |t| && (t[i] as int) != 60 && !wwwDotAt(t, i) ==> (neutralizedFrom(t, i)[0] as int) == (t[i] as int)
  ensures i < |t| && (t[i] as int) == 47 ==> (|neutralizedFrom(t, i)| >= 2 <==> i + 1 < |t|)
  ensures i + 1 < |t| && (t[i] as int) == 47 && (t[i + 1] as int) == 60 ==> (neutralizedFrom(t, i)[1] as int) == 38
  ensures i + 1 < |t| && (t[i] as int) == 47 && (t[i + 1] as int) != 60 ==> (neutralizedFrom(t, i)[1] as int) == (t[i + 1] as int)
  ensures forall k: int :: 0 <= k < |neutralizedFrom(t, i)| ==> !unsafeAt(neutralizedFrom(t, i), k)
  decreases |t| - i
{
  if i < |t| {
    NeutralizedFromFacts(t, i + 1);
    PieceFacts(t, i);
    ZeroWidthSpaceIs();
    var p := piece(t, i);
    var r := neutralizedFrom(t, i + 1);
    JoinNoWwwDot(t, i, r);
    JoinNoGhHyphen(t, i, r);
    var n := neutralizedFrom(t, i);
    assert n == p + r;
    assert |n| == |p| + |r|;
    var c := t[i] as int;
    if c == 47 && i + 1 < |t| {
      assert !wwwDotAt(t, i + 1);
    }
    forall k: int | 0 <= k < |n|
      ensures !unsafeAt(n, k)
    {
      if k >= |p| {
        ShiftUnsafe(p, r, k - |p|);
      } else {
        assert n[k] == p[k];
        if k + 1 < |p| {
          assert n[k + 1] == p[k + 1];
        }
        if |p| == 1 {
          assert k == 0;
          if c == 35 && |n| > 1 {
            assert i + 1 < |t|;
            assert n[1] == r[0];
            assert (t[i + 1] as int) < 48 || (t[i + 1] as int) > 57;
          }
          if c == 93 && |n| > 1 {
            assert i + 1 < |t|;
            assert n[1] == r[0];
            assert (t[i + 1] as int) != 40 && (t[i + 1] as int) != 58;
          }
          if c == 58 && |n| > 2 && (n[1] as int) == 47 {
            assert n[1] == r[0];
            assert i + 1 < |t|;
            assert (t[i + 1] as int) == 47;
            assert |r| >= 2;
            assert i + 2 < |t|;
            assert n[2] == r[1];
            assert (t[i + 2] as int) != 47;
          }
        }
      }
    }
  }
}
