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
  ensures unsafeAt(p + r, |p| + j) ==> unsafeAt(r, j) || wwwDotAt(p + r, |p| + j)
  ensures 3 <= j ==> (wwwDotAt(p + r, |p| + j) <==> wwwDotAt(r, j))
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
  ensures isLineBreak(t[i] as int) ==> |piece(t, i)| == 1 && (piece(t, i)[0] as int) == 32
  ensures (t[i] as int) == 64 ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 64 && (piece(t, i)[1] as int) == 8203
  ensures (t[i] as int) == 60 ==> |piece(t, i)| == 4 && (piece(t, i)[0] as int) == 38 && (piece(t, i)[1] as int) == 108 && (piece(t, i)[2] as int) == 116 && (piece(t, i)[3] as int) == 59
  ensures bracketAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 93 && (piece(t, i)[1] as int) == 32
  ensures (t[i] as int) == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47 ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 58 && (piece(t, i)[1] as int) == 8203
  ensures wwwDotAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 8203 && (piece(t, i)[1] as int) == 46
  ensures hashRefAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == 35 && (piece(t, i)[1] as int) == 8203
  ensures ghRefAt(t, i) ==> |piece(t, i)| == 2 && (piece(t, i)[0] as int) == (t[i] as int) && (piece(t, i)[1] as int) == 8203
  ensures !isLineBreak(t[i] as int) && (t[i] as int) != 64 && (t[i] as int) != 60
    && !bracketAt(t, i)
    && !((t[i] as int) == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47)
    && !wwwDotAt(t, i) && !hashRefAt(t, i) && !ghRefAt(t, i)
    ==> |piece(t, i)| == 1 && (piece(t, i)[0] as int) == (t[i] as int)
{
  ZeroWidthSpaceIs();
  var c := t[i] as int;
  if isLineBreak(c) {
    assert piece(t, i) == " ";
    assert (" "[0] as int) == 32;
  } else if c == 64 {
    assert piece(t, i) == "@" + zeroWidthSpace;
    assert ("@"[0] as int) == 64;
  } else if c == 60 {
    assert piece(t, i) == "&lt;";
    assert ("&lt;"[0] as int) == 38;
    assert ("&lt;"[1] as int) == 108;
    assert ("&lt;"[2] as int) == 116;
    assert ("&lt;"[3] as int) == 59;
  } else if bracketAt(t, i) {
    assert piece(t, i) == "] ";
    assert ("] "[0] as int) == 93;
    assert ("] "[1] as int) == 32;
  } else if c == 58 && i + 2 < |t| && (t[i + 1] as int) == 47 && (t[i + 2] as int) == 47 {
    assert piece(t, i) == ":" + zeroWidthSpace;
    assert (":"[0] as int) == 58;
  } else if wwwDotAt(t, i) {
    assert piece(t, i) == zeroWidthSpace + ".";
    assert ("."[0] as int) == 46;
  } else if hashRefAt(t, i) {
    assert piece(t, i) == "#" + zeroWidthSpace;
    assert ("#"[0] as int) == 35;
  } else if ghRefAt(t, i) {
    assert piece(t, i) == t[i..(i + 1)] + zeroWidthSpace;
    assert piece(t, i)[0] == t[i];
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
  requires forall k: int :: 1 <= k < |r| ==> !unsafeAt(r, k)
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

lemma NeutralizedFromFacts(t: string, i: int)
  requires 0 <= i <= |t|
  ensures i == |t| ==> |neutralizedFrom(t, i)| == 0
  ensures i < |t| ==> |neutralizedFrom(t, i)| > 0
  ensures i < |t| && (t[i] as int) == 60 ==> (neutralizedFrom(t, i)[0] as int) == 38
  ensures i < |t| && wwwDotAt(t, i) ==> (neutralizedFrom(t, i)[0] as int) == 8203
  ensures i < |t| && isLineBreak(t[i] as int) ==> (neutralizedFrom(t, i)[0] as int) == 32
  ensures i < |t| && (t[i] as int) != 60 && !wwwDotAt(t, i) && !isLineBreak(t[i] as int) ==> (neutralizedFrom(t, i)[0] as int) == (t[i] as int)
  ensures |neutralizedFrom(t, i)| > 0 && 48 <= (neutralizedFrom(t, i)[0] as int) && (neutralizedFrom(t, i)[0] as int) <= 57 ==> i < |t| && (neutralizedFrom(t, i)[0] as int) == (t[i] as int)
  ensures |neutralizedFrom(t, i)| > 0 && ((neutralizedFrom(t, i)[0] as int) == 72 || (neutralizedFrom(t, i)[0] as int) == 104 || (neutralizedFrom(t, i)[0] as int) == 45) ==> i < |t| && (neutralizedFrom(t, i)[0] as int) == (t[i] as int)
  ensures i < |t| && (t[i] as int) == 47 ==> (|neutralizedFrom(t, i)| >= 2 <==> i + 1 < |t|)
  ensures i + 1 < |t| && (t[i] as int) == 47 && (t[i + 1] as int) == 60 ==> (neutralizedFrom(t, i)[1] as int) == 38
  ensures i + 1 < |t| && (t[i] as int) == 47 && (t[i + 1] as int) != 60 ==> (neutralizedFrom(t, i)[1] as int) == (t[i + 1] as int)
  // From index 1 on the output carries its own preceding character; index 0
  // is safe when i == 0, but a suffix starting at a GH- inside a word
  // ("HIGH-123" from the G) only reads safe with that preceding character.
  ensures forall k: int :: (1 <= k < |neutralizedFrom(t, i)| || (i == 0 && 0 <= k < |neutralizedFrom(t, i)|)) ==> !unsafeAt(neutralizedFrom(t, i), k)
  decreases |t| - i
{
  if i < |t| {
    NeutralizedFromFacts(t, i + 1);
    PieceFacts(t, i);
    ZeroWidthSpaceIs();
    var p := piece(t, i);
    var r := neutralizedFrom(t, i + 1);
    JoinNoWwwDot(t, i, r);
    var n := neutralizedFrom(t, i);
    assert n == p + r;
    assert |n| == |p| + |r|;
    var c := t[i] as int;
    if c == 47 && i + 1 < |t| {
      assert !wwwDotAt(t, i + 1);
    }
    forall k: int | 1 <= k < |n| || (i == 0 && 0 <= k < |n|)
      ensures !unsafeAt(n, k)
    {
      if k > |p| {
        ShiftUnsafe(p, r, k - |p|);
      } else if k == |p| {
        // The boundary: r[0] may start a GH- that was inside a word in t
        // (preceding character t[i], a word character, piece(t, i) the
        // single character), in which case n[k - 1] is that word character
        // and ghRefAt(n, k) is false; every other unsafe shape at the
        // boundary is unsafe in r from index 1 or is wwwDotAt, excluded
        // by JoinNoWwwDot.
        ShiftUnsafe(p, r, 0);
        if ghRefAt(n, k) {
          assert !isWordChar(n[k - 1] as int);
          assert ghRefAt(t, i + 1);
          assert |piece(t, i + 1)| == 2;
        }
      } else {
        assert n[k] == p[k];
        if k + 1 < |p| {
          assert n[k + 1] == p[k + 1];
        }
        if |p| == 1 {
          assert k == 0;
          if c == 93 && |n| > 1 {
            assert i + 1 < |t|;
            assert n[1] == r[0];
            assert (t[i + 1] as int) != 40 && (t[i + 1] as int) != 58 && (t[i + 1] as int) != 91;
          }
          if c == 35 && |n| > 1 {
            assert i + 1 < |t|;
            assert n[1] == r[0];
            if 48 <= (n[1] as int) && (n[1] as int) <= 57 {
              assert (t[i + 1] as int) == (n[1] as int);
              assert hashRefAt(t, i);
              assert |p| == 2;
            }
          }
          if (c == 71 || c == 103) && |n| > 3 {
            assert n[1] == r[0];
            if ((n[1] as int) == 72 || (n[1] as int) == 104) && (n[2] as int) == 45 && 48 <= (n[3] as int) && (n[3] as int) <= 57 {
              assert i + 3 < |t|;
              assert (t[i + 1] as int) == (n[1] as int);
              PieceFacts(t, i + 1);
              assert piece(t, i + 1) == t[(i + 1)..(i + 2)];
              assert r == piece(t, i + 1) + neutralizedFrom(t, i + 2);
              assert n[2] == neutralizedFrom(t, i + 2)[0];
              NeutralizedFromFacts(t, i + 2);
              assert (t[i + 2] as int) == 45;
              PieceFacts(t, i + 2);
              assert piece(t, i + 2) == t[(i + 2)..(i + 3)];
              assert neutralizedFrom(t, i + 2) == piece(t, i + 2) + neutralizedFrom(t, i + 3);
              assert n[3] == neutralizedFrom(t, i + 3)[0];
              NeutralizedFromFacts(t, i + 3);
              assert (t[i + 3] as int) == (n[3] as int);
              if i == 0 || !isWordChar(t[i - 1] as int) {
                assert ghRefAt(t, i);
                assert |p| == 2;
              }
            }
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
