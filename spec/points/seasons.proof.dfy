// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"; spec/points/seasons.md, "A project counts in a season month only while its latest revision since the named one opts in"; spec/points/seasons.md, "A member's season Points are the counted accepted-work credit, less the recorded debits, of each counted project and month"; spec/points/seasons.md, "The season table ranks members by Points alone, and equal Points share a rank"; spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"; spec/points/seasons.md, "Each project's share is capped in basis points and excess redistributes to uncapped projects by Points"
lemma lawSeasonsNamedOnce_ensures(s: Season)
  ensures (lawSeasonsNamedOnce(s) == true)
{
  var xs := [s, s];
  var p := (t: Season) => (t.id == s.id);
  FilterTwo(p, s, s);
  assert |ProofLib.Filter(p, xs)| == 2;
  assert s in xs;
}

lemma lawRevisionWithoutOptInNeverCounts_ensures(s: Season, project: string, revision: int, month: int)
  ensures (lawRevisionWithoutOptInNeverCounts(s, project, revision, month) == true)
{
  var a := Admission(project, revision, month, false);
  FoldOne((best: Admission, x: Admission) => (if (((x.project == project) && (x.recordedMonth <= month)) && (x.revision > best.revision)) then x else best), noAdmission, a);
  assert !latestBy([a], project, month).optedIn;
}

lemma lawWithdrawalStopsTheMonth_ensures(s: Season, admissions: seq<Admission>, project: string, month: int)
  ensures (lawWithdrawalStopsTheMonth(s, admissions, project, month) == true)
{
  var prev := latestBy(admissions, project, month);
  var withdrawn := Admission(project, (prev.revision + 1), month, false);
  ProofLib.FoldLeftAppend((best: Admission, a: Admission) => (if (((a.project == project) && (a.recordedMonth <= month)) && (a.revision > best.revision)) then a else best), noAdmission, admissions, withdrawn);
  assert latestBy(admissions + [withdrawn], project, month) == withdrawn;
}

lemma lawEarlierRevisionNeverAdmits_ensures(s: Season, project: string, revision: int, month: int)
  ensures (lawEarlierRevisionNeverAdmits(s, project, revision, month) == true)
{
  var a := Admission(project, revision, month, true);
  FoldOne((best: Admission, x: Admission) => (if (((x.project == project) && (x.recordedMonth <= month)) && (x.revision > best.revision)) then x else best), noAdmission, a);
  var latest := latestBy([a], project, month);
  assert !latest.optedIn || latest.revision == revision;
}

lemma lawUncountedProjectAddsNothing_ensures(s: Season, admissions: seq<Admission>, buckets: seq<Bucket>, member: string, b: Bucket)
  ensures (lawUncountedProjectAddsNothing(s, admissions, buckets, member, b) == true)
{
  if !counted(s, admissions, b.project, b.month) {
    ProofLib.FoldLeftAppend((total: int, x: Bucket) => (total + (if ((x.member == member) && bucketCounts(s, admissions, x)) then bucketPoints(x) else 0)), 0, buckets, b);
  }
}

lemma lawMonthOutsideTheSeasonAddsNothing_ensures(s: Season, admissions: seq<Admission>, buckets: seq<Bucket>, member: string, b: Bucket)
  ensures (lawMonthOutsideTheSeasonAddsNothing(s, admissions, buckets, member, b) == true)
{
  if !inSeason(s, b.month) {
    assert !counted(s, admissions, b.project, b.month);
    ProofLib.FoldLeftAppend((total: int, x: Bucket) => (total + (if ((x.member == member) && bucketCounts(s, admissions, x)) then bucketPoints(x) else 0)), 0, buckets, b);
  }
}

lemma lawMorePointsNeverRankLower_ensures(totals: seq<int>, left: int, right: int)
  ensures (lawMorePointsNeverRankLower(totals, left, right) == true)
{
  if left > right {
    RankMonotone(totals, left, right);
  }
}

lemma RankMonotone(totals: seq<int>, left: int, right: int)
  requires left > right
  ensures Std.Collections.Seq.FoldLeft((count: int, total: int) => (count + (if (total > left) then 1 else 0)), 0, totals) <=
    Std.Collections.Seq.FoldLeft((count: int, total: int) => (count + (if (total > right) then 1 else 0)), 0, totals)
  decreases |totals|
{
  if |totals| == 0 {
  } else {
    var init := totals[..|totals| - 1];
    var last := totals[|totals| - 1];
    assert totals == init + [last];
    RankMonotone(init, left, right);
    ProofLib.FoldLeftAppend((count: int, total: int) => (count + (if (total > left) then 1 else 0)), 0, init, last);
    ProofLib.FoldLeftAppend((count: int, total: int) => (count + (if (total > right) then 1 else 0)), 0, init, last);
  }
}

lemma lawTallyKeepsOpenedAboveDecided_ensures(s: Season, admissions: seq<Admission>, pulls: seq<SeasonPull>, tool: string)
  ensures (lawTallyKeepsOpenedAboveDecided(s, admissions, pulls, tool) == true)
{
  var mine := toolPulls(s, admissions, pulls, tool);
  var mergedPred := (p: SeasonPull) => p.state.PullMerged?;
  var closedPred := (p: SeasonPull) => p.state.PullClosed?;
  DisjointFilterBound(mergedPred, closedPred, mine);
}

lemma DisjointFilterBound<T>(p: T -> bool, q: T -> bool, xs: seq<T>)
  requires forall x :: x in xs ==> !(p(x) && q(x))
  ensures |ProofLib.Filter(p, xs)| + |ProofLib.Filter(q, xs)| <= |xs|
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(p, xs);
    ProofLib.FilterNil(q, xs);
  } else {
    var init := xs[..|xs| - 1];
    var last := xs[|xs| - 1];
    assert xs == init + [last];
    DisjointFilterBound(p, q, init);
    ProofLib.FilterAppend(p, init, last);
    ProofLib.FilterAppend(q, init, last);
  }
}

lemma lawUncountedPullAddsNothing_ensures(s: Season, admissions: seq<Admission>, pulls: seq<SeasonPull>, tool: string, p: SeasonPull)
  ensures (lawUncountedPullAddsNothing(s, admissions, pulls, tool, p) == true)
{
  if !counted(s, admissions, p.project, p.month) {
    var pred := (x: SeasonPull) => (counted(s, admissions, x.project, x.month) && (tool in x.tools));
    ProofLib.FilterAppend(pred, pulls, p);
    assert toolPulls(s, admissions, pulls + [p], tool) == toolPulls(s, admissions, pulls, tool);
  }
}

lemma lawUnmergedPullBringsNoPoints_ensures(s: Season, admissions: seq<Admission>, pulls: seq<SeasonPull>, tool: string, p: SeasonPull)
  ensures (lawUnmergedPullBringsNoPoints(s, admissions, pulls, tool, p) == true)
{
  if !p.state.PullMerged? {
    var pred := (x: SeasonPull) => (counted(s, admissions, x.project, x.month) && (tool in x.tools));
    ProofLib.FilterAppend(pred, pulls, p);
    if pred(p) {
      assert toolPulls(s, admissions, pulls + [p], tool) == toolPulls(s, admissions, pulls, tool) + [p];
      ProofLib.FoldLeftAppend((total: int, x: SeasonPull) => (total + (if x.state.PullMerged? then x.points else 0)), 0, toolPulls(s, admissions, pulls, tool), p);
    } else {
      assert toolPulls(s, admissions, pulls + [p], tool) == toolPulls(s, admissions, pulls, tool);
    }
  }
}

lemma lawCapNeverExceedsPool_ensures(pool: int, capBps: int)
  ensures (lawCapNeverExceedsPool(pool, capBps) == true)
{
  if pool >= 0 && validCapBasisPoints(capBps) {
    if pool > 0 && capBps < 10000 {
      QuotientNonNeg(pool * capBps, 10000);
      QuotientUpper(pool * capBps, 10000, pool);
    }
  }
}

lemma lawZeroPointsGetsZeroShare_ensures(pool: int, capBps: int, entries: seq<ProjectPoints>)
  ensures (lawZeroPointsGetsZeroShare(pool, capBps, entries) == true)
{
  if pool >= 0 && validCapBasisPoints(capBps) && validProjectPoints(entries) {
    var shares := cappedSeasonShares(pool, capBps, entries);
    assert |shares| == |entries|;
    forall row | row in shares
      ensures exists e :: e in entries && e.project == row.project && (e.points == 0 ==> row.share == 0)
    {
      var idx :| 0 <= idx < |shares| && shares[idx] == row;
      var e := entries[idx];
      assert e in entries;
      assert row.project == e.project;
      if e.points == 0 {
        assert row.share == 0;
      }
    }
  }
}

lemma lawNoProjectExceedsCap_ensures(pool: int, capBps: int, entries: seq<ProjectPoints>)
  ensures (lawNoProjectExceedsCap(pool, capBps, entries) == true)
{
  if pool >= 0 && validCapBasisPoints(capBps) && validProjectPoints(entries) {
    lawCapNeverExceedsPool_ensures(pool, capBps);
    var cap := projectCap(pool, capBps);
    assert 0 <= cap <= pool;
    var shares := cappedSeasonShares(pool, capBps, entries);
    if pool > 0 && cap > 0 {
      ValidProjectsDistinct(entries);
      var settled := settleCaps(pool, cap, entries);
      SettleCapsFixedPoint(pool, cap, entries);
      var open := openEntries(entries, settled.capped);
      var openPoints := sumProjectPoints(open);
      var leftover := settled.remainingPool - openFloorTotal(settled.remainingPool, openPoints, open);
      OpenEntriesBridge(entries, settled.capped);
      forall row | row in shares
        ensures 0 <= row.share <= cap
      {
        var idx :| 0 <= idx < |shares| && shares[idx] == row;
        var e := entries[idx];
        assert row == settledShareOf(e, cap, settled, open, openPoints, leftover);
        if e.points <= 0 {
          assert row.share == 0;
        } else if e.project in settled.capped {
          assert row.share == cap;
        } else {
          ProofLib.FilterMember((x: ProjectPoints) => ((x.points > 0) && !((x.project in settled.capped))), entries, e);
          assert e in open;
          SumProjectPointsPositive(open, e);
          assert openPoints >= e.points > 0;
          if settled.remainingPool <= 0 {
            OpenFloorTotalZero(settled.remainingPool, openPoints, open);
            assert openFloor(settled.remainingPool, openPoints, e) == 0;
            assert leftover <= 0;
            assert openRemainderRank(settled.remainingPool, openPoints, e, open) >= 0;
            assert row.share == 0;
          } else {
            CapHitsBridge(settled, entries, cap);
            ProofLib.FilterMember((x: ProjectPoints) => ((x.points * settled.remainingPool) >= (cap * openPoints)), open, e);
            assert e.points * settled.remainingPool < cap * openPoints;
            QuotientNonNeg(settled.remainingPool * e.points, openPoints);
            QuotientStrictUpper(settled.remainingPool * e.points, openPoints, cap);
            assert 0 <= openFloor(settled.remainingPool, openPoints, e) <= cap - 1;
            assert 0 <= row.share <= cap;
          }
        }
      }
    }
  }
}

lemma lawCappedSharesNeverExceedPool_ensures(pool: int, capBps: int, entries: seq<ProjectPoints>)
  ensures (lawCappedSharesNeverExceedPool(pool, capBps, entries) == true)
{
  if pool >= 0 && validCapBasisPoints(capBps) && validProjectPoints(entries) {
    lawCapNeverExceedsPool_ensures(pool, capBps);
    var cap := projectCap(pool, capBps);
    var shares := cappedSeasonShares(pool, capBps, entries);
    if pool <= 0 || cap <= 0 {
      ShareTotalZero(shares);
      assert shareTotal(shares) == 0 <= pool;
    } else {
      ValidProjectsDistinct(entries);
      var settled := settleCaps(pool, cap, entries);
      SettleCapsFixedPoint(pool, cap, entries);
      var openPred := (e: ProjectPoints) => ((e.points > 0) && !((e.project in settled.capped)));
      var open := openEntries(entries, settled.capped);
      OpenEntriesBridge(entries, settled.capped);
      ProofLib.FilterSubset(openPred, entries);
      ProofLib.FilterKeepsDistinctBy(openPred, entries, (e: ProjectPoints) => e.project);
      var openPoints := sumProjectPoints(open);
      var floorSum := openFloorTotal(settled.remainingPool, openPoints, open);
      var leftover := settled.remainingPool - floorSum;
      OpenFloorTotalBound(settled.remainingPool, openPoints, open);
      assert floorSum <= settled.remainingPool;
      assert leftover >= 0;
      ShareTotalDecompose(entries, cap, settled, open, openPoints, leftover);
      OpenBonusBound(settled.remainingPool, openPoints, open, leftover);
      assert shares == seq(|entries|, i requires 0 <= i < |entries| => settledShareOf(entries[i], cap, settled, open, openPoints, leftover));
      assert shareTotal(shares) <= |settled.capped| * cap + floorSum + leftover;
      assert |settled.capped| * cap + settled.remainingPool == pool;
      assert shareTotal(shares) <= pool;
    }
  }
}

lemma lawCapRedistributesExcess_ensures(pool: int)
  ensures (lawCapRedistributesExcess(pool) == true)
{
  if pool == 1000 {
    var a := ProjectPoints(1, 70);
    var b := ProjectPoints(2, 25);
    var c := ProjectPoints(3, 5);
    var xs := [a, b, c];
    assert validCapBasisPoints(4000);
    FilterThree((other: ProjectPoints) => (other.project == a.project), a, b, c);
    FilterThree((other: ProjectPoints) => (other.project == b.project), a, b, c);
    FilterThree((other: ProjectPoints) => (other.project == c.project), a, b, c);
    ValidProjectsThree(a, b, c);
    assert validProjectPoints(xs);
    QuotientExact(400, 10000);
    assert projectCap(1000, 4000) == 400;
    var p0 := CapState([], 1000);
    OpenEntriesBridge(xs, []);
    FilterThree((e: ProjectPoints) => ((e.points > 0) && !((e.project in []))), a, b, c);
    assert openEntries(xs, []) == [a, b, c];
    FoldThree((acc: int, e: ProjectPoints) => (acc + e.points), 0, a, b, c);
    assert sumProjectPoints([a, b, c]) == 100;
    CapHitsBridge(p0, xs, 400);
    FilterThree((e: ProjectPoints) => ((e.points * 1000) >= (400 * 100)), a, b, c);
    assert capHits(p0, xs, 400) == [a];
    var p1 := capStep(p0, xs, 400);
    assert p1 == CapState([1], 600);
    OpenEntriesBridge(xs, [1]);
    FilterThree((e: ProjectPoints) => ((e.points > 0) && !((e.project in [1]))), a, b, c);
    assert openEntries(xs, [1]) == [b, c];
    FoldTwo((acc: int, e: ProjectPoints) => (acc + e.points), 0, b, c);
    assert sumProjectPoints([b, c]) == 30;
    CapHitsBridge(p1, xs, 400);
    FilterTwo((e: ProjectPoints) => ((e.points * 600) >= (400 * 30)), b, c);
    assert capHits(p1, xs, 400) == [b];
    var p2 := capStep(p1, xs, 400);
    assert p2 == CapState([1, 2], 200);
    OpenEntriesBridge(xs, [1, 2]);
    FilterThree((e: ProjectPoints) => ((e.points > 0) && !((e.project in [1, 2]))), a, b, c);
    assert openEntries(xs, [1, 2]) == [c];
    FoldOne((acc: int, e: ProjectPoints) => (acc + e.points), 0, c);
    assert sumProjectPoints([c]) == 5;
    CapHitsBridge(p2, xs, 400);
    FilterOne((e: ProjectPoints) => ((e.points * 200) >= (400 * 5)), c);
    assert capHits(p2, xs, 400) == [];
    assert capStep(p2, xs, 400) == p2;
    FoldThree((pass: CapState, unused: ProjectPoints) => capStep(pass, xs, 400), p0, a, b, c);
    assert settleCaps(1000, 400, xs) == p2;
    QuotientExact(200, 5);
    assert openFloor(200, 5, c) == 200;
    FoldOne((acc: int, e: ProjectPoints) => (acc + openFloor(200, 5, e)), 0, c);
    assert openFloorTotal(200, 5, [c]) == 200;
    assert cappedSeasonShares(1000, 4000, xs) == [ProjectShare(1, 400, true), ProjectShare(2, 400, true), ProjectShare(3, 200, false)];
  }
}

lemma QuotientNonNeg(a: int, b: int)
  requires a >= 0 && b > 0
  ensures quotient_points__seasons(a, b) >= 0
  ensures quotient_points__seasons(a, b) * b <= a
  ensures a < (quotient_points__seasons(a, b) + 1) * b
{
  var q := a / b;
  var r := a % b;
  assert a == q * b + r;
  assert 0 <= r < b;
  if q < 0 {
    assert q <= -1;
    assert q * b <= -b;
    assert q * b + r < 0;
  }
  assert q >= 0;
  assert MathAbs(a) == a;
  assert MathAbs(b) == b;
  assert JSFloorDiv(a, b) == q;
  assert quotient_points__seasons(a, b) == q;
  assert (q + 1) * b == q * b + b;
}

lemma QuotientUpper(a: int, b: int, bound: int)
  requires a >= 0 && b > 0 && a <= bound * b
  ensures quotient_points__seasons(a, b) <= bound
{
  QuotientNonNeg(a, b);
  var q := quotient_points__seasons(a, b);
  if q > bound {
    assert q >= bound + 1;
    assert q * b >= (bound + 1) * b;
    assert (bound + 1) * b == bound * b + b;
    assert q * b > bound * b;
  }
}

lemma QuotientStrictUpper(a: int, b: int, bound: int)
  requires a >= 0 && b > 0 && a < bound * b
  ensures quotient_points__seasons(a, b) <= bound - 1
{
  QuotientNonNeg(a, b);
  var q := quotient_points__seasons(a, b);
  if q >= bound {
    assert q * b >= bound * b;
  }
}

lemma QuotientExact(q: int, b: int)
  requires q >= 0 && b > 0
  ensures quotient_points__seasons(q * b, b) == q
{
  QuotientNonNeg(q * b, b);
  var got := quotient_points__seasons(q * b, b);
  if got < q {
    assert got + 1 <= q;
    assert (got + 1) * b <= q * b;
  } else if got > q {
    assert got >= q + 1;
    assert got * b >= (q + 1) * b;
    assert (q + 1) * b == q * b + b;
  }
}

lemma OpenEntriesBridge(entries: seq<ProjectPoints>, capped: seq<int>)
  ensures openEntries(entries, capped) == ProofLib.Filter((e: ProjectPoints) => ((e.points > 0) && !((e.project in capped))), entries)
{
}

lemma CapHitsBridge(pass: CapState, entries: seq<ProjectPoints>, cap: int)
  ensures capHits(pass, entries, cap) ==
    (if ((cap <= 0) || (sumProjectPoints(openEntries(entries, pass.capped)) <= 0)) || (pass.remainingPool <= 0) then []
     else ProofLib.Filter((e: ProjectPoints) => ((e.points * pass.remainingPool) >= (cap * sumProjectPoints(openEntries(entries, pass.capped)))), openEntries(entries, pass.capped)))
{
}

lemma ValidProjectsDistinct(entries: seq<ProjectPoints>)
  requires validProjectPoints(entries)
  ensures forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  ensures forall i :: 0 <= i < |entries| ==> entries[i].project > 0 && entries[i].points >= 0
{
  forall i, j | 0 <= i < |entries| && 0 <= j < |entries| && i != j
    ensures entries[i].project != entries[j].project
  {
    var a := entries[i];
    assert a in entries;
    var p := (other: ProjectPoints) => (other.project == a.project);
    assert |ProofLib.Filter(p, entries)| == 1;
    if entries[i].project == entries[j].project {
      if i < j {
        ProofLib.FilterTwo(p, entries, i, j);
      } else {
        ProofLib.FilterTwo(p, entries, j, i);
      }
      assert |ProofLib.Filter(p, entries)| >= 2;
    }
  }
}

lemma ValidProjectsThree(a: ProjectPoints, b: ProjectPoints, c: ProjectPoints)
  requires a.project > 0 && b.project > 0 && c.project > 0
  requires a.points >= 0 && b.points >= 0 && c.points >= 0
  requires a.project != b.project && a.project != c.project && b.project != c.project
  requires |ProofLib.Filter((other: ProjectPoints) => (other.project == a.project), [a, b, c])| == 1
  requires |ProofLib.Filter((other: ProjectPoints) => (other.project == b.project), [a, b, c])| == 1
  requires |ProofLib.Filter((other: ProjectPoints) => (other.project == c.project), [a, b, c])| == 1
  ensures validProjectPoints([a, b, c])
{
}

lemma SumProjectPointsNonNeg(xs: seq<ProjectPoints>)
  requires forall i :: 0 <= i < |xs| ==> xs[i].points >= 0
  ensures sumProjectPoints(xs) >= 0
  decreases |xs|
{
  if |xs| == 0 {
  } else {
    var init := xs[..|xs| - 1];
    var last := xs[|xs| - 1];
    assert xs == init + [last];
    SumProjectPointsNonNeg(init);
    ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + e.points), 0, init, last);
  }
}

lemma SumProjectPointsPositive(xs: seq<ProjectPoints>, e: ProjectPoints)
  requires forall i :: 0 <= i < |xs| ==> xs[i].points >= 0
  requires e in xs
  ensures sumProjectPoints(xs) >= e.points
  decreases |xs|
{
  var last := xs[|xs| - 1];
  var init := xs[..|xs| - 1];
  assert xs == init + [last];
  ProofLib.FoldLeftAppend((acc: int, x: ProjectPoints) => (acc + x.points), 0, init, last);
  if e == last {
    SumProjectPointsNonNeg(init);
  } else {
    assert e in init;
    SumProjectPointsPositive(init, e);
  }
}

lemma SumProjectPointsAppend(xs: seq<ProjectPoints>, last: ProjectPoints)
  ensures sumProjectPoints(xs + [last]) == sumProjectPoints(xs) + last.points
{
  ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + e.points), 0, xs, last);
}

lemma SumFilterUpper(p: ProjectPoints -> bool, xs: seq<ProjectPoints>)
  requires forall i :: 0 <= i < |xs| ==> xs[i].points >= 0
  ensures sumProjectPoints(ProofLib.Filter(p, xs)) <= sumProjectPoints(xs)
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(p, xs);
  } else {
    var init := xs[..|xs| - 1];
    var last := xs[|xs| - 1];
    assert xs == init + [last];
    SumFilterUpper(p, init);
    ProofLib.FilterAppend(p, init, last);
    SumProjectPointsAppend(init, last);
    if p(last) {
      assert ProofLib.Filter(p, xs) == ProofLib.Filter(p, init) + [last];
      SumProjectPointsAppend(ProofLib.Filter(p, init), last);
    } else {
      assert ProofLib.Filter(p, xs) == ProofLib.Filter(p, init);
      assert last.points >= 0;
    }
  }
}

lemma SumHitsLower(hits: seq<ProjectPoints>, rem: int, cap: int, openPoints: int)
  requires rem > 0 && cap > 0 && openPoints > 0
  requires forall i :: 0 <= i < |hits| ==> hits[i].points * rem >= cap * openPoints
  ensures sumProjectPoints(hits) * rem >= |hits| * cap * openPoints
  decreases |hits|
{
  if |hits| == 0 {
    assert sumProjectPoints(hits) == 0;
  } else {
    var init := hits[..|hits| - 1];
    var last := hits[|hits| - 1];
    assert hits == init + [last];
    SumHitsLower(init, rem, cap, openPoints);
    SumProjectPointsAppend(init, last);
    var prev := sumProjectPoints(init);
    assert (prev + last.points) * rem == prev * rem + last.points * rem;
    assert |hits| * cap == (|init| + 1) * cap;
    assert (|init| + 1) * cap == |init| * cap + cap;
    assert (|init| * cap + cap) * openPoints == (|init| * cap) * openPoints + cap * openPoints;
  }
}

lemma CapStepPreserves(pass: CapState, entries: seq<ProjectPoints>, pool: int, cap: int, k: int)
  requires pool > 0 && cap > 0 && k >= 0
  requires forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  requires forall i :: 0 <= i < |entries| ==> entries[i].project > 0 && entries[i].points >= 0
  requires forall id :: id in pass.capped ==> exists e :: e in entries && e.project == id && e.points > 0
  requires ProofLib.Distinct(pass.capped)
  requires pass.remainingPool == pool - |pass.capped| * cap
  requires pass.remainingPool >= 0
  requires |capHits(pass, entries, cap)| == 0 || |pass.capped| >= k
  ensures var next := capStep(pass, entries, cap);
    (forall id :: id in next.capped ==> exists e :: e in entries && e.project == id && e.points > 0) &&
    ProofLib.Distinct(next.capped) &&
    next.remainingPool == pool - |next.capped| * cap &&
    next.remainingPool >= 0 &&
    (|capHits(next, entries, cap)| == 0 || |next.capped| >= k + 1)
{
  var hits := capHits(pass, entries, cap);
  var next := capStep(pass, entries, cap);
  if |hits| == 0 {
    assert next == pass;
  } else {
    var open := openEntries(entries, pass.capped);
    var openPoints := sumProjectPoints(open);
    OpenEntriesBridge(entries, pass.capped);
    CapHitsBridge(pass, entries, cap);
    var openPred := (e: ProjectPoints) => ((e.points > 0) && !((e.project in pass.capped)));
    var hitPred := (e: ProjectPoints) => ((e.points * pass.remainingPool) >= (cap * openPoints));
    assert open == ProofLib.Filter(openPred, entries);
    assert hits == ProofLib.Filter(hitPred, open);
    ProofLib.FilterSubset(openPred, entries);
    ProofLib.FilterSubset(hitPred, open);
    forall i | 0 <= i < |open|
      ensures open[i].points > 0 && !(open[i].project in pass.capped)
    {
      ProofLib.FilterMember(openPred, entries, open[i]);
    }
    forall i | 0 <= i < |hits|
      ensures hits[i] in open && hits[i] in entries && hits[i].points > 0 && !(hits[i].project in pass.capped) && hits[i].points * pass.remainingPool >= cap * openPoints
    {
      ProofLib.FilterMember(hitPred, open, hits[i]);
      ProofLib.FilterMember(openPred, entries, hits[i]);
    }
    SumHitsLower(hits, pass.remainingPool, cap, openPoints);
    SumFilterUpper(hitPred, open);
    assert sumProjectPoints(hits) * pass.remainingPool <= openPoints * pass.remainingPool;
    assert |hits| * cap * openPoints <= openPoints * pass.remainingPool;
    assert |hits| * cap <= pass.remainingPool;
    ProofLib.FilterKeepsDistinctBy(openPred, entries, (e: ProjectPoints) => e.project);
    ProofLib.FilterKeepsDistinctBy(hitPred, open, (e: ProjectPoints) => e.project);
    var added := seq(|hits|, i requires 0 <= i < |hits| => hits[i].project);
    assert next.capped == pass.capped + added;
    assert ProofLib.Distinct(added);
    forall i, j | 0 <= i < |pass.capped| && 0 <= j < |added|
      ensures pass.capped[i] != added[j]
    {
      assert !(hits[j].project in pass.capped);
    }
    assert ProofLib.Distinct(next.capped);
    assert |next.capped| == |pass.capped| + |hits|;
    assert next.remainingPool == pool - |next.capped| * cap;
    assert next.remainingPool >= 0;
  }
}

lemma SettleCapsPrefix(pool: int, cap: int, entries: seq<ProjectPoints>, k: int)
  requires pool > 0 && cap > 0 && 0 <= k <= |entries|
  requires forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  requires forall i :: 0 <= i < |entries| ==> entries[i].project > 0 && entries[i].points >= 0
  ensures var st := Std.Collections.Seq.FoldLeft((pass: CapState, unused: ProjectPoints) => capStep(pass, entries, cap), CapState([], pool), entries[..k]);
    (forall id :: id in st.capped ==> exists e :: e in entries && e.project == id && e.points > 0) &&
    ProofLib.Distinct(st.capped) &&
    st.remainingPool == pool - |st.capped| * cap &&
    st.remainingPool >= 0 &&
    (|capHits(st, entries, cap)| == 0 || |st.capped| >= k)
  decreases k
{
  var f := (pass: CapState, unused: ProjectPoints) => capStep(pass, entries, cap);
  if k == 0 {
    assert entries[..0] == [];
  } else {
    SettleCapsPrefix(pool, cap, entries, k - 1);
    assert entries[..k] == entries[..k - 1] + [entries[k - 1]];
    ProofLib.FoldLeftAppend(f, CapState([], pool), entries[..k - 1], entries[k - 1]);
    var prev := Std.Collections.Seq.FoldLeft(f, CapState([], pool), entries[..k - 1]);
    CapStepPreserves(prev, entries, pool, cap, k - 1);
  }
}

lemma DistinctSubsetCard(xs: seq<int>, entries: seq<ProjectPoints>)
  requires ProofLib.Distinct(xs)
  requires forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  requires forall id :: id in xs ==> exists e :: e in entries && e.project == id
  ensures |xs| <= |entries|
  ensures |xs| == |entries| ==> forall e :: e in entries ==> e.project in xs
{
  var s1 := set id | id in xs;
  var projSeq := seq(|entries|, i requires 0 <= i < |entries| => entries[i].project);
  var s2 := set id | id in projSeq;
  DistinctCard(xs);
  DistinctCard(projSeq);
  forall id | id in s1
    ensures id in s2
  {
    var e :| e in entries && e.project == id;
    var idx :| 0 <= idx < |entries| && entries[idx] == e;
    assert projSeq[idx] == id;
  }
  assert s1 <= s2;
  ProofLib.SubsetCard(s1, s2);
  if |xs| == |entries| {
    forall e | e in entries
      ensures e.project in xs
    {
      var idx :| 0 <= idx < |entries| && entries[idx] == e;
      assert projSeq[idx] == e.project;
      assert e.project in s2;
      if !(e.project in s1) {
        assert s1 <= s2 - {e.project};
        ProofLib.SubsetCard(s1, s2 - {e.project});
        assert |s1| <= |s2| - 1;
      }
    }
  }
}

lemma DistinctCard(xs: seq<int>)
  requires ProofLib.Distinct(xs)
  ensures |set id | id in xs| == |xs|
  decreases |xs|
{
  if |xs| == 0 {
    assert (set id | id in xs) == {};
  } else {
    var init := xs[..|xs| - 1];
    var last := xs[|xs| - 1];
    assert xs == init + [last];
    DistinctCard(init);
    assert !(last in init);
    assert (set id | id in xs) == (set id | id in init) + {last};
  }
}

lemma SettleCapsFixedPoint(pool: int, cap: int, entries: seq<ProjectPoints>)
  requires pool > 0 && cap > 0
  requires forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  requires forall i :: 0 <= i < |entries| ==> entries[i].project > 0 && entries[i].points >= 0
  ensures var st := settleCaps(pool, cap, entries);
    (forall id :: id in st.capped ==> exists e :: e in entries && e.project == id && e.points > 0) &&
    ProofLib.Distinct(st.capped) &&
    st.remainingPool == pool - |st.capped| * cap &&
    st.remainingPool >= 0 &&
    |capHits(st, entries, cap)| == 0
{
  assert entries[..|entries|] == entries;
  SettleCapsPrefix(pool, cap, entries, |entries|);
  var st := settleCaps(pool, cap, entries);
  DistinctSubsetCard(st.capped, entries);
  if |capHits(st, entries, cap)| > 0 {
    assert |st.capped| == |entries|;
    OpenEntriesBridge(entries, st.capped);
    ProofLib.FilterNone((e: ProjectPoints) => ((e.points > 0) && !((e.project in st.capped))), entries);
    assert openEntries(entries, st.capped) == [];
    assert sumProjectPoints([]) == 0;
  }
}

lemma OpenFloorTotalZero(rem: int, openPoints: int, open: seq<ProjectPoints>)
  requires rem <= 0 || openPoints <= 0
  ensures openFloorTotal(rem, openPoints, open) == 0
  decreases |open|
{
  if |open| == 0 {
  } else {
    var init := open[..|open| - 1];
    var last := open[|open| - 1];
    assert open == init + [last];
    OpenFloorTotalZero(rem, openPoints, init);
    ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + openFloor(rem, openPoints, e)), 0, init, last);
  }
}

lemma OpenFloorTotalScaled(rem: int, openPoints: int, xs: seq<ProjectPoints>)
  requires rem >= 0 && openPoints > 0
  requires forall i :: 0 <= i < |xs| ==> xs[i].points >= 0
  ensures openFloorTotal(rem, openPoints, xs) * openPoints <= rem * sumProjectPoints(xs)
  decreases |xs|
{
  if |xs| == 0 {
  } else {
    var init := xs[..|xs| - 1];
    var last := xs[|xs| - 1];
    assert xs == init + [last];
    OpenFloorTotalScaled(rem, openPoints, init);
    ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + openFloor(rem, openPoints, e)), 0, init, last);
    ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + e.points), 0, init, last);
    var prevFloor := openFloorTotal(rem, openPoints, init);
    var lastFloor := openFloor(rem, openPoints, last);
    var prevPts := sumProjectPoints(init);
    assert (prevFloor + lastFloor) * openPoints == prevFloor * openPoints + lastFloor * openPoints;
    assert rem * (prevPts + last.points) == rem * prevPts + rem * last.points;
    if rem > 0 {
      QuotientNonNeg(rem * last.points, openPoints);
      assert lastFloor * openPoints <= rem * last.points;
    } else {
      assert lastFloor == 0;
    }
  }
}

lemma OpenFloorTotalBound(rem: int, openPoints: int, open: seq<ProjectPoints>)
  requires rem >= 0 && openPoints == sumProjectPoints(open)
  requires forall i :: 0 <= i < |open| ==> open[i].points >= 0
  ensures openFloorTotal(rem, openPoints, open) <= rem
{
  if openPoints <= 0 || rem == 0 {
    OpenFloorTotalZero(rem, openPoints, open);
  } else {
    OpenFloorTotalScaled(rem, openPoints, open);
    var total := openFloorTotal(rem, openPoints, open);
    if total > rem {
      assert total * openPoints > rem * openPoints;
    }
  }
}

lemma ShareTotalZero(shares: seq<ProjectShare>)
  requires forall i :: 0 <= i < |shares| ==> shares[i].share == 0
  ensures shareTotal(shares) == 0
  decreases |shares|
{
  if |shares| == 0 {
  } else {
    var init := shares[..|shares| - 1];
    var last := shares[|shares| - 1];
    assert shares == init + [last];
    ShareTotalZero(init);
    ProofLib.FoldLeftAppend((acc: int, row: ProjectShare) => (acc + row.share), 0, init, last);
  }
}

lemma RankDistinct(rem: int, openPoints: int, open: seq<ProjectPoints>, a: ProjectPoints, b: ProjectPoints)
  requires a in open && b in open && a.project != b.project
  ensures openRemainderRank(rem, openPoints, a, open) != openRemainderRank(rem, openPoints, b, open)
{
  var ra := openRemainder(rem, openPoints, a);
  var rb := openRemainder(rem, openPoints, b);
  var pa := (other: ProjectPoints) => ((openRemainder(rem, openPoints, other) > ra) || ((openRemainder(rem, openPoints, other) == ra) && (other.project < a.project)));
  var pb := (other: ProjectPoints) => ((openRemainder(rem, openPoints, other) > rb) || ((openRemainder(rem, openPoints, other) == rb) && (other.project < b.project)));
  if ra > rb || (ra == rb && a.project < b.project) {
    assert pb(a) && !pa(a);
    ProofLib.FilterImpLength(pa, pb, open);
    var idx :| 0 <= idx < |open| && open[idx] == a;
    FilterStrictImp(pa, pb, open, idx);
    assert |ProofLib.Filter(pa, open)| < |ProofLib.Filter(pb, open)|;
  } else {
    assert pa(b) && !pb(b);
    ProofLib.FilterImpLength(pb, pa, open);
    var idx :| 0 <= idx < |open| && open[idx] == b;
    FilterStrictImp(pb, pa, open, idx);
    assert |ProofLib.Filter(pb, open)| < |ProofLib.Filter(pa, open)|;
  }
}

lemma FilterStrictImp<T>(p: T -> bool, q: T -> bool, xs: seq<T>, idx: int)
  requires 0 <= idx < |xs|
  requires forall x :: x in xs && p(x) ==> q(x)
  requires !p(xs[idx]) && q(xs[idx])
  ensures |ProofLib.Filter(p, xs)| < |ProofLib.Filter(q, xs)|
  decreases |xs|
{
  var init := xs[..|xs| - 1];
  var last := xs[|xs| - 1];
  assert xs == init + [last];
  ProofLib.FilterAppend(p, init, last);
  ProofLib.FilterAppend(q, init, last);
  if idx == |xs| - 1 {
    ProofLib.FilterImpLength(p, q, init);
  } else {
    FilterStrictImp(p, q, init, idx);
  }
}

lemma OpenBonusBound(rem: int, openPoints: int, open: seq<ProjectPoints>, leftover: int)
  requires leftover >= 0
  requires forall i, j :: 0 <= i < |open| && 0 <= j < |open| && i != j ==> open[i].project != open[j].project
  ensures |ProofLib.Filter((e: ProjectPoints) => openRemainderRank(rem, openPoints, e, open) < leftover, open)| <= leftover
{
  var pred := (e: ProjectPoints) => openRemainderRank(rem, openPoints, e, open) < leftover;
  var winners := ProofLib.Filter(pred, open);
  ProofLib.FilterKeepsDistinctBy(pred, open, (e: ProjectPoints) => e.project);
  ProofLib.FilterSubset(pred, open);
  var ranks := seq(|winners|, i requires 0 <= i < |winners| => openRemainderRank(rem, openPoints, winners[i], open));
  forall i, j | 0 <= i < |ranks| && 0 <= j < |ranks| && i != j
    ensures ranks[i] != ranks[j]
  {
    assert winners[i].project != winners[j].project;
    RankDistinct(rem, openPoints, open, winners[i], winners[j]);
  }
  assert ProofLib.Distinct(ranks);
  var range := seq(leftover, i => i);
  assert ProofLib.Distinct(range);
  DistinctCard(ranks);
  DistinctCard(range);
  var s1 := set r | r in ranks;
  var s2 := set r | r in range;
  forall r | r in s1
    ensures r in s2
  {
    var i :| 0 <= i < |ranks| && ranks[i] == r;
    ProofLib.FilterMember(pred, open, winners[i]);
    assert 0 <= r < leftover;
    assert range[r] == r;
  }
  assert s1 <= s2;
  ProofLib.SubsetCard(s1, s2);
}

lemma ShareTotalDecomposePrefix(entries: seq<ProjectPoints>, cap: int, capPass: CapState, open: seq<ProjectPoints>, openPoints: int, leftover: int, prefix: seq<ProjectPoints>)
  requires cap >= 0 && leftover >= 0
  requires forall i :: 0 <= i < |prefix| ==> prefix[i] in entries
  requires forall i, j :: 0 <= i < |prefix| && 0 <= j < |prefix| && i != j ==> prefix[i].project != prefix[j].project
  ensures var shares := seq(|prefix|, i requires 0 <= i < |prefix| => settledShareOf(prefix[i], cap, capPass, open, openPoints, leftover));
    var cappedIn := ProofLib.Filter((e: ProjectPoints) => ((e.points > 0) && (e.project in capPass.capped)), prefix);
    var openIn := ProofLib.Filter((e: ProjectPoints) => ((e.points > 0) && !((e.project in capPass.capped))), prefix);
    var bonusIn := ProofLib.Filter((e: ProjectPoints) => openRemainderRank(capPass.remainingPool, openPoints, e, open) < leftover, openIn);
    shareTotal(shares) == |cappedIn| * cap + openFloorTotal(capPass.remainingPool, openPoints, openIn) + |bonusIn|
  decreases |prefix|
{
  var cappedPred := (e: ProjectPoints) => ((e.points > 0) && (e.project in capPass.capped));
  var openPred := (e: ProjectPoints) => ((e.points > 0) && !((e.project in capPass.capped)));
  var bonusPred := (e: ProjectPoints) => openRemainderRank(capPass.remainingPool, openPoints, e, open) < leftover;
  if |prefix| == 0 {
    ProofLib.FilterNil(cappedPred, prefix);
    ProofLib.FilterNil(openPred, prefix);
    ProofLib.FilterNil(bonusPred, []);
  } else {
    var init := prefix[..|prefix| - 1];
    var last := prefix[|prefix| - 1];
    assert prefix == init + [last];
    ShareTotalDecomposePrefix(entries, cap, capPass, open, openPoints, leftover, init);
    var row := settledShareOf(last, cap, capPass, open, openPoints, leftover);
    var shares := seq(|prefix|, i requires 0 <= i < |prefix| => settledShareOf(prefix[i], cap, capPass, open, openPoints, leftover));
    var initShares := seq(|init|, i requires 0 <= i < |init| => settledShareOf(init[i], cap, capPass, open, openPoints, leftover));
    assert shares == initShares + [row];
    ProofLib.FoldLeftAppend((acc: int, r: ProjectShare) => (acc + r.share), 0, initShares, row);
    ProofLib.FilterAppend(cappedPred, init, last);
    ProofLib.FilterAppend(openPred, init, last);
    var cappedInit := ProofLib.Filter(cappedPred, init);
    var openInit := ProofLib.Filter(openPred, init);
    var bonusInit := ProofLib.Filter(bonusPred, openInit);
    var cappedIn := ProofLib.Filter(cappedPred, prefix);
    var openIn := ProofLib.Filter(openPred, prefix);
    var bonusIn := ProofLib.Filter(bonusPred, openIn);
    if last.points <= 0 {
      assert !cappedPred(last) && !openPred(last);
      assert cappedIn == cappedInit;
      assert openIn == openInit;
      assert bonusIn == bonusInit;
      assert row.share == 0;
    } else if last.project in capPass.capped {
      assert cappedPred(last) && !openPred(last);
      assert cappedIn == cappedInit + [last];
      assert openIn == openInit;
      assert bonusIn == bonusInit;
      assert |cappedIn| == |cappedInit| + 1;
      assert (|cappedInit| + 1) * cap == |cappedInit| * cap + cap;
      assert row.share == cap;
    } else {
      assert !cappedPred(last) && openPred(last);
      assert cappedIn == cappedInit;
      assert openIn == openInit + [last];
      ProofLib.FoldLeftAppend((acc: int, e: ProjectPoints) => (acc + openFloor(capPass.remainingPool, openPoints, e)), 0, openInit, last);
      ProofLib.FilterAppend(bonusPred, openInit, last);
      if bonusPred(last) {
        assert bonusIn == bonusInit + [last];
        assert row.share == openFloor(capPass.remainingPool, openPoints, last) + 1;
      } else {
        assert bonusIn == bonusInit;
        assert row.share == openFloor(capPass.remainingPool, openPoints, last);
      }
    }
  }
}

lemma ShareTotalDecompose(entries: seq<ProjectPoints>, cap: int, capPass: CapState, open: seq<ProjectPoints>, openPoints: int, leftover: int)
  requires cap >= 0 && leftover >= 0
  requires open == openEntries(entries, capPass.capped)
  requires ProofLib.Distinct(capPass.capped)
  requires forall i, j :: 0 <= i < |entries| && 0 <= j < |entries| && i != j ==> entries[i].project != entries[j].project
  ensures var shares := seq(|entries|, i requires 0 <= i < |entries| => settledShareOf(entries[i], cap, capPass, open, openPoints, leftover));
    var bonusIn := ProofLib.Filter((e: ProjectPoints) => openRemainderRank(capPass.remainingPool, openPoints, e, open) < leftover, open);
    shareTotal(shares) <= |capPass.capped| * cap + openFloorTotal(capPass.remainingPool, openPoints, open) + |bonusIn|
{
  ShareTotalDecomposePrefix(entries, cap, capPass, open, openPoints, leftover, entries);
  OpenEntriesBridge(entries, capPass.capped);
  var cappedPred := (e: ProjectPoints) => ((e.points > 0) && (e.project in capPass.capped));
  var cappedIn := ProofLib.Filter(cappedPred, entries);
  ProofLib.FilterKeepsDistinctBy(cappedPred, entries, (e: ProjectPoints) => e.project);
  ProofLib.FilterSubset(cappedPred, entries);
  var ids := seq(|cappedIn|, i requires 0 <= i < |cappedIn| => cappedIn[i].project);
  assert ProofLib.Distinct(ids);
  DistinctCard(ids);
  DistinctCard(capPass.capped);
  var s1 := set id | id in ids;
  var s2 := set id | id in capPass.capped;
  forall id | id in s1
    ensures id in s2
  {
    var i :| 0 <= i < |ids| && ids[i] == id;
    ProofLib.FilterMember(cappedPred, entries, cappedIn[i]);
  }
  ProofLib.SubsetCard(s1, s2);
  assert |cappedIn| <= |capPass.capped|;
}

lemma FoldOne<T, A>(f: (A, T) -> A, z: A, a: T)
  ensures Std.Collections.Seq.FoldLeft(f, z, [a]) == f(z, a)
{
  assert [a] == [] + [a];
  ProofLib.FoldLeftAppend(f, z, [], a);
}

lemma FoldTwo<T, A>(f: (A, T) -> A, z: A, a: T, b: T)
  ensures Std.Collections.Seq.FoldLeft(f, z, [a, b]) == f(f(z, a), b)
{
  assert [a, b] == [a] + [b];
  FoldOne(f, z, a);
  ProofLib.FoldLeftAppend(f, z, [a], b);
}

lemma FoldThree<T, A>(f: (A, T) -> A, z: A, a: T, b: T, c: T)
  ensures Std.Collections.Seq.FoldLeft(f, z, [a, b, c]) == f(f(f(z, a), b), c)
{
  assert [a, b, c] == [a, b] + [c];
  FoldTwo(f, z, a, b);
  ProofLib.FoldLeftAppend(f, z, [a, b], c);
}

lemma FilterOne<T>(p: T -> bool, a: T)
  ensures ProofLib.Filter(p, [a]) == (if p(a) then [a] else [])
{
  assert [a] == [] + [a];
  ProofLib.FilterNil(p, []);
  ProofLib.FilterAppend(p, [], a);
}

lemma FilterTwo<T>(p: T -> bool, a: T, b: T)
  ensures ProofLib.Filter(p, [a, b]) == (if p(a) then [a] else []) + (if p(b) then [b] else [])
{
  assert [a, b] == [a] + [b];
  FilterOne(p, a);
  ProofLib.FilterAppend(p, [a], b);
}

lemma FilterThree<T>(p: T -> bool, a: T, b: T, c: T)
  ensures ProofLib.Filter(p, [a, b, c]) == (if p(a) then [a] else []) + (if p(b) then [b] else []) + (if p(c) then [c] else [])
{
  assert [a, b, c] == [a, b] + [c];
  FilterTwo(p, a, b);
  ProofLib.FilterAppend(p, [a, b], c);
}
