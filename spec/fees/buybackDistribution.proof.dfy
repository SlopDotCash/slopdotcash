// spec/fees/buybackDistribution.md, "The month's amount is split across projects by weight, and no project receives more than the cap"
lemma ZeroNotPositive()
  ensures settlement__money_validAmount(settlement__money_zero)
  ensures !settlement__money_positiveAmount(settlement__money_zero)
{
  settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
}

lemma FoldAddValid<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, init: seq<int>, xs: seq<T>)
  requires forall a, x :: f(a, x) == settlement__money_addAmounts(a, g(x))
  requires settlement__money_validAmount(init)
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, init, xs))
  decreases |xs|
{
  if |xs| > 0 {
    settlement__money_lawAdditionValid_ensures(init, g(xs[0]));
    FoldAddValid(f, g, f(init, xs[0]), xs[1..]);
  }
}

lemma FoldSubtractValid<T>(f: (seq<int>, T) -> seq<int>, b: seq<int>, init: seq<int>, xs: seq<T>)
  requires forall a, x :: f(a, x) == settlement__money_subtractAmounts(a, b)
  requires settlement__money_validAmount(init) && settlement__money_validAmount(b)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, init, xs))
  decreases |xs|
{
  if |xs| > 0 {
    settlement__money_lawSubtractionValid_ensures(init, b);
    FoldSubtractValid(f, b, f(init, xs[0]), xs[1..]);
  }
}

lemma PartInFound(parts: seq<Part>, project: string, found: seq<int>)
  ensures var r := Std.Collections.Seq.FoldLeft((found: seq<int>, part: Part) => (if (part.project == project) then part.amount else found), found, parts);
    r == found || exists j :: 0 <= j < |parts| && parts[j].project == project && r == parts[j].amount
  decreases |parts|
{
  if |parts| > 0 {
    var f := (found: seq<int>, part: Part) => (if (part.project == project) then part.amount else found);
    PartInFound(parts[1..], project, f(found, parts[0]));
    assert forall j :: 0 <= j < |parts[1..]| ==> parts[1..][j] == parts[j + 1];
  }
}

lemma PartInConst(parts: seq<Part>, project: string, found: seq<int>, a: seq<int>)
  requires found == a || exists j :: 0 <= j < |parts| && parts[j].project == project
  requires forall j :: 0 <= j < |parts| && parts[j].project == project ==> parts[j].amount == a
  ensures Std.Collections.Seq.FoldLeft((found: seq<int>, part: Part) => (if (part.project == project) then part.amount else found), found, parts) == a
  decreases |parts|
{
  if |parts| > 0 {
    var f := (found: seq<int>, part: Part) => (if (part.project == project) then part.amount else found);
    assert forall j :: 0 <= j < |parts[1..]| ==> parts[1..][j] == parts[j + 1];
    if f(found, parts[0]) != a {
      var j :| 0 <= j < |parts| && parts[j].project == project;
      assert j > 0;
      assert parts[1..][j - 1].project == project;
    }
    PartInConst(parts[1..], project, f(found, parts[0]), a);
  }
}

lemma ValidMonthFilter(total: seq<int>, projects: seq<ProjectMonth>)
  ensures validMonth(total, projects) == (settlement__money_validAmount(total) && !((exists p :: p in projects && !((((((p.project != "") && settlement__money_validAmount(p.reserved)) && distinctWeights(p.contributors)) && distinctWeights(p.maintainers)) && (|ProofLib.Filter((o: ProjectMonth) => (o.project == p.project), projects)| == 1))))))
{
}

lemma SameNameSameProject(total: seq<int>, projects: seq<ProjectMonth>, p: ProjectMonth, q: ProjectMonth)
  requires validMonth(total, projects)
  requires p in projects && q in projects && p.project == q.project
  ensures p == q
{
  ValidMonthFilter(total, projects);
  var fs := ProofLib.Filter((o: ProjectMonth) => (o.project == p.project), projects);
  assert |fs| == 1;
  ProofLib.FilterMember((o: ProjectMonth) => (o.project == p.project), projects, p);
  ProofLib.FilterMember((o: ProjectMonth) => (o.project == p.project), projects, q);
  assert p in fs && q in fs;
  assert fs == [fs[0]];
}

lemma ProjectPartsAt(total: seq<int>, projects: seq<ProjectMonth>, j: int)
  requires 0 <= j < |projects|
  ensures |projectParts(total, projects)| == |projects|
  ensures projectParts(total, projects)[j].project == projects[j].project
  ensures !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(projects[j])) ==>
    projectParts(total, projects)[j].amount == settlement__money_zero
{
}

lemma PartZero(total: seq<int>, projects: seq<ProjectMonth>, p: ProjectMonth)
  requires p in projects
  requires !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(p))
  ensures partIn(projectParts(total, projects), p.project) == settlement__money_zero
{
  var parts := projectParts(total, projects);
  forall j | 0 <= j < |parts| && parts[j].project == p.project
    ensures parts[j].amount == settlement__money_zero
  {
    ProjectPartsAt(total, projects, j);
    if validMonth(total, projects) {
      SameNameSameProject(total, projects, p, projects[j]);
    }
  }
  PartInConst(parts, p.project, settlement__money_zero, settlement__money_zero);
}

lemma EntryOrigin(period: int, total: seq<int>, projects: seq<ProjectMonth>, e: Entry)
  requires e in distribute(period, total, projects).entries
  ensures exists i :: 0 <= i < |projects| && e in projectEntries(period, projects[i], partIn(projectParts(total, projects), projects[i].project))
{
  var parts := projectParts(total, projects);
  var per := seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(parts, p.project)));
  assert distribute(period, total, projects).entries == Std.Collections.Seq.FoldLeft((acc: seq<Entry>, es: seq<Entry>) => (acc + es), [], per);
  ProofLib.FoldLeftConcatMember((acc: seq<Entry>, es: seq<Entry>) => (acc + es), (es: seq<Entry>) => es, [], per, e);
  var i :| 0 <= i < |per| && e in per[i];
}

lemma EntriesOfFilter(shares: seq<settlement__allocation_Share>, role: Role, project: string)
  ensures entriesOf(shares, role, project) == (var s_map := ProofLib.Filter((s: settlement__allocation_Share) => settlement__money_positiveAmount(s.amount), shares); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; Entry(s.actor, role, project, s.amount)))
{
}

lemma EntriesOfMember(shares: seq<settlement__allocation_Share>, role: Role, project: string, e: Entry)
  requires e in entriesOf(shares, role, project)
  ensures exists s :: s in shares && settlement__money_positiveAmount(s.amount) && e == Entry(s.actor, role, project, s.amount)
{
  EntriesOfFilter(shares, role, project);
  var kept := ProofLib.Filter((s: settlement__allocation_Share) => settlement__money_positiveAmount(s.amount), shares);
  var i :| 0 <= i < |kept| && e == Entry(kept[i].actor, role, project, kept[i].amount);
  ProofLib.FilterMember((s: settlement__allocation_Share) => settlement__money_positiveAmount(s.amount), shares, kept[i]);
}

lemma ShareOrigin(total: seq<int>, weights: seq<settlement__allocation_Weight>, s: settlement__allocation_Share)
  requires s in settlement__allocation_allocateAmounts(total, weights)
  ensures settlement__allocation_canAllocate(total, weights)
  ensures settlement__money_validAmount(s.amount)
  ensures exists w :: w in weights && w.actor == s.actor
{
  settlement__allocation_lawAllocatedSharesValid_ensures(total, weights);
  settlement__allocation_lawShareWithinOneOfQuota_ensures(total, weights);
}

lemma EligibleMember(weights: seq<settlement__allocation_Weight>, exclusions: seq<settlement__payoutExclusions_Exclusion>, period: int, w: settlement__allocation_Weight)
  requires w in eligible(weights, exclusions, period)
  ensures !settlement__payoutExclusions_excludedIn(exclusions, w.actor, period)
{
  var lam := (w: settlement__allocation_Weight) => !(settlement__payoutExclusions_excludedIn(exclusions, w.actor, period));
  assert ProofLib.Filter(lam, weights) == eligible(weights, exclusions, period);
  ProofLib.FilterMember(lam, weights, w);
}

lemma ProjectEntryFacts(period: int, p: ProjectMonth, part: seq<int>, e: Entry)
  requires e in projectEntries(period, p, part)
  ensures e.project == p.project
  ensures settlement__money_positiveAmount(part)
  ensures settlement__money_validAmount(e.amount) && settlement__money_positiveAmount(e.amount)
  ensures !settlement__payoutExclusions_excludedIn(p.exclusions, e.actor, period)
{
  ZeroNotPositive();
  var contributors := eligible(p.contributors, p.exclusions, period);
  var maintainers := eligible(p.maintainers, p.exclusions, period);
  var placed := settlement__money_positiveAmount(part) && settlement__allocation_validWeights(contributors);
  var toMaintainers := if placed then maintainerPart(part, maintainers) else settlement__money_zero;
  var toContributors := if placed then settlement__allocation_allocateAmounts(settlement__money_subtractAmounts(part, toMaintainers), contributors) else [];
  var maintainerShares := if settlement__money_positiveAmount(toMaintainers) then settlement__allocation_allocateAmounts(toMaintainers, maintainers) else [];
  assert projectEntries(period, p, part) == entriesOf(toContributors, Contributor, p.project) + entriesOf(maintainerShares, Maintainer, p.project);
  if e in entriesOf(toContributors, Contributor, p.project) {
    EntriesOfMember(toContributors, Contributor, p.project, e);
    var s :| s in toContributors && settlement__money_positiveAmount(s.amount) && e == Entry(s.actor, Contributor, p.project, s.amount);
    assert placed;
    ShareOrigin(settlement__money_subtractAmounts(part, toMaintainers), contributors, s);
    var w :| w in contributors && w.actor == s.actor;
    EligibleMember(p.contributors, p.exclusions, period, w);
  } else {
    assert e in entriesOf(maintainerShares, Maintainer, p.project);
    EntriesOfMember(maintainerShares, Maintainer, p.project, e);
    var s :| s in maintainerShares && settlement__money_positiveAmount(s.amount) && e == Entry(s.actor, Maintainer, p.project, s.amount);
    assert settlement__money_positiveAmount(toMaintainers);
    assert placed;
    ShareOrigin(toMaintainers, maintainers, s);
    var w :| w in maintainers && w.actor == s.actor;
    EligibleMember(p.maintainers, p.exclusions, period, w);
  }
}

lemma DistributedEntry(period: int, total: seq<int>, projects: seq<ProjectMonth>, e: Entry)
  requires e in distribute(period, total, projects).entries
  ensures exists q :: (q in projects && e.project == q.project
    && settlement__money_positiveAmount(partIn(projectParts(total, projects), q.project))
    && !settlement__payoutExclusions_excludedIn(q.exclusions, e.actor, period))
  ensures settlement__money_validAmount(e.amount) && settlement__money_positiveAmount(e.amount)
  ensures validMonth(total, projects)
{
  EntryOrigin(period, total, projects, e);
  var i :| 0 <= i < |projects| && e in projectEntries(period, projects[i], partIn(projectParts(total, projects), projects[i].project));
  ProjectEntryFacts(period, projects[i], partIn(projectParts(total, projects), projects[i].project), e);
  if !validMonth(total, projects) {
    PartZero(total, projects, projects[i]);
    ZeroNotPositive();
  }
}

lemma lawExcludedReceivesNothing_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawExcludedReceivesNothing(period, total, projects) == true)
{
  var d := distribute(period, total, projects);
  forall p, e | p in projects && e in d.entries && e.project == p.project
    ensures !settlement__payoutExclusions_excludedIn(p.exclusions, e.actor, period)
  {
    DistributedEntry(period, total, projects, e);
    var q :| q in projects && e.project == q.project
      && settlement__money_positiveAmount(partIn(projectParts(total, projects), q.project))
      && !settlement__payoutExclusions_excludedIn(q.exclusions, e.actor, period);
    SameNameSameProject(total, projects, p, q);
  }
}

lemma ShareAt(period: int, total: seq<int>, projects: seq<ProjectMonth>, s: ProjectShare)
  requires s in distribute(period, total, projects).projects
  ensures exists i :: (0 <= i < |projects| && s.project == projects[i].project && s.part == partIn(projectParts(total, projects), projects[i].project))
{
  var d := distribute(period, total, projects);
  var i :| 0 <= i < |d.projects| && d.projects[i] == s;
  assert s.project == projects[i].project && s.part == partIn(projectParts(total, projects), projects[i].project);
}

lemma lawZeroWeightReceivesNothing_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawZeroWeightReceivesNothing(period, total, projects) == true)
{
  var d := distribute(period, total, projects);
  forall p | p in projects && !settlement__money_positiveAmount(projectWeight(p))
    ensures forall s :: s in d.projects && s.project == p.project ==> s.part == settlement__money_zero
    ensures forall e :: e in d.entries ==> e.project != p.project
  {
    PartZero(total, projects, p);
    forall s | s in d.projects && s.project == p.project
      ensures s.part == settlement__money_zero
    {
      ShareAt(period, total, projects, s);
    }
    forall e | e in d.entries
      ensures e.project != p.project
    {
      DistributedEntry(period, total, projects, e);
      ZeroNotPositive();
    }
  }
}

lemma SmallAmountValue(n: int)
  requires 0 <= n < 1000000
  ensures settlement__money_smallAmount(n) == [n % 1000, (n / 1000) % 1000, 0, 0, 0, 0]
  ensures settlement__money_validAmount(settlement__money_smallAmount(n))
{
  var f := (acc: settlement__money_SafeConversion, ignored: int) => settlement__money_SafeConversion(settlement__money_quotient_settlement__money(acc.remaining, 1000), (acc.digits + [settlement__money_remainder_settlement__money(acc.remaining, 1000)]));
  var s0 := settlement__money_SafeConversion(n, []);
  var s1 := f(s0, 0);
  var s2 := f(s1, 0);
  var s3 := f(s2, 0);
  var s4 := f(s3, 0);
  var s5 := f(s4, 0);
  var s6 := f(s5, 0);
  ProofLib.FoldLeftAppend(f, s0, [], 0);
  ProofLib.FoldLeftAppend(f, s0, [0], 0);
  ProofLib.FoldLeftAppend(f, s0, [0, 0], 0);
  ProofLib.FoldLeftAppend(f, s0, [0, 0, 0], 0);
  ProofLib.FoldLeftAppend(f, s0, [0, 0, 0, 0], 0);
  ProofLib.FoldLeftAppend(f, s0, [0, 0, 0, 0, 0], 0);
  assert [0, 0, 0, 0, 0, 0] == [0, 0, 0, 0, 0] + [0];
  assert s6.digits == [n % 1000, (n / 1000) % 1000, 0, 0, 0, 0];
}

lemma CapValid(total: seq<int>)
  requires settlement__money_validAmount(total)
  ensures settlement__money_validAmount(capOf(total))
{
  SmallAmountValue(capBasisPoints);
  SmallAmountValue(settlement__money_basisPointsScale);
  settlement__money_lawMultiplyValid_ensures(total, settlement__money_smallAmount(capBasisPoints));
  settlement__money_lawDivisionValid_ensures(settlement__money_multiplyAmounts(total, settlement__money_smallAmount(capBasisPoints)), settlement__money_smallAmount(settlement__money_basisPointsScale));
}

lemma WeightValid(total: seq<int>, projects: seq<ProjectMonth>, p: ProjectMonth)
  requires validMonth(total, projects) && p in projects
  ensures settlement__money_validAmount(projectWeight(p))
{
  ZeroNotPositive();
}

lemma TotalWeightValid(total: seq<int>, projects: seq<ProjectMonth>, some: seq<ProjectMonth>)
  requires validMonth(total, projects)
  requires forall p :: p in some ==> p in projects
  ensures settlement__money_validAmount(totalWeight(some))
{
  ZeroNotPositive();
  forall i | 0 <= i < |some|
    ensures settlement__money_validAmount(projectWeight(some[i]))
  {
    WeightValid(total, projects, some[i]);
  }
  FoldAddValid((sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p)), (p: ProjectMonth) => projectWeight(p), settlement__money_zero, some);
}

lemma UncappedFrom(projects: seq<ProjectMonth>, capped: seq<string>)
  ensures uncappedOf(projects, capped) == ProofLib.Filter((p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))), projects)
  ensures forall p :: p in uncappedOf(projects, capped) ==> p in projects && settlement__money_positiveAmount(projectWeight(p)) && p.project !in capped
{
  forall p | p in uncappedOf(projects, capped)
    ensures p in projects && settlement__money_positiveAmount(projectWeight(p)) && p.project !in capped
  {
    ProofLib.FilterMember((p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))), projects, p);
  }
}

lemma RestValid(total: seq<int>, cap: seq<int>, capped: seq<string>)
  requires settlement__money_validAmount(total) && settlement__money_validAmount(cap)
  ensures settlement__money_validAmount(restAfterCaps(total, cap, capped))
{
  FoldSubtractValid((rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, cap), cap, total, capped);
}

lemma PartsValid(total: seq<int>, projects: seq<ProjectMonth>)
  requires settlement__money_validAmount(total)
  ensures forall j :: 0 <= j < |projectParts(total, projects)| ==> settlement__money_validAmount(projectParts(total, projects)[j].amount)
{
  ZeroNotPositive();
  var parts := projectParts(total, projects);
  if validMonth(total, projects) {
    var cap := capOf(total);
    var capped := cappedProjects(total, projects);
    var uncapped := uncappedOf(projects, capped);
    var rest := restAfterCaps(total, cap, capped);
    var uncappedWeight := totalWeight(uncapped);
    CapValid(total);
    RestValid(total, cap, capped);
    UncappedFrom(projects, capped);
    TotalWeightValid(total, projects, uncapped);
    forall j | 0 <= j < |parts|
      ensures settlement__money_validAmount(parts[j].amount)
    {
      var p := projects[j];
      WeightValid(total, projects, p);
      settlement__money_lawMultiplyValid_ensures(rest, projectWeight(p));
      settlement__money_lawDivisionValid_ensures(settlement__money_multiplyAmounts(rest, projectWeight(p)), uncappedWeight);
    }
  }
}

lemma PartInValid(total: seq<int>, projects: seq<ProjectMonth>, project: string)
  requires settlement__money_validAmount(total)
  ensures settlement__money_validAmount(partIn(projectParts(total, projects), project))
{
  ZeroNotPositive();
  PartsValid(total, projects);
  PartInFound(projectParts(total, projects), project, settlement__money_zero);
}

lemma EntriesTotalValid(entries: seq<Entry>)
  requires forall e :: e in entries ==> settlement__money_validAmount(e.amount)
  ensures settlement__money_validAmount(entriesTotal(entries))
{
  ZeroNotPositive();
  FoldAddValid((sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount), (e: Entry) => e.amount, settlement__money_zero, entries);
}

lemma ShareFields(period: int, total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires 0 <= i < |projects|
  ensures |distribute(period, total, projects).projects| == |projects|
  ensures distribute(period, total, projects).projects[i].project == projects[i].project
  ensures distribute(period, total, projects).projects[i].part == partIn(projectParts(total, projects), projects[i].project)
  ensures distribute(period, total, projects).projects[i].placed == placedIn(distribute(period, total, projects).entries, projects[i].project)
{
}

lemma PlacedInFilter(entries: seq<Entry>, project: string)
  ensures placedIn(entries, project) == entriesTotal(ProofLib.Filter((e: Entry) => (e.project == project), entries))
{
}

lemma PlacedValid(entries: seq<Entry>, project: string)
  requires forall e :: e in entries ==> settlement__money_validAmount(e.amount)
  ensures settlement__money_validAmount(placedIn(entries, project))
{
  PlacedInFilter(entries, project);
  var kept := ProofLib.Filter((e: Entry) => (e.project == project), entries);
  forall e | e in kept
    ensures settlement__money_validAmount(e.amount)
  {
    ProofLib.FilterMember((e: Entry) => (e.project == project), entries, e);
  }
  EntriesTotalValid(kept);
}

lemma EntriesValid(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures forall e :: e in distribute(period, total, projects).entries ==> settlement__money_validAmount(e.amount) && settlement__money_positiveAmount(e.amount)
{
  forall e | e in distribute(period, total, projects).entries
    ensures settlement__money_validAmount(e.amount) && settlement__money_positiveAmount(e.amount)
  {
    DistributedEntry(period, total, projects, e);
  }
}

lemma SharesValid(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  requires settlement__money_validAmount(total)
  ensures forall s :: s in distribute(period, total, projects).projects ==> settlement__money_validAmount(s.part) && settlement__money_validAmount(s.placed)
{
  var d := distribute(period, total, projects);
  EntriesValid(period, total, projects);
  forall s | s in d.projects
    ensures settlement__money_validAmount(s.part) && settlement__money_validAmount(s.placed)
  {
    var i :| 0 <= i < |d.projects| && d.projects[i] == s;
    ShareFields(period, total, projects, i);
    PartInValid(total, projects, projects[i].project);
    PlacedValid(d.entries, projects[i].project);
  }
}

lemma CarryValid(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  requires settlement__money_validAmount(total)
  ensures settlement__money_validAmount(distribute(period, total, projects).carry)
{
  var d := distribute(period, total, projects);
  EntriesValid(period, total, projects);
  EntriesTotalValid(d.entries);
  settlement__money_lawSubtractionValid_ensures(total, entriesTotal(d.entries));
  assert d.carry == settlement__money_subtractAmounts(total, entriesTotal(d.entries));
}

lemma lawAmountsWhole_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawAmountsWhole(period, total, projects) == true)
{
  hide distribute;
  if settlement__money_validAmount(total) {
    EntriesValid(period, total, projects);
    SharesValid(period, total, projects);
    CarryValid(period, total, projects);
  }
}

lemma EqTrans(a: seq<int>, b: seq<int>, c: seq<int>)
  requires settlement__money_equalAmounts(a, b) && settlement__money_equalAmounts(b, c)
  ensures settlement__money_equalAmounts(a, c)
{
  settlement__money_lawEqualSubstitution_ensures(a, b, c);
}

lemma EqSym(a: seq<int>, b: seq<int>)
  requires settlement__money_equalAmounts(a, b)
  ensures settlement__money_equalAmounts(b, a)
{
  settlement__money_lawEqualSymmetric_ensures(a, b);
}

lemma EqLe(a: seq<int>, b: seq<int>, c: seq<int>)
  requires settlement__money_equalAmounts(a, b) && settlement__money_compareAmounts(b, c) <= 0
  ensures settlement__money_compareAmounts(a, c) <= 0
{
  settlement__money_lawEqualOrder_ensures(a, b, c);
}

lemma LeEq(a: seq<int>, b: seq<int>, c: seq<int>)
  requires settlement__money_compareAmounts(a, b) <= 0 && settlement__money_equalAmounts(b, c)
  ensures settlement__money_compareAmounts(a, c) <= 0
{
  settlement__money_lawEqualOrder_ensures(b, c, a);
}

lemma NotPositiveIsZero(a: seq<int>)
  requires settlement__money_validAmount(a) && !settlement__money_positiveAmount(a)
  ensures settlement__money_equalAmounts(a, settlement__money_zero)
{
  settlement__money_lawZeroOrder_ensures(a);
}

lemma AddZeroRight(a: seq<int>, z: seq<int>)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(z) && settlement__money_equalAmounts(z, settlement__money_zero)
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(a, z), a)
{
  ZeroNotPositive();
  settlement__money_lawAddCongruence_ensures(z, settlement__money_zero, a);
  settlement__money_lawZeroIdentity_ensures(a);
  EqTrans(settlement__money_addAmounts(a, z), settlement__money_addAmounts(a, settlement__money_zero), a);
}

lemma FoldCongruent<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<int>, b: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_equalAmounts(a, b)
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, a, xs), Std.Collections.Seq.FoldLeft(f, b, xs))
  decreases |xs|
{
  if |xs| > 0 {
    settlement__money_lawAddCongruence_ensures(a, b, g(xs[0]));
    settlement__money_lawAdditionValid_ensures(a, g(xs[0]));
    settlement__money_lawAdditionValid_ensures(b, g(xs[0]));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1];
    FoldCongruent(f, g, f(a, xs[0]), f(b, xs[0]), xs[1..]);
  } else {
    assert Std.Collections.Seq.FoldLeft(f, a, xs) == a;
  }
}

lemma FoldShift<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs))
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, a, xs), settlement__money_addAmounts(a, Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs)))
  decreases |xs|
{
  var z := settlement__money_zero;
  ZeroNotPositive();
  FoldAddValid(f, g, z, xs);
  if |xs| == 0 {
    settlement__money_lawZeroIdentity_ensures(a);
    EqSym(settlement__money_addAmounts(a, z), a);
  } else {
    var g0 := g(xs[0]);
    var r := xs[1..];
    assert forall i :: 0 <= i < |r| ==> r[i] == xs[i + 1];
    var rz := Std.Collections.Seq.FoldLeft(f, z, r);
    FoldAddValid(f, g, z, r);
    settlement__money_lawAdditionValid_ensures(a, g0);
    settlement__money_lawAdditionValid_ensures(z, g0);
    settlement__money_lawAdditionValid_ensures(g0, rz);
    var ag := settlement__money_addAmounts(a, g0);
    var zg := settlement__money_addAmounts(z, g0);
    FoldShift(f, g, ag, r);
    FoldShift(f, g, zg, r);
    var whole := Std.Collections.Seq.FoldLeft(f, z, xs);
    assert whole == Std.Collections.Seq.FoldLeft(f, zg, r);
    assert Std.Collections.Seq.FoldLeft(f, a, xs) == Std.Collections.Seq.FoldLeft(f, ag, r);
    settlement__money_lawAddCommutative_ensures(z, g0);
    settlement__money_lawZeroIdentity_ensures(g0);
    assert settlement__money_equalAmounts(zg, g0);
    settlement__money_lawAddCongruence_ensures(zg, g0, rz);
    settlement__money_lawAdditionValid_ensures(zg, rz);
    var zgr := settlement__money_addAmounts(zg, rz);
    var gr := settlement__money_addAmounts(g0, rz);
    EqTrans(whole, zgr, gr);
    settlement__money_lawAdditionValid_ensures(a, whole);
    settlement__money_lawAdditionValid_ensures(a, gr);
    settlement__money_lawAddCongruence_ensures(whole, gr, a);
    settlement__money_lawAddAssociative_ensures(a, g0, rz);
    EqSym(settlement__money_addAmounts(ag, rz), settlement__money_addAmounts(a, gr));
    EqTrans(settlement__money_addAmounts(a, whole), settlement__money_addAmounts(a, gr), settlement__money_addAmounts(ag, rz));
    EqSym(settlement__money_addAmounts(a, whole), settlement__money_addAmounts(ag, rz));
    EqTrans(Std.Collections.Seq.FoldLeft(f, ag, r), settlement__money_addAmounts(ag, rz), settlement__money_addAmounts(a, whole));
  }
}

lemma FoldConcat<A, T>(f: (A, T) -> A, init: A, a: seq<T>, b: seq<T>)
  ensures Std.Collections.Seq.FoldLeft(f, init, a + b) == Std.Collections.Seq.FoldLeft(f, Std.Collections.Seq.FoldLeft(f, init, a), b)
  decreases |a|
{
  if |a| > 0 {
    assert (a + b)[0] == a[0] && (a + b)[1..] == a[1..] + b;
    FoldConcat(f, f(init, a[0]), a[1..], b);
  } else {
    assert a + b == b;
  }
}

lemma FoldConcatValue<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<T>, b: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall x :: x in a ==> settlement__money_validAmount(g(x))
  requires forall x :: x in b ==> settlement__money_validAmount(g(x))
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, a))
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, b))
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, a + b),
    settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, a), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, b)))
{
  ZeroNotPositive();
  FoldConcat(f, settlement__money_zero, a, b);
  FoldAddValid(f, g, settlement__money_zero, a);
  FoldAddValid(f, g, settlement__money_zero, b);
  FoldShift(f, g, Std.Collections.Seq.FoldLeft(f, settlement__money_zero, a), b);
}

lemma FoldFilterPositive<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, keep: T -> bool, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall x :: keep(x) == settlement__money_positiveAmount(g(x))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a)
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, a, ProofLib.Filter(keep, xs)), Std.Collections.Seq.FoldLeft(f, a, xs))
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(keep, xs);
    settlement__money_lawEqualReflexive_ensures(a);
  } else {
    ProofLib.FilterCons(keep, xs);
    var r := xs[1..];
    assert forall i :: 0 <= i < |r| ==> r[i] == xs[i + 1];
    var fr := ProofLib.Filter(keep, r);
    var g0 := g(xs[0]);
    settlement__money_lawAdditionValid_ensures(a, g0);
    var ag := settlement__money_addAmounts(a, g0);
    assert Std.Collections.Seq.FoldLeft(f, a, xs) == Std.Collections.Seq.FoldLeft(f, ag, r);
    if keep(xs[0]) {
      assert ProofLib.Filter(keep, xs) == [xs[0]] + fr;
      assert ([xs[0]] + fr)[1..] == fr;
      assert Std.Collections.Seq.FoldLeft(f, a, [xs[0]] + fr) == Std.Collections.Seq.FoldLeft(f, ag, fr);
      FoldFilterPositive(f, g, keep, ag, r);
    } else {
      assert ProofLib.Filter(keep, xs) == fr;
      FoldFilterPositive(f, g, keep, a, r);
      NotPositiveIsZero(g0);
      AddZeroRight(a, g0);
      EqSym(ag, a);
      FoldCongruent(f, g, a, ag, r);
      EqTrans(Std.Collections.Seq.FoldLeft(f, a, fr), Std.Collections.Seq.FoldLeft(f, a, r), Std.Collections.Seq.FoldLeft(f, ag, r));
    }
  }
}

lemma EntriesOfTotal(shares: seq<settlement__allocation_Share>, role: Role, project: string)
  requires forall s :: s in shares ==> settlement__money_validAmount(s.amount)
  ensures settlement__money_equalAmounts(entriesTotal(entriesOf(shares, role, project)), settlement__allocation_allocatedTotal(shares))
  ensures forall e :: e in entriesOf(shares, role, project) ==> e.role == role && e.project == project
  ensures forall e :: e in entriesOf(shares, role, project) ==> settlement__money_validAmount(e.amount)
{
  ZeroNotPositive();
  EntriesOfFilter(shares, role, project);
  var keep := (s: settlement__allocation_Share) => settlement__money_positiveAmount(s.amount);
  var kept := ProofLib.Filter(keep, shares);
  var mapped := entriesOf(shares, role, project);
  forall i | 0 <= i < |kept|
    ensures kept[i] in shares
  {
    ProofLib.FilterMember(keep, shares, kept[i]);
  }
  ProofLib.FoldLeftPointwise((sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount),
    (sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount), settlement__money_zero, mapped, kept);
  FoldFilterPositive((sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount),
    (share: settlement__allocation_Share) => share.amount, keep, settlement__money_zero, shares);
}

lemma FilterConcat<T>(f: T -> bool, a: seq<T>, b: seq<T>)
  ensures ProofLib.Filter(f, a + b) == ProofLib.Filter(f, a) + ProofLib.Filter(f, b)
  decreases |a|
{
  if |a| == 0 {
    assert a + b == b;
    ProofLib.FilterNil(f, a);
  } else {
    ProofLib.FilterCons(f, a + b);
    ProofLib.FilterCons(f, a);
    assert (a + b)[1..] == a[1..] + b;
    FilterConcat(f, a[1..], b);
  }
}

lemma FilterEmpty<T>(f: T -> bool, xs: seq<T>)
  requires forall x :: x in xs ==> !f(x)
  ensures ProofLib.Filter(f, xs) == []
{
  ProofLib.FilterNone(f, xs);
}

lemma FilterAll<T>(f: T -> bool, xs: seq<T>)
  requires forall x :: x in xs ==> f(x)
  ensures ProofLib.Filter(f, xs) == xs
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(f, xs);
  } else {
    ProofLib.FilterCons(f, xs);
    FilterAll(f, xs[1..]);
  }
}

lemma FilterFoldCat<T>(cat: (seq<T>, seq<T>) -> seq<T>, f: T -> bool, init: seq<T>, per: seq<seq<T>>, i: int)
  requires forall a, b :: cat(a, b) == a + b
  requires forall j, x :: 0 <= j < |per| && j != i && x in per[j] ==> !f(x)
  ensures ProofLib.Filter(f, Std.Collections.Seq.FoldLeft(cat, init, per)) == ProofLib.Filter(f, init) + (if 0 <= i < |per| then ProofLib.Filter(f, per[i]) else [])
  decreases |per|
{
  if |per| > 0 {
    var r := per[1..];
    assert forall j :: 0 <= j < |r| ==> r[j] == per[j + 1];
    FilterConcat(f, init, per[0]);
    FilterFoldCat(cat, f, init + per[0], r, i - 1);
    if i != 0 {
      FilterEmpty(f, per[0]);
    }
  }
}

lemma SmallAmountPositive(n: int)
  requires 0 < n < 1000000
  ensures settlement__money_positiveAmount(settlement__money_smallAmount(n))
{
  SmallAmountValue(n);
  var sa := settlement__money_smallAmount(n);
  var sb := settlement__money_zero;
  var f := (acc: settlement__money_CompareFold, ignored: int) => settlement__money_CompareFold((acc.index + 1), (if (settlement__money_nthOr0_settlement__money(sa, acc.index, 0) == settlement__money_nthOr0_settlement__money(sb, acc.index, 0)) then acc.comparison else (if (settlement__money_nthOr0_settlement__money(sa, acc.index, 0) > settlement__money_nthOr0_settlement__money(sb, acc.index, 0)) then 1 else -1)));
  var z := settlement__money_CompareFold(0, 0);
  ProofLib.FoldLeftAppend(f, z, [], sa[0]);
  ProofLib.FoldLeftAppend(f, z, sa[..1], sa[1]);
  ProofLib.FoldLeftAppend(f, z, sa[..2], sa[2]);
  ProofLib.FoldLeftAppend(f, z, sa[..3], sa[3]);
  ProofLib.FoldLeftAppend(f, z, sa[..4], sa[4]);
  ProofLib.FoldLeftAppend(f, z, sa[..5], sa[5]);
  assert sa == sa[..5] + [sa[5]];
  assert sa[..5] == sa[..4] + [sa[4]];
  assert sa[..4] == sa[..3] + [sa[3]];
  assert sa[..3] == sa[..2] + [sa[2]];
  assert sa[..2] == sa[..1] + [sa[1]];
  assert sa[..1] == [] + [sa[0]];
}

lemma SmallAmountOrder(a: int, b: int)
  requires 0 <= a <= b < 1000000
  ensures settlement__money_compareAmounts(settlement__money_smallAmount(a), settlement__money_smallAmount(b)) <= 0
{
  SmallAmountValue(a);
  SmallAmountValue(b);
  var sa := settlement__money_smallAmount(a);
  var sb := settlement__money_smallAmount(b);
  var f := (acc: settlement__money_CompareFold, ignored: int) => settlement__money_CompareFold((acc.index + 1), (if (settlement__money_nthOr0_settlement__money(sa, acc.index, 0) == settlement__money_nthOr0_settlement__money(sb, acc.index, 0)) then acc.comparison else (if (settlement__money_nthOr0_settlement__money(sa, acc.index, 0) > settlement__money_nthOr0_settlement__money(sb, acc.index, 0)) then 1 else -1)));
  var z := settlement__money_CompareFold(0, 0);
  ProofLib.FoldLeftAppend(f, z, [], sa[0]);
  ProofLib.FoldLeftAppend(f, z, sa[..1], sa[1]);
  ProofLib.FoldLeftAppend(f, z, sa[..2], sa[2]);
  ProofLib.FoldLeftAppend(f, z, sa[..3], sa[3]);
  ProofLib.FoldLeftAppend(f, z, sa[..4], sa[4]);
  ProofLib.FoldLeftAppend(f, z, sa[..5], sa[5]);
  assert sa == sa[..5] + [sa[5]];
  assert sa[..5] == sa[..4] + [sa[4]];
  assert sa[..4] == sa[..3] + [sa[3]];
  assert sa[..3] == sa[..2] + [sa[2]];
  assert sa[..2] == sa[..1] + [sa[1]];
  assert sa[..1] == [] + [sa[0]];
}

lemma ScaledZeroBelow(part: seq<int>, x: seq<int>)
  requires settlement__money_validAmount(part) && settlement__money_validAmount(x) && settlement__money_equalAmounts(x, settlement__money_zero)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(x, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints))) <= 0
{
  ZeroNotPositive();
  var div := settlement__money_smallAmount(settlement__money_basisPointsScale);
  var bp := settlement__money_smallAmount(maintainerBasisPoints);
  SmallAmountValue(settlement__money_basisPointsScale);
  SmallAmountValue(maintainerBasisPoints);
  settlement__money_lawMultiplyCongruence_ensures(x, settlement__money_zero, div);
  settlement__money_lawMultiplyZero_ensures(div);
  EqTrans(settlement__money_multiplyAmounts(x, div), settlement__money_multiplyAmounts(settlement__money_zero, div), settlement__money_zero);
  settlement__money_lawMultiplyValid_ensures(part, bp);
  settlement__money_lawZeroOrder_ensures(settlement__money_multiplyAmounts(part, bp));
  EqLe(settlement__money_multiplyAmounts(x, div), settlement__money_zero, settlement__money_multiplyAmounts(part, bp));
}

lemma QuarterBounds(part: seq<int>, maintainers: seq<settlement__allocation_Weight>)
  requires settlement__money_validAmount(part)
  ensures settlement__money_validAmount(maintainerPart(part, maintainers))
  ensures settlement__money_compareAmounts(maintainerPart(part, maintainers), part) <= 0
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(maintainerPart(part, maintainers), settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints))) <= 0
{
  ZeroNotPositive();
  var bp := settlement__money_smallAmount(maintainerBasisPoints);
  var div := settlement__money_smallAmount(settlement__money_basisPointsScale);
  SmallAmountValue(maintainerBasisPoints);
  SmallAmountValue(settlement__money_basisPointsScale);
  if !settlement__allocation_validWeights(maintainers) {
    settlement__money_lawZeroOrder_ensures(part);
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    ScaledZeroBelow(part, settlement__money_zero);
  } else {
    SmallAmountPositive(settlement__money_basisPointsScale);
    SmallAmountOrder(maintainerBasisPoints, settlement__money_basisPointsScale);
    var prod := settlement__money_multiplyAmounts(part, bp);
    var scaled := settlement__money_multiplyAmounts(part, div);
    settlement__money_lawMultiplyValid_ensures(part, bp);
    settlement__money_lawMultiplyValid_ensures(part, div);
    var q := settlement__money_divideAmounts(prod, div).quotient;
    var r := settlement__money_divideAmounts(prod, div).remainder;
    assert maintainerPart(part, maintainers) == q;
    settlement__money_lawDivisionValid_ensures(prod, div);
    settlement__money_lawDivisionReconstructs_ensures(prod, div);
    var qd := settlement__money_multiplyAmounts(q, div);
    settlement__money_lawMultiplyValid_ensures(q, div);
    settlement__money_lawAdditionValid_ensures(qd, r);
    settlement__money_lawAddMonotone_ensures(qd, r);
    settlement__money_lawNumericOrderTotal_ensures(qd, settlement__money_addAmounts(qd, r));
    settlement__money_lawEqualOrder_ensures(settlement__money_addAmounts(qd, r), prod, qd);
    assert settlement__money_compareAmounts(qd, prod) <= 0;
    if settlement__money_positiveAmount(part) {
      settlement__money_lawMultiplyCancellation_ensures(bp, div, part);
      settlement__money_lawMultiplyCommutative_ensures(part, bp);
      settlement__money_lawMultiplyCommutative_ensures(part, div);
      settlement__money_lawEqualOrder_ensures(prod, settlement__money_multiplyAmounts(bp, part), settlement__money_multiplyAmounts(div, part));
      settlement__money_lawEqualOrder_ensures(scaled, settlement__money_multiplyAmounts(div, part), prod);
      assert settlement__money_compareAmounts(prod, scaled) <= 0;
    } else {
      settlement__money_lawZeroOrder_ensures(part);
      settlement__money_lawNumericOrderTotal_ensures(part, settlement__money_zero);
      assert settlement__money_equalAmounts(part, settlement__money_zero);
      settlement__money_lawMultiplyCongruence_ensures(part, settlement__money_zero, bp);
      settlement__money_lawMultiplyCongruence_ensures(part, settlement__money_zero, div);
      settlement__money_lawMultiplyZero_ensures(bp);
      settlement__money_lawMultiplyZero_ensures(div);
      settlement__money_lawEqualSubstitution_ensures(settlement__money_multiplyAmounts(settlement__money_zero, bp), settlement__money_zero, prod);
      settlement__money_lawEqualSubstitution_ensures(settlement__money_multiplyAmounts(settlement__money_zero, div), settlement__money_zero, scaled);
      settlement__money_lawEqualOrder_ensures(prod, settlement__money_zero, scaled);
      settlement__money_lawEqualOrder_ensures(scaled, settlement__money_zero, settlement__money_zero);
      settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
      assert settlement__money_compareAmounts(prod, scaled) <= 0;
    }
    settlement__money_lawNumericOrderTransitive_ensures(qd, prod, scaled);
    settlement__money_lawMultiplyCancellation_ensures(q, part, div);
  }
}

lemma MaintainedInFilter(entries: seq<Entry>, project: string)
  ensures maintainedIn(entries, project) == entriesTotal(ProofLib.Filter((e: Entry) => ((e.project == project) && e.role.Maintainer?), entries))
{
}

lemma PlacedChain(etc: seq<int>, etm: seq<int>, rest: seq<int>, tm: seq<int>, part: seq<int>)
  requires settlement__money_validAmount(etc) && settlement__money_validAmount(etm) && settlement__money_validAmount(tm) && settlement__money_validAmount(part)
  requires settlement__money_equalAmounts(etc, rest) && settlement__money_equalAmounts(etm, tm)
  requires settlement__money_compareAmounts(tm, part) <= 0 && rest == settlement__money_subtractAmounts(part, tm)
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(etc, etm), part)
{
  settlement__money_lawSubtractionValid_ensures(part, tm);
  settlement__money_lawAddCongruence_ensures(etc, rest, etm);
  settlement__money_lawAddCongruence_ensures(etm, tm, rest);
  settlement__money_lawAdditionValid_ensures(rest, etm);
  EqTrans(settlement__money_addAmounts(etc, etm), settlement__money_addAmounts(rest, etm), settlement__money_addAmounts(rest, tm));
  settlement__money_lawNumericOrderTotal_ensures(tm, part);
  settlement__money_lawSubtractionReconstructs_ensures(part, tm);
  EqTrans(settlement__money_addAmounts(etc, etm), settlement__money_addAmounts(rest, tm), part);
}

lemma MaintainedPiece(part: seq<int>, maintainers: seq<settlement__allocation_Weight>, placed: bool, tm: seq<int>, mS: seq<settlement__allocation_Share>, project: string, em: seq<Entry>)
  requires settlement__money_validAmount(part)
  requires tm == (if placed then maintainerPart(part, maintainers) else settlement__money_zero)
  requires mS == (if settlement__money_positiveAmount(tm) then settlement__allocation_allocateAmounts(tm, maintainers) else [])
  requires em == entriesOf(mS, Maintainer, project)
  ensures settlement__money_validAmount(tm) && settlement__money_compareAmounts(tm, part) <= 0
  ensures forall e :: e in em ==> settlement__money_validAmount(e.amount) && e.project == project && e.role == Maintainer
  ensures settlement__money_validAmount(entriesTotal(em)) && settlement__money_equalAmounts(entriesTotal(em), tm)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(entriesTotal(em), settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints))) <= 0
{
  ZeroNotPositive();
  QuarterBounds(part, maintainers);
  settlement__money_lawZeroOrder_ensures(part);
  forall s | s in mS
    ensures settlement__money_validAmount(s.amount)
  {
    ShareOrigin(tm, maintainers, s);
  }
  EntriesOfTotal(mS, Maintainer, project);
  EntriesTotalValid(em);
  var etm := entriesTotal(em);
  var b := settlement__allocation_allocatedTotal(mS);
  FoldAddValid((sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount), (share: settlement__allocation_Share) => share.amount, settlement__money_zero, mS);
  if settlement__money_positiveAmount(tm) {
    assert settlement__allocation_validWeights(maintainers);
    settlement__allocation_lawAllocationConserves_ensures(tm, maintainers);
  } else {
    NotPositiveIsZero(tm);
    EqSym(tm, settlement__money_zero);
    assert b == settlement__money_zero;
  }
  assert settlement__money_equalAmounts(b, tm);
  EqTrans(etm, b, tm);
  settlement__money_lawMultiplyCongruence_ensures(etm, tm, settlement__money_smallAmount(settlement__money_basisPointsScale));
  if placed {
    EqLe(settlement__money_multiplyAmounts(etm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(tm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints)));
  } else {
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    ScaledZeroBelow(part, tm);
    EqLe(settlement__money_multiplyAmounts(etm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(tm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints)));
  }
}

lemma ContributedPiece(part: seq<int>, contributors: seq<settlement__allocation_Weight>, placed: bool, tm: seq<int>, toC: seq<settlement__allocation_Share>, project: string, ec: seq<Entry>)
  requires settlement__money_validAmount(part) && settlement__money_validAmount(tm) && settlement__money_compareAmounts(tm, part) <= 0
  requires placed ==> settlement__allocation_validWeights(contributors)
  requires toC == (if placed then settlement__allocation_allocateAmounts(settlement__money_subtractAmounts(part, tm), contributors) else [])
  requires ec == entriesOf(toC, Contributor, project)
  ensures forall e :: e in ec ==> settlement__money_validAmount(e.amount) && e.project == project && e.role == Contributor
  ensures settlement__money_validAmount(entriesTotal(ec))
  ensures placed ==> settlement__money_equalAmounts(entriesTotal(ec), settlement__money_subtractAmounts(part, tm))
  ensures !placed ==> settlement__money_equalAmounts(entriesTotal(ec), settlement__money_zero)
{
  ZeroNotPositive();
  settlement__money_lawSubtractionValid_ensures(part, tm);
  var rest := settlement__money_subtractAmounts(part, tm);
  forall s | s in toC
    ensures settlement__money_validAmount(s.amount)
  {
    ShareOrigin(rest, contributors, s);
  }
  EntriesOfTotal(toC, Contributor, project);
  EntriesTotalValid(ec);
  var etc := entriesTotal(ec);
  var a := settlement__allocation_allocatedTotal(toC);
  FoldAddValid((sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount), (share: settlement__allocation_Share) => share.amount, settlement__money_zero, toC);
  if placed {
    settlement__allocation_lawAllocationConserves_ensures(rest, contributors);
    EqTrans(etc, a, rest);
  } else {
    assert a == settlement__money_zero;
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    EqTrans(etc, a, settlement__money_zero);
  }
}

lemma ProjectSums(period: int, p: ProjectMonth, part: seq<int>, project: string)
  requires settlement__money_validAmount(part) && project == p.project
  ensures forall e :: e in projectEntries(period, p, part) ==> settlement__money_validAmount(e.amount) && e.project == project
  ensures settlement__money_compareAmounts(entriesTotal(projectEntries(period, p, part)), part) <= 0
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(entriesTotal(ProofLib.Filter((e: Entry) => ((e.project == project) && e.role.Maintainer?), projectEntries(period, p, part))), settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints))) <= 0
{
  ZeroNotPositive();
  var contributors := eligible(p.contributors, p.exclusions, period);
  var maintainers := eligible(p.maintainers, p.exclusions, period);
  var placed := settlement__money_positiveAmount(part) && settlement__allocation_validWeights(contributors);
  var toMaintainers := if placed then maintainerPart(part, maintainers) else settlement__money_zero;
  var toContributors := if placed then settlement__allocation_allocateAmounts(settlement__money_subtractAmounts(part, toMaintainers), contributors) else [];
  var maintainerShares := if settlement__money_positiveAmount(toMaintainers) then settlement__allocation_allocateAmounts(toMaintainers, maintainers) else [];
  var ec := entriesOf(toContributors, Contributor, p.project);
  var em := entriesOf(maintainerShares, Maintainer, p.project);
  var es := projectEntries(period, p, part);
  assert es == ec + em;
  MaintainedPiece(part, maintainers, placed, toMaintainers, maintainerShares, project, em);
  ContributedPiece(part, contributors, placed, toMaintainers, toContributors, project, ec);
  var fE := (sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount);
  FoldConcatValue(fE, (e: Entry) => e.amount, ec, em);
  var etc := entriesTotal(ec);
  var etm := entriesTotal(em);
  var fm := (e: Entry) => ((e.project == project) && e.role.Maintainer?);
  FilterConcat(fm, ec, em);
  FilterEmpty(fm, ec);
  FilterAll(fm, em);
  assert ProofLib.Filter(fm, es) == em;
  if placed {
    PlacedChain(etc, etm, settlement__money_subtractAmounts(part, toMaintainers), toMaintainers, part);
    EqTrans(entriesTotal(es), settlement__money_addAmounts(etc, etm), part);
  } else {
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    EqTrans(etm, toMaintainers, settlement__money_zero);
    AddZeroRight(etc, etm);
    EqTrans(entriesTotal(es), settlement__money_addAmounts(etc, etm), etc);
    EqTrans(entriesTotal(es), etc, settlement__money_zero);
    settlement__money_lawZeroOrder_ensures(part);
    EqLe(entriesTotal(es), settlement__money_zero, part);
  }
}

lemma DistinctNamesAt(total: seq<int>, projects: seq<ProjectMonth>, p: ProjectMonth, i: int, j: int)
  requires validMonth(total, projects)
  requires 0 <= i < |projects| && 0 <= j < |projects| && i != j && p == projects[i]
  ensures projects[j].project != p.project
{
  ValidMonthFilter(total, projects);
  assert p in projects;
  if projects[j].project == p.project {
    ProofLib.FilterTwo((o: ProjectMonth) => (o.project == p.project), projects, i, j);
  }
}

lemma EntriesAsFold(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures distribute(period, total, projects).entries == Std.Collections.Seq.FoldLeft((acc: seq<Entry>, es: seq<Entry>) => (acc + es), [],
    seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(projectParts(total, projects), p.project))))
{
}

lemma PartValidAny(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires 0 <= i < |projects|
  ensures settlement__money_validAmount(partIn(projectParts(total, projects), projects[i].project))
{
  ZeroNotPositive();
  if validMonth(total, projects) {
    PartInValid(total, projects, projects[i].project);
  } else {
    PartZero(total, projects, projects[i]);
  }
}

lemma OthersElsewhere(period: int, total: seq<int>, projects: seq<ProjectMonth>, i: int, j: int, x: Entry)
  requires 0 <= i < |projects| && 0 <= j < |projects| && i != j
  requires x in projectEntries(period, projects[j], partIn(projectParts(total, projects), projects[j].project))
  ensures x.project != projects[i].project
{
  ZeroNotPositive();
  ProjectEntryFacts(period, projects[j], partIn(projectParts(total, projects), projects[j].project), x);
  if validMonth(total, projects) {
    DistinctNamesAt(total, projects, projects[i], i, j);
  } else {
    PartZero(total, projects, projects[j]);
  }
}

lemma FilterToOwn(per: seq<seq<Entry>>, i: int, project: string, entries: seq<Entry>)
  requires 0 <= i < |per|
  requires entries == Std.Collections.Seq.FoldLeft((acc: seq<Entry>, es: seq<Entry>) => (acc + es), [], per)
  requires forall j: int, x: Entry :: 0 <= j < |per| && j != i && x in per[j] ==> x.project != project
  requires forall x :: x in per[i] ==> x.project == project
  ensures placedIn(entries, project) == entriesTotal(per[i])
  ensures maintainedIn(entries, project) == entriesTotal(ProofLib.Filter((e: Entry) => ((e.project == project) && e.role.Maintainer?), per[i]))
{
  var cat := (acc: seq<Entry>, es: seq<Entry>) => (acc + es);
  var fp := (e: Entry) => (e.project == project);
  var fm := (e: Entry) => ((e.project == project) && e.role.Maintainer?);
  FilterFoldCat(cat, fp, [], per, i);
  FilterFoldCat(cat, fm, [], per, i);
  ProofLib.FilterNil(fp, []);
  ProofLib.FilterNil(fm, []);
  FilterAll(fp, per[i]);
  assert ProofLib.Filter(fp, entries) == ProofLib.Filter(fp, per[i]);
  assert ProofLib.Filter(fp, per[i]) == per[i];
  PlacedInFilter(entries, project);
  assert placedIn(entries, project) == entriesTotal(ProofLib.Filter(fp, entries));
  MaintainedInFilter(entries, project);
  assert ProofLib.Filter(fm, entries) == ProofLib.Filter(fm, per[i]);
}

lemma ShareSums(period: int, total: seq<int>, projects: seq<ProjectMonth>, i: int, project: string, entries: seq<Entry>)
  requires 0 <= i < |projects| && project == projects[i].project
  requires entries == distribute(period, total, projects).entries
  ensures settlement__money_compareAmounts(placedIn(entries, project), partIn(projectParts(total, projects), project)) <= 0
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(maintainedIn(entries, project), settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(partIn(projectParts(total, projects), project), settlement__money_smallAmount(maintainerBasisPoints))) <= 0
{
  var parts := projectParts(total, projects);
  var per := seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(parts, p.project)));
  EntriesAsFold(period, total, projects);
  hide distribute;
  var part := partIn(parts, project);
  PartValidAny(total, projects, i);
  forall j: int, x: Entry | 0 <= j < |per| && j != i && x in per[j]
    ensures x.project != project
  {
    OthersElsewhere(period, total, projects, i, j, x);
  }
  assert per[i] == projectEntries(period, projects[i], part);
  ProjectSums(period, projects[i], part, project);
  FilterToOwn(per, i, project, entries);
}

lemma lawMaintainersWithinAQuarter_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawMaintainersWithinAQuarter(period, total, projects) == true)
{
  var d := distribute(period, total, projects);
  forall s | s in d.projects
    ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(maintainedIn(d.entries, s.project), settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(s.part, settlement__money_smallAmount(maintainerBasisPoints))) <= 0
  {
    var i :| 0 <= i < |d.projects| && d.projects[i] == s;
    ShareFields(period, total, projects, i);
    ShareSums(period, total, projects, i, projects[i].project, d.entries);
  }
}

lemma FillRoundShape(total: seq<int>, cap: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  ensures fillRound(total, cap, projects, capped) == (var local_0 := uncappedOf(projects, capped);
    var local_1 := restAfterCaps(total, cap, capped);
    var local_2 := totalWeight(local_0);
    (capped + (var s_map := ProofLib.Filter((p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(local_1, projectWeight(p)), settlement__money_multiplyAmounts(cap, local_2)) > 0), local_0); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var p := s_map[i_map]; p.project))))
{
}

lemma AppendNames(projects: seq<ProjectMonth>, capped: seq<string>, sm: seq<ProjectMonth>, names: seq<string>, after: seq<string>)
  requires forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j]
  requires forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  requires forall k :: 0 <= k < |sm| ==> sm[k] in projects && settlement__money_positiveAmount(projectWeight(sm[k])) && sm[k].project !in capped
  requires ProofLib.DistinctBy(sm, (p: ProjectMonth) => p.project)
  requires |names| == |sm| && forall k :: 0 <= k < |sm| ==> names[k] == sm[k].project
  requires after == capped + names
  ensures forall i, j :: 0 <= i < j < |after| ==> after[i] != after[j]
  ensures forall n :: n in after ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  ensures after == capped || (|after| > |capped| && exists n :: n in after && n !in capped)
{
  forall i, j | 0 <= i < j < |after|
    ensures after[i] != after[j]
  {
    if j >= |capped| && i < |capped| {
      assert after[j] == sm[j - |capped|].project;
    } else if i >= |capped| {
      assert after[i] == sm[i - |capped|].project && after[j] == sm[j - |capped|].project;
    }
  }
  forall n | n in after
    ensures exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  {
    if n !in capped {
      var k :| 0 <= k < |names| && names[k] == n;
      assert sm[k] in projects && sm[k].project == n;
    }
  }
  if |sm| == 0 {
    assert names == [];
    assert after == capped;
  } else {
    assert |after| > |capped|;
    assert after[|capped|] == sm[0].project;
    assert after[|capped|] in after;
  }
}

lemma FillRoundFacts(total: seq<int>, cap: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  requires validMonth(total, projects)
  requires forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j]
  requires forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  ensures var after := fillRound(total, cap, projects, capped);
    (forall i, j :: 0 <= i < j < |after| ==> after[i] != after[j])
    && (forall n :: n in after ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
    && (after == capped || (|after| > |capped| && exists n :: n in after && n !in capped))
{
  FillRoundShape(total, cap, projects, capped);
  UncappedFrom(projects, capped);
  var local_0 := uncappedOf(projects, capped);
  var local_1 := restAfterCaps(total, cap, capped);
  var local_2 := totalWeight(local_0);
  var exceeds := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(local_1, projectWeight(p)), settlement__money_multiplyAmounts(cap, local_2)) > 0);
  var s_map := ProofLib.Filter(exceeds, local_0);
  var names := seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var p := s_map[i_map]; p.project);
  var after := fillRound(total, cap, projects, capped);
  assert after == capped + names;
  forall k | 0 <= k < |s_map|
    ensures s_map[k] in local_0 && s_map[k] in projects && settlement__money_positiveAmount(projectWeight(s_map[k])) && s_map[k].project !in capped
  {
    ProofLib.FilterMember(exceeds, local_0, s_map[k]);
  }
  var key := (p: ProjectMonth) => p.project;
  assert ProofLib.DistinctBy(projects, key) by {
    forall i, j | 0 <= i < |projects| && 0 <= j < |projects| && i != j
      ensures projects[i].project != projects[j].project
    {
      DistinctNamesAt(total, projects, projects[i], i, j);
    }
  }
  ProofLib.FilterKeepsDistinctBy((p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))), projects, key);
  ProofLib.FilterKeepsDistinctBy(exceeds, local_0, key);
  AppendNames(projects, capped, s_map, names, after);
}

lemma FillRoundStable(total: seq<int>, cap: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, p: ProjectMonth)
  requires fillRound(total, cap, projects, capped) == capped
  requires p in uncappedOf(projects, capped)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(restAfterCaps(total, cap, capped), projectWeight(p)), settlement__money_multiplyAmounts(cap, totalWeight(uncappedOf(projects, capped)))) <= 0
{
  FillRoundShape(total, cap, projects, capped);
  var local_0 := uncappedOf(projects, capped);
  var local_1 := restAfterCaps(total, cap, capped);
  var local_2 := totalWeight(local_0);
  var exceeds := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(local_1, projectWeight(p)), settlement__money_multiplyAmounts(cap, local_2)) > 0);
  var s_map := ProofLib.Filter(exceeds, local_0);
  var names := seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var p := s_map[i_map]; p.project);
  assert capped + names == capped;
  assert |s_map| == 0;
  ProofLib.FilterMember(exceeds, local_0, p);
}

lemma StableStays(fr: (seq<string>, ProjectMonth) -> seq<string>, total: seq<int>, projects: seq<ProjectMonth>, c: seq<string>, xs: seq<ProjectMonth>)
  requires forall a, x :: fr(a, x) == fillRound(total, capOf(total), projects, a)
  requires fillRound(total, capOf(total), projects, c) == c
  ensures Std.Collections.Seq.FoldLeft(fr, c, xs) == c
  decreases |xs|
{
  if |xs| > 0 {
    StableStays(fr, total, projects, c, xs[1..]);
  }
}

lemma Rounds(fr: (seq<string>, ProjectMonth) -> seq<string>, total: seq<int>, projects: seq<ProjectMonth>, c: seq<string>, xs: seq<ProjectMonth>)
  requires validMonth(total, projects)
  requires forall a, x :: fr(a, x) == fillRound(total, capOf(total), projects, a)
  requires forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j]
  requires forall n :: n in c ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  ensures var after := Std.Collections.Seq.FoldLeft(fr, c, xs);
    (forall i, j :: 0 <= i < j < |after| ==> after[i] != after[j])
    && (forall n :: n in after ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
    && (fillRound(total, capOf(total), projects, after) == after || |after| >= |c| + |xs|)
  decreases |xs|
{
  FillRoundFacts(total, capOf(total), projects, c);
  if |xs| > 0 {
    var next := fr(c, xs[0]);
    if next == c {
      StableStays(fr, total, projects, c, xs);
    } else {
      Rounds(fr, total, projects, next, xs[1..]);
    }
  }
}

lemma SeqSetCard<T>(s: seq<T>)
  ensures |(set x | x in s)| <= |s|
  ensures (forall i, j :: 0 <= i < j < |s| ==> s[i] != s[j]) ==> |(set x | x in s)| == |s|
  decreases |s|
{
  if |s| > 0 {
    SeqSetCard(s[1..]);
    assert (set x | x in s) == {s[0]} + (set x | x in s[1..]);
    if forall i, j :: 0 <= i < j < |s| ==> s[i] != s[j] {
      assert forall i, j :: 0 <= i < j < |s[1..]| ==> s[1..][i] == s[i + 1] && s[1..][j] == s[j + 1];
      assert s[0] !in s[1..];
    }
  } else {
    assert (set x | x in s) == {};
  }
}

lemma CappedFold(total: seq<int>, projects: seq<ProjectMonth>)
  requires validMonth(total, projects)
  ensures var c := cappedProjects(total, projects);
    (forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j])
    && (forall n :: n in c ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
    && (fillRound(total, capOf(total), projects, c) == c || |c| >= |projects|)
{
  var local_3 := capOf(total);
  var fr := (capped: seq<string>, p: ProjectMonth) => fillRound(total, local_3, projects, capped);
  assert cappedProjects(total, projects) == Std.Collections.Seq.FoldLeft(fr, [], projects);
  Rounds(fr, total, projects, [], projects);
}

lemma FewerNames(projects: seq<ProjectMonth>, c: seq<string>, extra: string)
  requires forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j]
  requires forall n :: n in c ==> exists q :: q in projects && q.project == n
  requires extra !in c && exists q :: q in projects && q.project == extra
  ensures |c| < |projects|
{
  var names := seq(|projects|, j requires 0 <= j < |projects| => projects[j].project);
  SeqSetCard(c);
  SeqSetCard(names);
  var cs := set x | x in c;
  var ns := set x | x in names;
  forall n | n in cs
    ensures n in ns
  {
    var r :| r in projects && r.project == n;
    var j :| 0 <= j < |projects| && projects[j] == r;
    assert names[j] == n;
  }
  var q :| q in projects && q.project == extra;
  var qi :| 0 <= qi < |projects| && projects[qi] == q;
  assert names[qi] == extra;
  assert cs <= ns - {extra};
  ProofLib.SubsetCard(cs, ns - {extra});
}

lemma CappedStable(total: seq<int>, projects: seq<ProjectMonth>)
  requires validMonth(total, projects)
  ensures fillRound(total, capOf(total), projects, cappedProjects(total, projects)) == cappedProjects(total, projects)
  ensures forall n :: n in cappedProjects(total, projects) ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
{
  var c := cappedProjects(total, projects);
  var after := fillRound(total, capOf(total), projects, c);
  CappedFold(total, projects);
  FillRoundFacts(total, capOf(total), projects, c);
  hide *;
  if after != c {
    var extra :| extra in after && extra !in c;
    FewerNames(projects, c, extra);
  }
}

lemma FoldPositive<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<int>, xs: seq<T>, k: int)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a)
  requires settlement__money_positiveAmount(a) || (0 <= k < |xs| && settlement__money_positiveAmount(g(xs[k])))
  ensures settlement__money_positiveAmount(Std.Collections.Seq.FoldLeft(f, a, xs))
  decreases |xs|
{
  if |xs| > 0 {
    settlement__money_lawPositiveAddition_ensures(a, g(xs[0]));
    settlement__money_lawAdditionValid_ensures(a, g(xs[0]));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1];
    FoldPositive(f, g, f(a, xs[0]), xs[1..], k - 1);
  }
}

lemma QuotientWithinCap(share: seq<int>, w: seq<int>, cap: seq<int>)
  requires settlement__money_validAmount(share) && settlement__money_validAmount(w) && settlement__money_validAmount(cap)
  requires settlement__money_positiveAmount(w)
  requires settlement__money_compareAmounts(share, settlement__money_multiplyAmounts(cap, w)) <= 0
  ensures settlement__money_compareAmounts(settlement__money_divideAmounts(share, w).quotient, cap) <= 0
{
  var limit := settlement__money_multiplyAmounts(cap, w);
  settlement__money_lawMultiplyValid_ensures(cap, w);
  var q := settlement__money_divideAmounts(share, w).quotient;
  var r := settlement__money_divideAmounts(share, w).remainder;
  settlement__money_lawDivisionValid_ensures(share, w);
  settlement__money_lawDivisionReconstructs_ensures(share, w);
  var qw := settlement__money_multiplyAmounts(q, w);
  settlement__money_lawMultiplyValid_ensures(q, w);
  settlement__money_lawAdditionValid_ensures(qw, r);
  settlement__money_lawAddMonotone_ensures(qw, r);
  settlement__money_lawNumericOrderTotal_ensures(qw, settlement__money_addAmounts(qw, r));
  LeEq(qw, settlement__money_addAmounts(qw, r), share);
  settlement__money_lawNumericOrderTransitive_ensures(qw, share, limit);
  settlement__money_lawMultiplyCancellation_ensures(q, cap, w);
}

lemma UncappedWeightPositive(total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, p: ProjectMonth)
  requires validMonth(total, projects)
  requires p in uncappedOf(projects, capped)
  ensures settlement__money_validAmount(totalWeight(uncappedOf(projects, capped)))
  ensures settlement__money_positiveAmount(totalWeight(uncappedOf(projects, capped)))
{
  ZeroNotPositive();
  var uncapped := uncappedOf(projects, capped);
  UncappedFrom(projects, capped);
  TotalWeightValid(total, projects, uncapped);
  var k :| 0 <= k < |uncapped| && uncapped[k] == p;
  forall i | 0 <= i < |uncapped|
    ensures settlement__money_validAmount(projectWeight(uncapped[i]))
  {
    WeightValid(total, projects, uncapped[i]);
  }
  FoldPositive((sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p)), (p: ProjectMonth) => projectWeight(p), settlement__money_zero, uncapped, k);
}

lemma UncappedWithinCap(total: seq<int>, projects: seq<ProjectMonth>, p: ProjectMonth)
  requires validMonth(total, projects) && p in projects
  requires settlement__money_positiveAmount(projectWeight(p))
  requires p.project !in cappedProjects(total, projects)
  ensures settlement__money_compareAmounts(settlement__money_divideAmounts(settlement__money_multiplyAmounts(restAfterCaps(total, capOf(total), cappedProjects(total, projects)), projectWeight(p)), totalWeight(uncappedOf(projects, cappedProjects(total, projects)))).quotient, capOf(total)) <= 0
{
  var cap := capOf(total);
  var capped := cappedProjects(total, projects);
  var uncapped := uncappedOf(projects, capped);
  var rest := restAfterCaps(total, cap, capped);
  var pw := projectWeight(p);
  CapValid(total);
  CappedStable(total, projects);
  UncappedFrom(projects, capped);
  ProofLib.FilterMember((p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))), projects, p);
  assert p in uncapped;
  FillRoundStable(total, cap, projects, capped, p);
  RestValid(total, cap, capped);
  WeightValid(total, projects, p);
  UncappedWeightPositive(total, projects, capped, p);
  settlement__money_lawMultiplyValid_ensures(rest, pw);
  QuotientWithinCap(settlement__money_multiplyAmounts(rest, pw), totalWeight(uncapped), cap);
}

lemma PartWithinCap(total: seq<int>, projects: seq<ProjectMonth>, j: int)
  requires 0 <= j < |projects|
  ensures settlement__money_compareAmounts(projectParts(total, projects)[j].amount, capOf(total)) <= 0
{
  ZeroNotPositive();
  var parts := projectParts(total, projects);
  var cap := capOf(total);
  var p := projects[j];
  if !settlement__money_validAmount(total) {
    assert cap == settlement__money_zero;
    ProjectPartsAt(total, projects, j);
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  } else if !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(p)) {
    CapValid(total);
    ProjectPartsAt(total, projects, j);
    settlement__money_lawZeroOrder_ensures(cap);
  } else if p.project in cappedProjects(total, projects) {
    assert parts[j].amount == cap;
    settlement__money_lawEqualReflexive_ensures(cap);
  } else {
    UncappedWithinCap(total, projects, p);
  }
}

lemma PartInAt(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires 0 <= i < |projects|
  ensures settlement__money_compareAmounts(partIn(projectParts(total, projects), projects[i].project), capOf(total)) <= 0
{
  ZeroNotPositive();
  var parts := projectParts(total, projects);
  var name := projects[i].project;
  if validMonth(total, projects) {
    ProjectPartsAt(total, projects, i);
    forall j | 0 <= j < |parts| && parts[j].project == name
      ensures parts[j].amount == parts[i].amount
    {
      ProjectPartsAt(total, projects, j);
      if j != i {
        DistinctNamesAt(total, projects, projects[i], i, j);
      }
    }
    PartInConst(parts, name, settlement__money_zero, parts[i].amount);
    PartWithinCap(total, projects, i);
  } else {
    PartZero(total, projects, projects[i]);
    if settlement__money_validAmount(total) {
      CapValid(total);
      settlement__money_lawZeroOrder_ensures(capOf(total));
    } else {
      settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
    }
  }
}

lemma lawNoProjectAboveCap_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawNoProjectAboveCap(period, total, projects) == true)
{
  var d := distribute(period, total, projects);
  forall s | s in d.projects
    ensures settlement__money_compareAmounts(s.part, capOf(total)) <= 0 && settlement__money_compareAmounts(s.placed, s.part) <= 0
  {
    var i :| 0 <= i < |d.projects| && d.projects[i] == s;
    ShareFields(period, total, projects, i);
    ShareSums(period, total, projects, i, projects[i].project, d.entries);
    PartInAt(total, projects, i);
  }
}

lemma LeTrans(a: seq<int>, b: seq<int>, c: seq<int>)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_validAmount(c)
  requires settlement__money_compareAmounts(a, b) <= 0 && settlement__money_compareAmounts(b, c) <= 0
  ensures settlement__money_compareAmounts(a, c) <= 0
{
  settlement__money_lawNumericOrderTransitive_ensures(a, b, c);
}

lemma AddBothLe(a: seq<int>, b: seq<int>, x: seq<int>, y: seq<int>)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_validAmount(x) && settlement__money_validAmount(y)
  requires settlement__money_compareAmounts(a, b) <= 0 && settlement__money_compareAmounts(x, y) <= 0
  ensures settlement__money_compareAmounts(settlement__money_addAmounts(a, x), settlement__money_addAmounts(b, y)) <= 0
{
  settlement__money_lawAddOrder_ensures(a, b, x);
  settlement__money_lawAddOrder_ensures(x, y, b);
  settlement__money_lawAddCommutative_ensures(b, x);
  settlement__money_lawAddCommutative_ensures(b, y);
  settlement__money_lawAdditionValid_ensures(a, x);
  settlement__money_lawAdditionValid_ensures(b, x);
  settlement__money_lawAdditionValid_ensures(b, y);
  LeTrans(settlement__money_addAmounts(a, x), settlement__money_addAmounts(b, x), settlement__money_addAmounts(b, y));
}

lemma SumLe<T, U>(f1: (seq<int>, T) -> seq<int>, g1: T -> seq<int>, f2: (seq<int>, U) -> seq<int>, g2: U -> seq<int>, a: seq<int>, b: seq<int>, xs: seq<T>, ys: seq<U>)
  requires forall acc, x :: f1(acc, x) == settlement__money_addAmounts(acc, g1(x))
  requires forall acc, y :: f2(acc, y) == settlement__money_addAmounts(acc, g2(y))
  requires |xs| == |ys|
  requires forall i :: 0 <= i < |xs| ==> (settlement__money_validAmount(g1(xs[i])) && settlement__money_validAmount(g2(ys[i]))
    && settlement__money_compareAmounts(g1(xs[i]), g2(ys[i])) <= 0)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_compareAmounts(a, b) <= 0
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f1, a, xs)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f2, b, ys))
  ensures settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(f1, a, xs), Std.Collections.Seq.FoldLeft(f2, b, ys)) <= 0
  decreases |xs|
{
  FoldAddValid(f1, g1, a, xs);
  FoldAddValid(f2, g2, b, ys);
  if |xs| > 0 {
    AddBothLe(a, b, g1(xs[0]), g2(ys[0]));
    settlement__money_lawAdditionValid_ensures(a, g1(xs[0]));
    settlement__money_lawAdditionValid_ensures(b, g2(ys[0]));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1] && ys[1..][i] == ys[i + 1];
    SumLe(f1, g1, f2, g2, f1(a, xs[0]), f2(b, ys[0]), xs[1..], ys[1..]);
  }
}

lemma SumEq<T, U>(f1: (seq<int>, T) -> seq<int>, g1: T -> seq<int>, f2: (seq<int>, U) -> seq<int>, g2: U -> seq<int>, a: seq<int>, b: seq<int>, xs: seq<T>, ys: seq<U>)
  requires forall acc, x :: f1(acc, x) == settlement__money_addAmounts(acc, g1(x))
  requires forall acc, y :: f2(acc, y) == settlement__money_addAmounts(acc, g2(y))
  requires |xs| == |ys|
  requires forall i :: 0 <= i < |xs| ==> (settlement__money_validAmount(g1(xs[i])) && settlement__money_validAmount(g2(ys[i]))
    && settlement__money_equalAmounts(g1(xs[i]), g2(ys[i])))
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_equalAmounts(a, b)
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f1, a, xs), Std.Collections.Seq.FoldLeft(f2, b, ys))
{
  forall i | 0 <= i < |xs|
    ensures settlement__money_compareAmounts(g2(ys[i]), g1(xs[i])) <= 0
  {
    settlement__money_lawNumericOrderTotal_ensures(g1(xs[i]), g2(ys[i]));
  }
  settlement__money_lawNumericOrderTotal_ensures(a, b);
  SumLe(f1, g1, f2, g2, a, b, xs, ys);
  SumLe(f2, g2, f1, g1, b, a, ys, xs);
  settlement__money_lawNumericOrderTotal_ensures(Std.Collections.Seq.FoldLeft(f1, a, xs), Std.Collections.Seq.FoldLeft(f2, b, ys));
}

lemma SumScale<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, fm: (seq<int>, T) -> seq<int>, c: seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall acc, x :: fm(acc, x) == settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(c, g(x)))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(c) && settlement__money_validAmount(a)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, a, xs))
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(fm, settlement__money_multiplyAmounts(c, a), xs), settlement__money_multiplyAmounts(c, Std.Collections.Seq.FoldLeft(f, a, xs)))
  decreases |xs|
{
  FoldAddValid(f, g, a, xs);
  settlement__money_lawMultiplyValid_ensures(c, a);
  if |xs| == 0 {
    settlement__money_lawEqualReflexive_ensures(settlement__money_multiplyAmounts(c, a));
  } else {
    var g0 := g(xs[0]);
    var r := xs[1..];
    assert forall i :: 0 <= i < |r| ==> r[i] == xs[i + 1];
    var a1 := settlement__money_addAmounts(a, g0);
    settlement__money_lawAdditionValid_ensures(a, g0);
    SumScale(f, g, fm, c, a1, r);
    settlement__money_lawMultiplyValid_ensures(c, g0);
    var ca := settlement__money_multiplyAmounts(c, a);
    var cg := settlement__money_multiplyAmounts(c, g0);
    var step := settlement__money_addAmounts(ca, cg);
    settlement__money_lawAdditionValid_ensures(ca, cg);
    settlement__money_lawMultiplyAddition_ensures(c, a, g0);
    EqSym(settlement__money_multiplyAmounts(c, a1), step);
    settlement__money_lawMultiplyValid_ensures(c, a1);
    forall i | 0 <= i < |r|
      ensures settlement__money_validAmount(settlement__money_multiplyAmounts(c, g(r[i])))
    {
      settlement__money_lawMultiplyValid_ensures(c, g(r[i]));
    }
    FoldCongruent(fm, (x: T) => settlement__money_multiplyAmounts(c, g(x)), step, settlement__money_multiplyAmounts(c, a1), r);
    EqTrans(Std.Collections.Seq.FoldLeft(fm, step, r), Std.Collections.Seq.FoldLeft(fm, settlement__money_multiplyAmounts(c, a1), r), settlement__money_multiplyAmounts(c, Std.Collections.Seq.FoldLeft(f, a1, r)));
  }
}

lemma SumScaleZero<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, fm: (seq<int>, T) -> seq<int>, c: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall acc, x :: fm(acc, x) == settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(c, g(x)))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(c)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs))
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fm, settlement__money_zero, xs))
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(fm, settlement__money_zero, xs), settlement__money_multiplyAmounts(c, Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs)))
{
  var z := settlement__money_zero;
  ZeroNotPositive();
  SumScale(f, g, fm, c, z, xs);
  settlement__money_lawMultiplyZero_ensures(c);
  settlement__money_lawMultiplyValid_ensures(c, z);
  forall i | 0 <= i < |xs|
    ensures settlement__money_validAmount(settlement__money_multiplyAmounts(c, g(xs[i])))
  {
    settlement__money_lawMultiplyValid_ensures(c, g(xs[i]));
  }
  FoldAddValid(fm, (x: T) => settlement__money_multiplyAmounts(c, g(x)), z, xs);
  EqSym(settlement__money_multiplyAmounts(c, z), z);
  FoldCongruent(fm, (x: T) => settlement__money_multiplyAmounts(c, g(x)), z, settlement__money_multiplyAmounts(c, z), xs);
  EqTrans(Std.Collections.Seq.FoldLeft(fm, z, xs), Std.Collections.Seq.FoldLeft(fm, settlement__money_multiplyAmounts(c, z), xs), settlement__money_multiplyAmounts(c, Std.Collections.Seq.FoldLeft(f, z, xs)));
}

lemma SumFilter<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, keep: T -> bool, fk: (seq<int>, T) -> seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall acc, x :: fk(acc, x) == settlement__money_addAmounts(acc, if keep(x) then g(x) else settlement__money_zero)
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a)
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, a, ProofLib.Filter(keep, xs)), Std.Collections.Seq.FoldLeft(fk, a, xs))
  decreases |xs|
{
  ZeroNotPositive();
  var gk := (x: T) => if keep(x) then g(x) else settlement__money_zero;
  if |xs| == 0 {
    ProofLib.FilterNil(keep, xs);
    settlement__money_lawEqualReflexive_ensures(a);
  } else {
    ProofLib.FilterCons(keep, xs);
    var r := xs[1..];
    assert forall i :: 0 <= i < |r| ==> r[i] == xs[i + 1];
    var fr := ProofLib.Filter(keep, r);
    settlement__money_lawAdditionValid_ensures(a, g(xs[0]));
    if keep(xs[0]) {
      assert ProofLib.Filter(keep, xs) == [xs[0]] + fr;
      assert ([xs[0]] + fr)[1..] == fr;
      SumFilter(f, g, keep, fk, settlement__money_addAmounts(a, g(xs[0])), r);
    } else {
      assert ProofLib.Filter(keep, xs) == fr;
      SumFilter(f, g, keep, fk, a, r);
      var az := settlement__money_addAmounts(a, settlement__money_zero);
      settlement__money_lawZeroIdentity_ensures(a);
      settlement__money_lawAdditionValid_ensures(a, settlement__money_zero);
      EqSym(az, a);
      forall i | 0 <= i < |r|
        ensures settlement__money_validAmount(gk(r[i]))
      {
      }
      FoldCongruent(fk, gk, a, az, r);
      EqTrans(Std.Collections.Seq.FoldLeft(f, a, fr), Std.Collections.Seq.FoldLeft(fk, a, r), Std.Collections.Seq.FoldLeft(fk, az, r));
    }
  }
}

lemma FoldAtLeastStart<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(g(xs[i]))
  requires settlement__money_validAmount(a)
  ensures settlement__money_compareAmounts(a, Std.Collections.Seq.FoldLeft(f, a, xs)) <= 0
  decreases |xs|
{
  FoldAddValid(f, g, a, xs);
  if |xs| == 0 {
    settlement__money_lawEqualReflexive_ensures(a);
  } else {
    settlement__money_lawAddMonotone_ensures(a, g(xs[0]));
    settlement__money_lawAdditionValid_ensures(a, g(xs[0]));
    settlement__money_lawNumericOrderTotal_ensures(a, f(a, xs[0]));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1];
    FoldAtLeastStart(f, g, f(a, xs[0]), xs[1..]);
    FoldAddValid(f, g, f(a, xs[0]), xs[1..]);
    LeTrans(a, f(a, xs[0]), Std.Collections.Seq.FoldLeft(f, a, xs));
  }
}

lemma ConstSumValid<T>(f: (seq<int>, T) -> seq<int>, k: seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, k)
  requires settlement__money_validAmount(k) && settlement__money_validAmount(a)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, a, xs))
  ensures settlement__money_compareAmounts(a, Std.Collections.Seq.FoldLeft(f, a, xs)) <= 0
{
  FoldAddValid(f, (x: T) => k, a, xs);
  FoldAtLeastStart(f, (x: T) => k, a, xs);
}

lemma ConstSumLe<T, U>(f1: (seq<int>, T) -> seq<int>, f2: (seq<int>, U) -> seq<int>, k: seq<int>, a: seq<int>, b: seq<int>, xs: seq<T>, ys: seq<U>)
  requires forall acc, x :: f1(acc, x) == settlement__money_addAmounts(acc, k)
  requires forall acc, y :: f2(acc, y) == settlement__money_addAmounts(acc, k)
  requires settlement__money_validAmount(k) && settlement__money_validAmount(a) && settlement__money_validAmount(b)
  requires settlement__money_compareAmounts(a, b) <= 0 && |xs| <= |ys|
  ensures settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(f1, a, xs), Std.Collections.Seq.FoldLeft(f2, b, ys)) <= 0
  decreases |ys|
{
  ConstSumValid(f2, k, b, ys);
  if |xs| == 0 {
    assert Std.Collections.Seq.FoldLeft(f1, a, xs) == a;
    LeTrans(a, b, Std.Collections.Seq.FoldLeft(f2, b, ys));
  } else {
    var a1 := settlement__money_addAmounts(a, k);
    var b1 := settlement__money_addAmounts(b, k);
    settlement__money_lawEqualReflexive_ensures(k);
    AddBothLe(a, b, k, k);
    settlement__money_lawAdditionValid_ensures(a, k);
    settlement__money_lawAdditionValid_ensures(b, k);
    assert Std.Collections.Seq.FoldLeft(f1, a, xs) == Std.Collections.Seq.FoldLeft(f1, a1, xs[1..]);
    assert Std.Collections.Seq.FoldLeft(f2, b, ys) == Std.Collections.Seq.FoldLeft(f2, b1, ys[1..]);
    ConstSumLe(f1, f2, k, a1, b1, xs[1..], ys[1..]);
  }
}

lemma FoldZeros<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, a: seq<int>, xs: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall i :: 0 <= i < |xs| ==> (settlement__money_validAmount(g(xs[i])) && settlement__money_equalAmounts(g(xs[i]), settlement__money_zero))
  requires settlement__money_validAmount(a)
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, a, xs), a)
  decreases |xs|
{
  if |xs| == 0 {
    settlement__money_lawEqualReflexive_ensures(a);
  } else {
    var a1 := f(a, xs[0]);
    AddZeroRight(a, g(xs[0]));
    settlement__money_lawAdditionValid_ensures(a, g(xs[0]));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1];
    FoldZeros(f, g, a1, xs[1..]);
    EqTrans(Std.Collections.Seq.FoldLeft(f, a1, xs[1..]), a1, a);
  }
}

lemma Rearrange(a: seq<int>, b: seq<int>, x: seq<int>, y: seq<int>)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_validAmount(x) && settlement__money_validAmount(y)
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(settlement__money_addAmounts(a, b), settlement__money_addAmounts(x, y)),
    settlement__money_addAmounts(settlement__money_addAmounts(a, x), settlement__money_addAmounts(b, y)))
{
  var ab := settlement__money_addAmounts(a, b);
  var xy := settlement__money_addAmounts(x, y);
  var ax := settlement__money_addAmounts(a, x);
  var bandy := settlement__money_addAmounts(b, y);
  var bxy := settlement__money_addAmounts(b, xy);
  var bx := settlement__money_addAmounts(b, x);
  var xb := settlement__money_addAmounts(x, b);
  settlement__money_lawAdditionValid_ensures(a, b);
  settlement__money_lawAdditionValid_ensures(x, y);
  settlement__money_lawAdditionValid_ensures(a, x);
  settlement__money_lawAdditionValid_ensures(b, y);
  settlement__money_lawAdditionValid_ensures(b, xy);
  settlement__money_lawAdditionValid_ensures(b, x);
  settlement__money_lawAdditionValid_ensures(x, bandy);
  settlement__money_lawAdditionValid_ensures(bx, y);
  settlement__money_lawAddAssociative_ensures(a, b, xy);
  settlement__money_lawAddAssociative_ensures(b, x, y);
  EqSym(settlement__money_addAmounts(bx, y), bxy);
  settlement__money_lawAddCommutative_ensures(b, x);
  settlement__money_lawAddAssociative_ensures(x, b, y);
  EqTrans(bxy, settlement__money_addAmounts(xb, y), settlement__money_addAmounts(x, bandy));
  settlement__money_lawAddCongruence_ensures(bxy, settlement__money_addAmounts(x, bandy), a);
  settlement__money_lawAddAssociative_ensures(a, x, bandy);
  EqSym(settlement__money_addAmounts(ax, bandy), settlement__money_addAmounts(a, settlement__money_addAmounts(x, bandy)));
  EqTrans(settlement__money_addAmounts(ab, xy), settlement__money_addAmounts(a, bxy), settlement__money_addAmounts(a, settlement__money_addAmounts(x, bandy)));
  EqTrans(settlement__money_addAmounts(ab, xy), settlement__money_addAmounts(a, settlement__money_addAmounts(x, bandy)), settlement__money_addAmounts(ax, bandy));
}

lemma SumSplit<T, U>(fp: (seq<int>, T) -> seq<int>, gp: T -> seq<int>, fa: (seq<int>, U) -> seq<int>, ga: U -> seq<int>, fb: (seq<int>, U) -> seq<int>, gb: U -> seq<int>,
  p: seq<int>, a: seq<int>, b: seq<int>, xs: seq<T>, ys: seq<U>)
  requires forall acc, x :: fp(acc, x) == settlement__money_addAmounts(acc, gp(x))
  requires forall acc, y :: fa(acc, y) == settlement__money_addAmounts(acc, ga(y))
  requires forall acc, y :: fb(acc, y) == settlement__money_addAmounts(acc, gb(y))
  requires |xs| == |ys|
  requires forall i :: 0 <= i < |xs| ==> (settlement__money_validAmount(gp(xs[i])) && settlement__money_validAmount(ga(ys[i])) && settlement__money_validAmount(gb(ys[i]))
    && settlement__money_compareAmounts(gp(xs[i]), settlement__money_addAmounts(ga(ys[i]), gb(ys[i]))) <= 0)
  requires settlement__money_validAmount(p) && settlement__money_validAmount(a) && settlement__money_validAmount(b)
  requires settlement__money_compareAmounts(p, settlement__money_addAmounts(a, b)) <= 0
  ensures settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(fp, p, xs), settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fa, a, ys), Std.Collections.Seq.FoldLeft(fb, b, ys))) <= 0
  decreases |xs|
{
  if |xs| > 0 {
    var x := gp(xs[0]);
    var ya := ga(ys[0]);
    var yb := gb(ys[0]);
    settlement__money_lawAdditionValid_ensures(a, b);
    settlement__money_lawAdditionValid_ensures(ya, yb);
    settlement__money_lawAdditionValid_ensures(p, x);
    settlement__money_lawAdditionValid_ensures(a, ya);
    settlement__money_lawAdditionValid_ensures(b, yb);
    AddBothLe(p, settlement__money_addAmounts(a, b), x, settlement__money_addAmounts(ya, yb));
    Rearrange(a, b, ya, yb);
    settlement__money_lawAdditionValid_ensures(settlement__money_addAmounts(a, b), settlement__money_addAmounts(ya, yb));
    LeEq(settlement__money_addAmounts(p, x), settlement__money_addAmounts(settlement__money_addAmounts(a, b), settlement__money_addAmounts(ya, yb)),
      settlement__money_addAmounts(settlement__money_addAmounts(a, ya), settlement__money_addAmounts(b, yb)));
    assert forall i :: 0 <= i < |xs[1..]| ==> xs[1..][i] == xs[i + 1] && ys[1..][i] == ys[i + 1];
    SumSplit(fp, gp, fa, ga, fb, gb, fp(p, xs[0]), fa(a, ys[0]), fb(b, ys[0]), xs[1..], ys[1..]);
  }
}

lemma MulLeftMono(r: seq<int>, x: seq<int>, y: seq<int>)
  requires settlement__money_validAmount(r) && settlement__money_validAmount(x) && settlement__money_validAmount(y)
  requires settlement__money_compareAmounts(x, y) <= 0
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(r, x), settlement__money_multiplyAmounts(r, y)) <= 0
{
  ZeroNotPositive();
  settlement__money_lawMultiplyValid_ensures(r, x);
  settlement__money_lawMultiplyValid_ensures(r, y);
  settlement__money_lawMultiplyValid_ensures(x, r);
  settlement__money_lawMultiplyValid_ensures(y, r);
  if settlement__money_positiveAmount(r) {
    settlement__money_lawMultiplyCancellation_ensures(x, y, r);
    settlement__money_lawMultiplyCommutative_ensures(r, x);
    settlement__money_lawMultiplyCommutative_ensures(r, y);
    EqLe(settlement__money_multiplyAmounts(r, x), settlement__money_multiplyAmounts(x, r), settlement__money_multiplyAmounts(y, r));
    EqSym(settlement__money_multiplyAmounts(r, y), settlement__money_multiplyAmounts(y, r));
    LeEq(settlement__money_multiplyAmounts(r, x), settlement__money_multiplyAmounts(y, r), settlement__money_multiplyAmounts(r, y));
  } else {
    NotPositiveIsZero(r);
    settlement__money_lawMultiplyCongruence_ensures(r, settlement__money_zero, x);
    settlement__money_lawMultiplyCongruence_ensures(r, settlement__money_zero, y);
    settlement__money_lawMultiplyZero_ensures(x);
    settlement__money_lawMultiplyZero_ensures(y);
    EqTrans(settlement__money_multiplyAmounts(r, x), settlement__money_multiplyAmounts(settlement__money_zero, x), settlement__money_zero);
    EqTrans(settlement__money_multiplyAmounts(r, y), settlement__money_multiplyAmounts(settlement__money_zero, y), settlement__money_zero);
    EqSym(settlement__money_multiplyAmounts(r, y), settlement__money_zero);
    EqTrans(settlement__money_multiplyAmounts(r, x), settlement__money_zero, settlement__money_multiplyAmounts(r, y));
  }
}

lemma EntriesFlatten(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, fs: (seq<int>, seq<Entry>) -> seq<int>, init: seq<Entry>, per: seq<seq<Entry>>)
  requires forall a, b :: cat(a, b) == a + b
  requires forall acc, es :: fs(acc, es) == settlement__money_addAmounts(acc, entriesTotal(es))
  requires forall e :: e in init ==> settlement__money_validAmount(e.amount)
  requires forall j, e :: 0 <= j < |per| && e in per[j] ==> settlement__money_validAmount(e.amount)
  ensures settlement__money_validAmount(entriesTotal(Std.Collections.Seq.FoldLeft(cat, init, per)))
  ensures settlement__money_equalAmounts(entriesTotal(Std.Collections.Seq.FoldLeft(cat, init, per)), Std.Collections.Seq.FoldLeft(fs, entriesTotal(init), per))
  decreases |per|
{
  EntriesTotalValid(init);
  if |per| == 0 {
    settlement__money_lawEqualReflexive_ensures(entriesTotal(init));
  } else {
    var r := per[1..];
    assert forall j :: 0 <= j < |r| ==> r[j] == per[j + 1];
    var next := init + per[0];
    EntriesFlatten(cat, fs, next, r);
    var fE := (sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount);
    FoldConcatValue(fE, (e: Entry) => e.amount, init, per[0]);
    EntriesTotalValid(next);
    EntriesTotalValid(per[0]);
    settlement__money_lawAdditionValid_ensures(entriesTotal(init), entriesTotal(per[0]));
    forall j | 0 <= j < |r|
      ensures settlement__money_validAmount(entriesTotal(r[j]))
    {
      EntriesTotalValid(r[j]);
    }
    FoldCongruent(fs, (es: seq<Entry>) => entriesTotal(es), entriesTotal(next), settlement__money_addAmounts(entriesTotal(init), entriesTotal(per[0])), r);
    EqTrans(entriesTotal(Std.Collections.Seq.FoldLeft(cat, next, r)), Std.Collections.Seq.FoldLeft(fs, entriesTotal(next), r),
      Std.Collections.Seq.FoldLeft(fs, settlement__money_addAmounts(entriesTotal(init), entriesTotal(per[0])), r));
  }
}

lemma RestShape(total: seq<int>, cap: seq<int>, capped: seq<string>)
  ensures restAfterCaps(total, cap, capped) == Std.Collections.Seq.FoldLeft((rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, cap), total, capped)
{
}

lemma TransferCaps(fk: (seq<int>, string) -> seq<int>, fsub: (seq<int>, string) -> seq<int>, cap: seq<int>, k: seq<int>, r: seq<int>, ns: seq<string>)
  requires forall acc, n :: fk(acc, n) == settlement__money_addAmounts(acc, cap)
  requires forall acc, n :: fsub(acc, n) == settlement__money_subtractAmounts(acc, cap)
  requires settlement__money_validAmount(cap) && settlement__money_validAmount(k) && settlement__money_validAmount(r)
  requires settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, ns), r) <= 0
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fsub, r, ns)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, k, ns))
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, k, ns), Std.Collections.Seq.FoldLeft(fsub, r, ns)), settlement__money_addAmounts(k, r))
  decreases |ns|
{
  ZeroNotPositive();
  var g := (n: string) => cap;
  FoldAddValid(fk, g, k, ns);
  FoldSubtractValid(fsub, cap, r, ns);
  if |ns| == 0 {
    settlement__money_lawEqualReflexive_ensures(settlement__money_addAmounts(k, r));
  } else {
    var rest := ns[1..];
    var z := settlement__money_zero;
    var zc := settlement__money_addAmounts(z, cap);
    settlement__money_lawAdditionValid_ensures(z, cap);
    var sr := Std.Collections.Seq.FoldLeft(fk, z, rest);
    FoldAddValid(fk, g, z, rest);
    FoldShift(fk, g, zc, rest);
    assert Std.Collections.Seq.FoldLeft(fk, z, ns) == Std.Collections.Seq.FoldLeft(fk, zc, rest);
    settlement__money_lawAddCommutative_ensures(z, cap);
    settlement__money_lawZeroIdentity_ensures(cap);
    settlement__money_lawAddCongruence_ensures(zc, cap, sr);
    settlement__money_lawAdditionValid_ensures(zc, sr);
    settlement__money_lawAdditionValid_ensures(cap, sr);
    var s := Std.Collections.Seq.FoldLeft(fk, z, ns);
    EqTrans(s, settlement__money_addAmounts(zc, sr), settlement__money_addAmounts(cap, sr));
    EqSym(s, settlement__money_addAmounts(cap, sr));
    EqLe(settlement__money_addAmounts(cap, sr), s, r);
    settlement__money_lawAddMonotone_ensures(cap, sr);
    settlement__money_lawNumericOrderTotal_ensures(cap, settlement__money_addAmounts(cap, sr));
    LeTrans(cap, settlement__money_addAmounts(cap, sr), r);
    var r1 := settlement__money_subtractAmounts(r, cap);
    settlement__money_lawSubtractionValid_ensures(r, cap);
    settlement__money_lawNumericOrderTotal_ensures(cap, r);
    settlement__money_lawSubtractionReconstructs_ensures(r, cap);
    settlement__money_lawAddCommutative_ensures(cap, sr);
    settlement__money_lawAdditionValid_ensures(r1, cap);
    EqSym(settlement__money_addAmounts(r1, cap), r);
    LeEq(settlement__money_addAmounts(sr, cap), r, settlement__money_addAmounts(r1, cap));
    settlement__money_lawAddOrder_ensures(sr, r1, cap);
    var k1 := settlement__money_addAmounts(k, cap);
    settlement__money_lawAdditionValid_ensures(k, cap);
    TransferCaps(fk, fsub, cap, k1, r1, rest);
    assert Std.Collections.Seq.FoldLeft(fk, k, ns) == Std.Collections.Seq.FoldLeft(fk, k1, rest);
    assert Std.Collections.Seq.FoldLeft(fsub, r, ns) == Std.Collections.Seq.FoldLeft(fsub, r1, rest);
    settlement__money_lawAddAssociative_ensures(k, cap, r1);
    settlement__money_lawAddCommutative_ensures(cap, r1);
    settlement__money_lawAdditionValid_ensures(cap, r1);
    settlement__money_lawAddCongruence_ensures(settlement__money_addAmounts(cap, r1), r, k);
    settlement__money_lawAdditionValid_ensures(k1, r1);
    EqTrans(settlement__money_addAmounts(k1, r1), settlement__money_addAmounts(k, settlement__money_addAmounts(cap, r1)), settlement__money_addAmounts(k, r));
    EqTrans(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, k1, rest), Std.Collections.Seq.FoldLeft(fsub, r1, rest)), settlement__money_addAmounts(k1, r1), settlement__money_addAmounts(k, r));
  }
}

lemma RoundBound(fk: (seq<int>, string) -> seq<int>, total: seq<int>, cap: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  requires forall acc, n :: fk(acc, n) == settlement__money_addAmounts(acc, cap)
  requires validMonth(total, projects)
  requires settlement__money_validAmount(cap) && settlement__money_validAmount(restAfterCaps(total, cap, capped))
  ensures |fillRound(total, cap, projects, capped)| >= |capped|
  ensures fillRound(total, cap, projects, capped) == capped + fillRound(total, cap, projects, capped)[|capped|..]
  ensures settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, fillRound(total, cap, projects, capped)[|capped|..]), restAfterCaps(total, cap, capped)) <= 0
{
  ZeroNotPositive();
  FillRoundShape(total, cap, projects, capped);
  UncappedFrom(projects, capped);
  var local_0 := uncappedOf(projects, capped);
  var local_1 := restAfterCaps(total, cap, capped);
  var local_2 := totalWeight(local_0);
  var exceeds := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(local_1, projectWeight(p)), settlement__money_multiplyAmounts(cap, local_2)) > 0);
  var e := ProofLib.Filter(exceeds, local_0);
  var names := seq(|e|, i_map requires 0 <= i_map < |e| => var p := e[i_map]; p.project);
  var after := fillRound(total, cap, projects, capped);
  assert after == capped + names;
  assert after[|capped|..] == names;
  var z := settlement__money_zero;
  var fkE := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, cap);
  ProofLib.FoldLeftPointwise(fk, fkE, z, names, e);
  if |e| == 0 {
    settlement__money_lawZeroOrder_ensures(local_1);
  } else {
    forall i | 0 <= i < |e|
      ensures e[i] in local_0 && exceeds(e[i]) && e[i] in projects
    {
      ProofLib.FilterMember(exceeds, local_0, e[i]);
    }
    UncappedWeightPositive(total, projects, capped, e[0]);
    var w := local_2;
    var r := local_1;
    settlement__money_lawMultiplyValid_ensures(cap, w);
    settlement__money_lawMultiplyValid_ensures(w, cap);
    forall i | 0 <= i < |e|
      ensures settlement__money_validAmount(projectWeight(e[i]))
      ensures settlement__money_validAmount(settlement__money_multiplyAmounts(r, projectWeight(e[i])))
      ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(cap, w), settlement__money_multiplyAmounts(r, projectWeight(e[i]))) <= 0
    {
      WeightValid(total, projects, e[i]);
      settlement__money_lawMultiplyValid_ensures(r, projectWeight(e[i]));
      settlement__money_lawNumericOrderTotal_ensures(settlement__money_multiplyAmounts(r, projectWeight(e[i])), settlement__money_multiplyAmounts(cap, w));
    }
    var fcW := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(cap, w));
    var fRw := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(r, projectWeight(p)));
    var fWc := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(w, cap));
    var fwE := (sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p));
    SumLe(fcW, (p: ProjectMonth) => settlement__money_multiplyAmounts(cap, w), fRw, (p: ProjectMonth) => settlement__money_multiplyAmounts(r, projectWeight(p)), z, z, e, e);
    settlement__money_lawMultiplyCommutative_ensures(w, cap);
    settlement__money_lawEqualReflexive_ensures(z);
    SumEq(fWc, (p: ProjectMonth) => settlement__money_multiplyAmounts(w, cap), fcW, (p: ProjectMonth) => settlement__money_multiplyAmounts(cap, w), z, z, e, e);
    SumScaleZero(fkE, (p: ProjectMonth) => cap, fWc, w, e);
    SumScaleZero(fwE, (p: ProjectMonth) => projectWeight(p), fRw, r, e);
    var sk := Std.Collections.Seq.FoldLeft(fkE, z, e);
    var sw := Std.Collections.Seq.FoldLeft(fwE, z, e);
    var l1 := Std.Collections.Seq.FoldLeft(fcW, z, e);
    var l2 := Std.Collections.Seq.FoldLeft(fRw, z, e);
    var fwk := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if exceeds(p) then projectWeight(p) else settlement__money_zero);
    forall i | 0 <= i < |local_0|
      ensures settlement__money_validAmount(projectWeight(local_0[i]))
    {
      WeightValid(total, projects, local_0[i]);
    }
    SumFilter(fwE, (p: ProjectMonth) => projectWeight(p), exceeds, fwk, z, local_0);
    forall i | 0 <= i < |local_0|
      ensures settlement__money_compareAmounts(if exceeds(local_0[i]) then projectWeight(local_0[i]) else settlement__money_zero, projectWeight(local_0[i])) <= 0
    {
      settlement__money_lawEqualReflexive_ensures(projectWeight(local_0[i]));
      settlement__money_lawZeroOrder_ensures(projectWeight(local_0[i]));
    }
    SumLe(fwk, (p: ProjectMonth) => if exceeds(p) then projectWeight(p) else settlement__money_zero, fwE, (p: ProjectMonth) => projectWeight(p), z, z, local_0, local_0);
    assert Std.Collections.Seq.FoldLeft(fwE, z, local_0) == w;
    EqLe(sw, Std.Collections.Seq.FoldLeft(fwk, z, local_0), w);
    MulLeftMono(r, sw, w);
    var wsk := settlement__money_multiplyAmounts(w, sk);
    settlement__money_lawMultiplyValid_ensures(w, sk);
    settlement__money_lawMultiplyValid_ensures(r, sw);
    settlement__money_lawMultiplyValid_ensures(r, w);
    EqSym(Std.Collections.Seq.FoldLeft(fWc, z, e), wsk);
    EqTrans(wsk, Std.Collections.Seq.FoldLeft(fWc, z, e), l1);
    EqLe(wsk, l1, l2);
    LeEq(wsk, l2, settlement__money_multiplyAmounts(r, sw));
    LeTrans(wsk, settlement__money_multiplyAmounts(r, sw), settlement__money_multiplyAmounts(r, w));
    settlement__money_lawMultiplyCommutative_ensures(sk, w);
    settlement__money_lawMultiplyCommutative_ensures(r, w);
    settlement__money_lawMultiplyValid_ensures(sk, w);
    EqLe(settlement__money_multiplyAmounts(sk, w), wsk, settlement__money_multiplyAmounts(r, w));
    settlement__money_lawMultiplyCancellation_ensures(sk, r, w);
  }
}

lemma RoundStep(fk: (seq<int>, string) -> seq<int>, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  requires validMonth(total, projects)
  requires forall acc, n :: fk(acc, n) == settlement__money_addAmounts(acc, capOf(total))
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), capped)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, capped))
  requires settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, capped), restAfterCaps(total, capOf(total), capped)), total)
  ensures var after := fillRound(total, capOf(total), projects, capped);
    settlement__money_validAmount(restAfterCaps(total, capOf(total), after)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, after))
    && settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, after), restAfterCaps(total, capOf(total), after)), total)
{
  var cap := capOf(total);
  CapValid(total);
  var after := fillRound(total, cap, projects, capped);
  RoundBound(fk, total, cap, projects, capped);
  var ns := after[|capped|..];
  var z := settlement__money_zero;
  var fsub := (rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, cap);
  FoldConcat(fk, z, capped, ns);
  RestShape(total, cap, capped);
  RestShape(total, cap, after);
  FoldConcat(fsub, total, capped, ns);
  var k := Std.Collections.Seq.FoldLeft(fk, z, capped);
  var r := restAfterCaps(total, cap, capped);
  assert restAfterCaps(total, cap, after) == Std.Collections.Seq.FoldLeft(fsub, r, ns);
  assert Std.Collections.Seq.FoldLeft(fk, z, after) == Std.Collections.Seq.FoldLeft(fk, k, ns);
  TransferCaps(fk, fsub, cap, k, r, ns);
  EqTrans(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, k, ns), Std.Collections.Seq.FoldLeft(fsub, r, ns)), settlement__money_addAmounts(k, r), total);
}

lemma RoundsSum(fr: (seq<string>, ProjectMonth) -> seq<string>, fk: (seq<int>, string) -> seq<int>, total: seq<int>, projects: seq<ProjectMonth>, c: seq<string>, xs: seq<ProjectMonth>)
  requires validMonth(total, projects)
  requires forall a, x :: fr(a, x) == fillRound(total, capOf(total), projects, a)
  requires forall acc, n :: fk(acc, n) == settlement__money_addAmounts(acc, capOf(total))
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), c)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, c))
  requires settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, c), restAfterCaps(total, capOf(total), c)), total)
  ensures var after := Std.Collections.Seq.FoldLeft(fr, c, xs);
    settlement__money_validAmount(restAfterCaps(total, capOf(total), after)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, after))
    && settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, after), restAfterCaps(total, capOf(total), after)), total)
  decreases |xs|
{
  if |xs| > 0 {
    RoundStep(fk, total, projects, c);
    RoundsSum(fr, fk, total, projects, fr(c, xs[0]), xs[1..]);
  }
}

lemma CappedSum(fk: (seq<int>, string) -> seq<int>, total: seq<int>, projects: seq<ProjectMonth>)
  requires validMonth(total, projects)
  requires forall acc, n :: fk(acc, n) == settlement__money_addAmounts(acc, capOf(total))
  ensures var c := cappedProjects(total, projects);
    settlement__money_validAmount(restAfterCaps(total, capOf(total), c)) && settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, c))
    && settlement__money_equalAmounts(settlement__money_addAmounts(Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, c), restAfterCaps(total, capOf(total), c)), total)
{
  ZeroNotPositive();
  var local_3 := capOf(total);
  var fr := (capped: seq<string>, p: ProjectMonth) => fillRound(total, local_3, projects, capped);
  assert cappedProjects(total, projects) == Std.Collections.Seq.FoldLeft(fr, [], projects);
  CapValid(total);
  assert restAfterCaps(total, local_3, []) == total;
  assert Std.Collections.Seq.FoldLeft(fk, settlement__money_zero, []) == settlement__money_zero;
  settlement__money_lawAddCommutative_ensures(settlement__money_zero, total);
  settlement__money_lawZeroIdentity_ensures(total);
  RoundsSum(fr, fk, total, projects, [], projects);
}

lemma CountInCapped(total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  requires validMonth(total, projects)
  ensures |ProofLib.Filter((p: ProjectMonth) => p.project in capped, projects)| <= |capped|
{
  var inC := (p: ProjectMonth) => p.project in capped;
  var f := ProofLib.Filter(inC, projects);
  var key := (p: ProjectMonth) => p.project;
  assert ProofLib.DistinctBy(projects, key) by {
    forall i, j | 0 <= i < |projects| && 0 <= j < |projects| && i != j
      ensures projects[i].project != projects[j].project
    {
      DistinctNamesAt(total, projects, projects[i], i, j);
    }
  }
  ProofLib.FilterKeepsDistinctBy(inC, projects, key);
  var names := seq(|f|, j requires 0 <= j < |f| => f[j].project);
  SeqSetCard(names);
  SeqSetCard(capped);
  var ns := set x | x in names;
  var cs := set x | x in capped;
  forall n | n in ns
    ensures n in cs
  {
    var j :| 0 <= j < |names| && names[j] == n;
    ProofLib.FilterMember(inC, projects, f[j]);
  }
  ProofLib.SubsetCard(ns, cs);
}

lemma PartAtIndex(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires validMonth(total, projects) && 0 <= i < |projects|
  ensures partIn(projectParts(total, projects), projects[i].project) == projectParts(total, projects)[i].amount
{
  ZeroNotPositive();
  var parts := projectParts(total, projects);
  var name := projects[i].project;
  ProjectPartsAt(total, projects, i);
  forall j | 0 <= j < |parts| && parts[j].project == name
    ensures parts[j].amount == parts[i].amount
  {
    ProjectPartsAt(total, projects, j);
    if j != i {
      DistinctNamesAt(total, projects, projects[i], i, j);
    }
  }
  PartInConst(parts, name, settlement__money_zero, parts[i].amount);
}

lemma QuotientTimesBelow(share: seq<int>, w: seq<int>)
  requires settlement__money_validAmount(share) && settlement__money_validAmount(w) && settlement__money_positiveAmount(w)
  ensures settlement__money_validAmount(settlement__money_divideAmounts(share, w).quotient)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(w, settlement__money_divideAmounts(share, w).quotient), share) <= 0
{
  var q := settlement__money_divideAmounts(share, w).quotient;
  var r := settlement__money_divideAmounts(share, w).remainder;
  settlement__money_lawDivisionValid_ensures(share, w);
  settlement__money_lawDivisionReconstructs_ensures(share, w);
  var qw := settlement__money_multiplyAmounts(q, w);
  settlement__money_lawMultiplyValid_ensures(q, w);
  settlement__money_lawMultiplyValid_ensures(w, q);
  settlement__money_lawAdditionValid_ensures(qw, r);
  settlement__money_lawAddMonotone_ensures(qw, r);
  settlement__money_lawNumericOrderTotal_ensures(qw, settlement__money_addAmounts(qw, r));
  LeEq(qw, settlement__money_addAmounts(qw, r), share);
  settlement__money_lawMultiplyCommutative_ensures(w, q);
  EqLe(settlement__money_multiplyAmounts(w, q), qw, share);
}

lemma MulZeroBoth(w: seq<int>, r: seq<int>)
  requires settlement__money_validAmount(w) && settlement__money_validAmount(r)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(w, settlement__money_zero), settlement__money_multiplyAmounts(r, settlement__money_zero)) <= 0
{
  settlement__money_lawMultiplyZero_ensures(w);
  settlement__money_lawMultiplyZero_ensures(r);
  EqSym(settlement__money_multiplyAmounts(r, settlement__money_zero), settlement__money_zero);
  EqTrans(settlement__money_multiplyAmounts(w, settlement__money_zero), settlement__money_zero, settlement__money_multiplyAmounts(r, settlement__money_zero));
}

lemma SumBWithinRest(total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, cap: seq<int>)
  requires validMonth(total, projects) && settlement__money_validAmount(cap)
  ensures var r := restAfterCaps(total, cap, capped);
    var w := totalWeight(uncappedOf(projects, capped));
    var fb := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero);
    settlement__money_validAmount(Std.Collections.Seq.FoldLeft(fb, settlement__money_zero, projects))
    && settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft(fb, settlement__money_zero, projects), r) <= 0
{
  ZeroNotPositive();
  var z := settlement__money_zero;
  var r := restAfterCaps(total, cap, capped);
  var u := uncappedOf(projects, capped);
  var w := totalWeight(u);
  var keepU := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped)));
  var gb := (p: ProjectMonth) => if keepU(p) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else z;
  var fb := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero);
  RestValid(total, cap, capped);
  UncappedFrom(projects, capped);
  TotalWeightValid(total, projects, u);
  if exists p :: p in projects && keepU(p) {
    var p0 :| p0 in projects && keepU(p0);
    ProofLib.FilterMember(keepU, projects, p0);
    UncappedWeightPositive(total, projects, capped, p0);
    forall i | 0 <= i < |projects|
      ensures settlement__money_validAmount(gb(projects[i]))
      ensures settlement__money_validAmount(projectWeight(projects[i]))
      ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(w, gb(projects[i])), settlement__money_multiplyAmounts(r, if keepU(projects[i]) then projectWeight(projects[i]) else z)) <= 0
    {
      var p := projects[i];
      WeightValid(total, projects, p);
      settlement__money_lawMultiplyValid_ensures(r, projectWeight(p));
      if keepU(p) {
        QuotientTimesBelow(settlement__money_multiplyAmounts(r, projectWeight(p)), w);
      } else {
        MulZeroBoth(w, r);
      }
    }
    var gw := (p: ProjectMonth) => if keepU(p) then projectWeight(p) else z;
    var fw := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if keepU(p) then projectWeight(p) else settlement__money_zero);
    var fWb := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(w, gb(p)));
    var fRw := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, settlement__money_multiplyAmounts(r, gw(p)));
    var fT := (sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p));
    SumScaleZero(fb, gb, fWb, w, projects);
    forall i | 0 <= i < |projects|
      ensures settlement__money_validAmount(gw(projects[i]))
      ensures settlement__money_validAmount(settlement__money_multiplyAmounts(w, gb(projects[i])))
      ensures settlement__money_validAmount(settlement__money_multiplyAmounts(r, gw(projects[i])))
    {
      settlement__money_lawMultiplyValid_ensures(w, gb(projects[i]));
      settlement__money_lawMultiplyValid_ensures(r, gw(projects[i]));
    }
    SumLe(fWb, (p: ProjectMonth) => settlement__money_multiplyAmounts(w, gb(p)), fRw, (p: ProjectMonth) => settlement__money_multiplyAmounts(r, gw(p)), z, z, projects, projects);
    SumScaleZero(fw, gw, fRw, r, projects);
    SumFilter(fT, (p: ProjectMonth) => projectWeight(p), keepU, fw, z, projects);
    assert Std.Collections.Seq.FoldLeft(fT, z, ProofLib.Filter(keepU, projects)) == w;
    var sb := Std.Collections.Seq.FoldLeft(fb, z, projects);
    var sw := Std.Collections.Seq.FoldLeft(fw, z, projects);
    EqSym(w, sw);
    settlement__money_lawMultiplyCongruence_ensures(sw, w, r);
    var wsb := settlement__money_multiplyAmounts(w, sb);
    settlement__money_lawMultiplyValid_ensures(w, sb);
    settlement__money_lawMultiplyValid_ensures(r, sw);
    settlement__money_lawMultiplyValid_ensures(r, w);
    EqSym(Std.Collections.Seq.FoldLeft(fWb, z, projects), wsb);
    EqLe(wsb, Std.Collections.Seq.FoldLeft(fWb, z, projects), Std.Collections.Seq.FoldLeft(fRw, z, projects));
    LeEq(wsb, Std.Collections.Seq.FoldLeft(fRw, z, projects), settlement__money_multiplyAmounts(r, sw));
    LeEq(wsb, settlement__money_multiplyAmounts(r, sw), settlement__money_multiplyAmounts(r, w));
    settlement__money_lawMultiplyCommutative_ensures(sb, w);
    settlement__money_lawMultiplyValid_ensures(sb, w);
    EqLe(settlement__money_multiplyAmounts(sb, w), wsb, settlement__money_multiplyAmounts(r, w));
    settlement__money_lawMultiplyCancellation_ensures(sb, r, w);
  } else {
    forall i | 0 <= i < |projects|
      ensures settlement__money_validAmount(gb(projects[i])) && settlement__money_equalAmounts(gb(projects[i]), z)
    {
      assert !keepU(projects[i]);
      settlement__money_lawEqualReflexive_ensures(z);
    }
    FoldZeros(fb, gb, z, projects);
    FoldAddValid(fb, gb, z, projects);
    settlement__money_lawZeroOrder_ensures(r);
    EqLe(Std.Collections.Seq.FoldLeft(fb, z, projects), z, r);
  }
}

lemma PartSplitAt(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires validMonth(total, projects) && 0 <= i < |projects|
  ensures var cap := capOf(total);
    var capped := cappedProjects(total, projects);
    var r := restAfterCaps(total, cap, capped);
    var w := totalWeight(uncappedOf(projects, capped));
    var p := projects[i];
    var a := if (p.project in capped) then cap else settlement__money_zero;
    var b := if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero;
    settlement__money_validAmount(a) && settlement__money_validAmount(b) && settlement__money_validAmount(projectParts(total, projects)[i].amount)
    && settlement__money_compareAmounts(projectParts(total, projects)[i].amount, settlement__money_addAmounts(a, b)) <= 0
{
  ZeroNotPositive();
  var cap := capOf(total);
  var capped := cappedProjects(total, projects);
  var r := restAfterCaps(total, cap, capped);
  var u := uncappedOf(projects, capped);
  var w := totalWeight(u);
  var p := projects[i];
  var a := if (p.project in capped) then cap else settlement__money_zero;
  var b := if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero;
  var part := projectParts(total, projects)[i].amount;
  CapValid(total);
  RestValid(total, cap, capped);
  UncappedFrom(projects, capped);
  TotalWeightValid(total, projects, u);
  WeightValid(total, projects, p);
  settlement__money_lawMultiplyValid_ensures(r, projectWeight(p));
  settlement__money_lawDivisionValid_ensures(settlement__money_multiplyAmounts(r, projectWeight(p)), w);
  PartsValid(total, projects);
  settlement__money_lawAdditionValid_ensures(a, b);
  if !settlement__money_positiveAmount(projectWeight(p)) {
    assert part == settlement__money_zero;
    settlement__money_lawZeroOrder_ensures(settlement__money_addAmounts(a, b));
  } else if p.project in capped {
    assert part == cap && a == cap && b == settlement__money_zero;
    settlement__money_lawZeroIdentity_ensures(cap);
    EqSym(settlement__money_addAmounts(cap, settlement__money_zero), cap);
  } else {
    assert part == b && a == settlement__money_zero;
    settlement__money_lawAddCommutative_ensures(settlement__money_zero, b);
    settlement__money_lawZeroIdentity_ensures(b);
    EqSym(settlement__money_addAmounts(b, settlement__money_zero), b);
  }
}

lemma PartsWithinTotal(total: seq<int>, projects: seq<ProjectMonth>, partsSeq: seq<seq<int>>)
  requires validMonth(total, projects)
  requires |partsSeq| == |projects|
  requires forall i :: 0 <= i < |projects| ==> partsSeq[i] == partIn(projectParts(total, projects), projects[i].project)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft((acc: seq<int>, x: seq<int>) => settlement__money_addAmounts(acc, x), settlement__money_zero, partsSeq))
  ensures settlement__money_compareAmounts(Std.Collections.Seq.FoldLeft((acc: seq<int>, x: seq<int>) => settlement__money_addAmounts(acc, x), settlement__money_zero, partsSeq), total) <= 0
{
  ZeroNotPositive();
  var z := settlement__money_zero;
  var cap := capOf(total);
  var capped := cappedProjects(total, projects);
  var r := restAfterCaps(total, cap, capped);
  var w := totalWeight(uncappedOf(projects, capped));
  CapValid(total);
  RestValid(total, cap, capped);
  var fp := (acc: seq<int>, x: seq<int>) => settlement__money_addAmounts(acc, x);
  var inC := (p: ProjectMonth) => p.project in capped;
  var ga := (p: ProjectMonth) => if (p.project in capped) then cap else settlement__money_zero;
  var fa := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if (p.project in capped) then cap else settlement__money_zero);
  var gb := (p: ProjectMonth) => if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero;
  var fb := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, if (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped))) then settlement__money_divideAmounts(settlement__money_multiplyAmounts(r, projectWeight(p)), w).quotient else settlement__money_zero);
  forall i | 0 <= i < |partsSeq|
    ensures settlement__money_validAmount(partsSeq[i]) && settlement__money_validAmount(ga(projects[i])) && settlement__money_validAmount(gb(projects[i]))
    ensures settlement__money_compareAmounts(partsSeq[i], settlement__money_addAmounts(ga(projects[i]), gb(projects[i]))) <= 0
  {
    PartAtIndex(total, projects, i);
    PartSplitAt(total, projects, i);
  }
  settlement__money_lawAdditionValid_ensures(z, z);
  settlement__money_lawZeroOrder_ensures(settlement__money_addAmounts(z, z));
  SumSplit(fp, (x: seq<int>) => x, fa, ga, fb, gb, z, z, z, partsSeq, projects);
  FoldAddValid(fp, (x: seq<int>) => x, z, partsSeq);
  var sp := Std.Collections.Seq.FoldLeft(fp, z, partsSeq);
  var sa := Std.Collections.Seq.FoldLeft(fa, z, projects);
  var sb := Std.Collections.Seq.FoldLeft(fb, z, projects);
  FoldAddValid(fa, ga, z, projects);
  SumBWithinRest(total, projects, capped, cap);
  var fk := (acc: seq<int>, n: string) => settlement__money_addAmounts(acc, cap);
  CappedSum(fk, total, projects);
  var k := Std.Collections.Seq.FoldLeft(fk, z, capped);
  var fcap := (acc: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(acc, cap);
  SumFilter(fcap, (p: ProjectMonth) => cap, inC, fa, z, projects);
  CountInCapped(total, projects, capped);
  ConstSumLe(fcap, fk, cap, z, z, ProofLib.Filter(inC, projects), capped);
  ConstSumValid(fcap, cap, z, ProofLib.Filter(inC, projects));
  EqSym(Std.Collections.Seq.FoldLeft(fcap, z, ProofLib.Filter(inC, projects)), sa);
  EqLe(sa, Std.Collections.Seq.FoldLeft(fcap, z, ProofLib.Filter(inC, projects)), k);
  AddBothLe(sa, k, sb, r);
  settlement__money_lawAdditionValid_ensures(sa, sb);
  settlement__money_lawAdditionValid_ensures(k, r);
  LeTrans(sp, settlement__money_addAmounts(sa, sb), settlement__money_addAmounts(k, r));
  LeEq(sp, settlement__money_addAmounts(k, r), total);
}

lemma EntriesWithinTotal(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  requires settlement__money_validAmount(total)
  ensures settlement__money_validAmount(entriesTotal(distribute(period, total, projects).entries))
  ensures settlement__money_compareAmounts(entriesTotal(distribute(period, total, projects).entries), total) <= 0
{
  ZeroNotPositive();
  var z := settlement__money_zero;
  var parts := projectParts(total, projects);
  var per := seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(parts, p.project)));
  var cat := (acc: seq<Entry>, es: seq<Entry>) => (acc + es);
  EntriesAsFold(period, total, projects);
  var entries := distribute(period, total, projects).entries;
  assert entries == Std.Collections.Seq.FoldLeft(cat, [], per);
  EntriesValid(period, total, projects);
  EntriesTotalValid(entries);
  var partsSeq := seq(|projects|, i requires 0 <= i < |projects| => partIn(parts, projects[i].project));
  forall j: int, e: Entry | 0 <= j < |per| && e in per[j]
    ensures settlement__money_validAmount(e.amount)
  {
    PartValidAny(total, projects, j);
    ProjectSums(period, projects[j], partsSeq[j], projects[j].project);
  }
  var fs := (acc: seq<int>, es: seq<Entry>) => settlement__money_addAmounts(acc, entriesTotal(es));
  EntriesFlatten(cat, fs, [], per);
  assert entriesTotal([]) == z;
  forall i | 0 <= i < |per|
    ensures settlement__money_validAmount(entriesTotal(per[i])) && settlement__money_validAmount(partsSeq[i])
    ensures settlement__money_compareAmounts(entriesTotal(per[i]), partsSeq[i]) <= 0
  {
    PartValidAny(total, projects, i);
    ProjectSums(period, projects[i], partsSeq[i], projects[i].project);
    EntriesTotalValid(per[i]);
  }
  var fp := (acc: seq<int>, x: seq<int>) => settlement__money_addAmounts(acc, x);
  settlement__money_lawEqualReflexive_ensures(z);
  SumLe(fs, (es: seq<Entry>) => entriesTotal(es), fp, (x: seq<int>) => x, z, z, per, partsSeq);
  var sp := Std.Collections.Seq.FoldLeft(fp, z, partsSeq);
  if validMonth(total, projects) {
    PartsWithinTotal(total, projects, partsSeq);
  } else {
    forall i | 0 <= i < |partsSeq|
      ensures settlement__money_validAmount(partsSeq[i]) && settlement__money_equalAmounts(partsSeq[i], z)
    {
      PartZero(total, projects, projects[i]);
    }
    FoldZeros(fp, (x: seq<int>) => x, z, partsSeq);
    settlement__money_lawZeroOrder_ensures(total);
    EqLe(sp, z, total);
  }
  LeTrans(Std.Collections.Seq.FoldLeft(fs, z, per), sp, total);
  EqLe(entriesTotal(entries), Std.Collections.Seq.FoldLeft(fs, z, per), total);
}

lemma lawDistributionConserves_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawDistributionConserves(period, total, projects) == true)
{
  if settlement__money_validAmount(total) {
    var d := distribute(period, total, projects);
    EntriesWithinTotal(period, total, projects);
    var placed := entriesTotal(d.entries);
    assert d.carry == settlement__money_subtractAmounts(total, placed);
    settlement__money_lawNumericOrderTotal_ensures(placed, total);
    settlement__money_lawSubtractionReconstructs_ensures(total, placed);
    settlement__money_lawAddCommutative_ensures(placed, d.carry);
  }
}

lemma lawPlacedWithinShare_ensures(period: int, share: seq<int>, placedBefore: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawPlacedWithinShare(period, share, placedBefore, projects) == true)
{
  if settlement__money_validAmount(share) && settlement__money_validAmount(placedBefore) && settlement__money_compareAmounts(placedBefore, share) <= 0 {
    var o := outstanding(share, placedBefore);
    assert o == settlement__money_subtractAmounts(share, placedBefore);
    settlement__money_lawSubtractionValid_ensures(share, placedBefore);
    EntriesWithinTotal(period, o, projects);
    var placed := entriesTotal(distribute(period, o, projects).entries);
    settlement__money_lawEqualReflexive_ensures(placedBefore);
    AddBothLe(placedBefore, placedBefore, placed, o);
    settlement__money_lawNumericOrderTotal_ensures(placedBefore, share);
    settlement__money_lawSubtractionReconstructs_ensures(share, placedBefore);
    settlement__money_lawAddCommutative_ensures(placedBefore, o);
    LeEq(settlement__money_addAmounts(placedBefore, placed), settlement__money_addAmounts(placedBefore, o), share);
  }
}

// spec/fees/buybackDistribution.md, "Laws of the month's distribution"
lemma CompareFoldZero(a: seq<int>, b: seq<int>, f: (settlement__money_CompareFold, int) -> settlement__money_CompareFold, acc: settlement__money_CompareFold, xs: seq<int>)
  requires forall c: settlement__money_CompareFold, x: int :: f(c, x) == settlement__money_CompareFold((c.index + 1), (if (settlement__money_nthOr0_settlement__money(a, c.index, 0) == settlement__money_nthOr0_settlement__money(b, c.index, 0)) then c.comparison else (if (settlement__money_nthOr0_settlement__money(a, c.index, 0) > settlement__money_nthOr0_settlement__money(b, c.index, 0)) then 1 else -1)))
  ensures Std.Collections.Seq.FoldLeft(f, acc, xs).comparison == 0 <==>
    (acc.comparison == 0 && forall i :: acc.index <= i < acc.index + |xs| ==> settlement__money_nthOr0_settlement__money(a, i, 0) == settlement__money_nthOr0_settlement__money(b, i, 0))
  decreases |xs|
{
  if |xs| > 0 {
    CompareFoldZero(a, b, f, f(acc, xs[0]), xs[1..]);
  }
}

lemma EqDigits(a: seq<int>, b: seq<int>)
  ensures settlement__money_equalAmounts(a, b) <==> forall i :: 0 <= i ==> settlement__money_nthOr0_settlement__money(a, i, 0) == settlement__money_nthOr0_settlement__money(b, i, 0)
{
  var longest := (if (|a| >= |b|) then a else b);
  var f := (acc: settlement__money_CompareFold, ignored: int) => settlement__money_CompareFold((acc.index + 1), (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) == settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then acc.comparison else (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) > settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then 1 else -1)));
  assert settlement__money_compareAmounts(a, b) == Std.Collections.Seq.FoldLeft(f, settlement__money_CompareFold(0, 0), longest).comparison;
  CompareFoldZero(a, b, f, settlement__money_CompareFold(0, 0), longest);
}

lemma ShiftEq(n: int, r1: seq<int>, r2: seq<int>)
  requires settlement__money_equalAmounts(r1, r2)
  ensures settlement__money_equalAmounts([n] + r1, [n] + r2)
{
  EqDigits(r1, r2);
  EqDigits([n] + r1, [n] + r2);
  forall i | 0 <= i
    ensures settlement__money_nthOr0_settlement__money([n] + r1, i, 0) == settlement__money_nthOr0_settlement__money([n] + r2, i, 0)
  {
    if i > 0 {
      assert settlement__money_nthOr0_settlement__money([n] + r1, i, 0) == settlement__money_nthOr0_settlement__money(r1, i - 1, 0);
      assert settlement__money_nthOr0_settlement__money([n] + r2, i, 0) == settlement__money_nthOr0_settlement__money(r2, i - 1, 0);
    }
  }
}

lemma SmallAsProduct(d: seq<int>, k: int)
  requires settlement__money_validAmount(d) && 0 <= k < 1000
  ensures settlement__money_validAmount(settlement__money_multiplySmall(d, k))
  ensures settlement__money_validAmount(settlement__money_multiplyAmounts(d, [k]))
  ensures settlement__money_equalAmounts(settlement__money_multiplySmall(d, k), settlement__money_multiplyAmounts(d, [k]))
{
  var ms := settlement__money_multiplySmall(d, k);
  settlement__money_lawMultiplySmallValid_ensures(d, k);
  settlement__money_lawMultiplyValid_ensures(d, [k]);
  var f := (acc: settlement__money_ProductFold, digit: int) => settlement__money_ProductFold((acc.prefix + [0]), settlement__money_addAmounts(acc.product, (acc.prefix + settlement__money_multiplySmall(d, digit))));
  assert settlement__money_multiplyAmounts(d, [k]) == Std.Collections.Seq.FoldLeft(f, settlement__money_ProductFold([], settlement__money_zero), [k]).product;
  var init := settlement__money_ProductFold([], settlement__money_zero);
  assert [k][1..] == [];
  assert Std.Collections.Seq.FoldLeft(f, init, [k]) == Std.Collections.Seq.FoldLeft(f, f(init, k), []) == f(init, k);
  assert [] + ms == ms;
  assert f(init, k).product == settlement__money_addAmounts(settlement__money_zero, ms);
  settlement__money_lawAddCommutative_ensures(settlement__money_zero, ms);
  settlement__money_lawZeroIdentity_ensures(ms);
  EqSym(settlement__money_addAmounts(ms, settlement__money_zero), ms);
}

lemma SmallEq(d1: seq<int>, d2: seq<int>, k: int)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  requires 0 <= k < 1000
  ensures settlement__money_validAmount(settlement__money_multiplySmall(d1, k)) && settlement__money_validAmount(settlement__money_multiplySmall(d2, k))
  ensures settlement__money_equalAmounts(settlement__money_multiplySmall(d1, k), settlement__money_multiplySmall(d2, k))
{
  SmallAsProduct(d1, k);
  SmallAsProduct(d2, k);
  settlement__money_lawMultiplyCongruence_ensures(d1, d2, [k]);
  EqTrans(settlement__money_multiplySmall(d1, k), settlement__money_multiplyAmounts(d1, [k]), settlement__money_multiplyAmounts(d2, [k]));
  EqSym(settlement__money_multiplySmall(d2, k), settlement__money_multiplyAmounts(d2, [k]));
  EqTrans(settlement__money_multiplySmall(d1, k), settlement__money_multiplyAmounts(d2, [k]), settlement__money_multiplySmall(d2, k));
}

lemma SmallZeroBelow(d: seq<int>, p: seq<int>)
  requires settlement__money_validAmount(d) && settlement__money_validAmount(p)
  ensures settlement__money_compareAmounts(settlement__money_multiplySmall(d, 0), p) <= 0
{
  SmallAsProduct(d, 0);
  settlement__money_lawMultiplyZero_ensures(d);
  assert [0] == settlement__money_zero;
  EqTrans(settlement__money_multiplySmall(d, 0), settlement__money_multiplyAmounts(d, [0]), settlement__money_zero);
  settlement__money_lawZeroOrder_ensures(p);
  EqLe(settlement__money_multiplySmall(d, 0), settlement__money_zero, p);
}

lemma DigitFoldBound(p: seq<int>, d: seq<int>, f: (int, int) -> int, digit: int, bits: seq<int>)
  requires settlement__money_validAmount(p) && settlement__money_validAmount(d)
  requires forall dg, bit :: f(dg, bit) == settlement__money_quotientCandidate(dg, bit, p, d)
  requires forall i :: 0 <= i < |bits| ==> bits[i] >= 0
  requires 0 <= digit < 1000
  requires settlement__money_compareAmounts(settlement__money_multiplySmall(d, digit), p) <= 0
  ensures var q := Std.Collections.Seq.FoldLeft(f, digit, bits);
    0 <= q < 1000 && settlement__money_compareAmounts(settlement__money_multiplySmall(d, q), p) <= 0
  decreases |bits|
{
  if |bits| > 0 {
    DigitFoldBound(p, d, f, f(digit, bits[0]), bits[1..]);
  }
}

lemma DigitBound(p: seq<int>, d: seq<int>)
  requires settlement__money_validAmount(p) && settlement__money_validAmount(d)
  ensures 0 <= settlement__money_quotientDigit(p, d) < 1000
  ensures settlement__money_compareAmounts(settlement__money_multiplySmall(d, settlement__money_quotientDigit(p, d)), p) <= 0
{
  var f := (digit: int, bit: int) => settlement__money_quotientCandidate(digit, bit, p, d);
  assert settlement__money_quotientDigit(p, d) == Std.Collections.Seq.FoldLeft(f, 0, settlement__money_quotientBits);
  SmallZeroBelow(d, p);
  DigitFoldBound(p, d, f, 0, settlement__money_quotientBits);
}

lemma CandidateEq(p1: seq<int>, p2: seq<int>, d1: seq<int>, d2: seq<int>, digit: int, bit: int)
  requires settlement__money_validAmount(p1) && settlement__money_validAmount(p2) && settlement__money_equalAmounts(p1, p2)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  requires digit >= 0 && bit >= 0
  ensures settlement__money_quotientCandidate(digit, bit, p1, d1) == settlement__money_quotientCandidate(digit, bit, p2, d2)
{
  if digit + bit < 1000 {
    var k := digit + bit;
    SmallEq(d1, d2, k);
    var m1 := settlement__money_multiplySmall(d1, k);
    var m2 := settlement__money_multiplySmall(d2, k);
    settlement__money_lawEqualOrder_ensures(m1, m2, p1);
    settlement__money_lawEqualOrder_ensures(p1, p2, m2);
  }
}

lemma DigitFoldEq(p1: seq<int>, p2: seq<int>, d1: seq<int>, d2: seq<int>, f1: (int, int) -> int, f2: (int, int) -> int, digit: int, bits: seq<int>)
  requires settlement__money_validAmount(p1) && settlement__money_validAmount(p2) && settlement__money_equalAmounts(p1, p2)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  requires forall dg, bit :: f1(dg, bit) == settlement__money_quotientCandidate(dg, bit, p1, d1)
  requires forall dg, bit :: f2(dg, bit) == settlement__money_quotientCandidate(dg, bit, p2, d2)
  requires forall i :: 0 <= i < |bits| ==> bits[i] >= 0
  requires digit >= 0
  ensures Std.Collections.Seq.FoldLeft(f1, digit, bits) == Std.Collections.Seq.FoldLeft(f2, digit, bits)
  decreases |bits|
{
  if |bits| > 0 {
    CandidateEq(p1, p2, d1, d2, digit, bits[0]);
    DigitFoldEq(p1, p2, d1, d2, f1, f2, f1(digit, bits[0]), bits[1..]);
  }
}

lemma DigitEq(p1: seq<int>, p2: seq<int>, d1: seq<int>, d2: seq<int>)
  requires settlement__money_validAmount(p1) && settlement__money_validAmount(p2) && settlement__money_equalAmounts(p1, p2)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  ensures settlement__money_quotientDigit(p1, d1) == settlement__money_quotientDigit(p2, d2)
{
  var f1 := (digit: int, bit: int) => settlement__money_quotientCandidate(digit, bit, p1, d1);
  var f2 := (digit: int, bit: int) => settlement__money_quotientCandidate(digit, bit, p2, d2);
  assert settlement__money_quotientDigit(p1, d1) == Std.Collections.Seq.FoldLeft(f1, 0, settlement__money_quotientBits);
  assert settlement__money_quotientDigit(p2, d2) == Std.Collections.Seq.FoldLeft(f2, 0, settlement__money_quotientBits);
  DigitFoldEq(p1, p2, d1, d2, f1, f2, 0, settlement__money_quotientBits);
}

lemma StepEq(acc1: settlement__money_Division, acc2: settlement__money_Division, n: int, d1: seq<int>, d2: seq<int>)
  requires acc1.quotient == acc2.quotient
  requires settlement__money_validAmount(acc1.remainder) && settlement__money_validAmount(acc2.remainder) && settlement__money_equalAmounts(acc1.remainder, acc2.remainder)
  requires 0 <= n < 1000
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  ensures settlement__money_divisionStep(acc1, n, d1).quotient == settlement__money_divisionStep(acc2, n, d2).quotient
  ensures settlement__money_validAmount(settlement__money_divisionStep(acc1, n, d1).remainder)
  ensures settlement__money_validAmount(settlement__money_divisionStep(acc2, n, d2).remainder)
  ensures settlement__money_equalAmounts(settlement__money_divisionStep(acc1, n, d1).remainder, settlement__money_divisionStep(acc2, n, d2).remainder)
{
  var p1 := [n] + acc1.remainder;
  var p2 := [n] + acc2.remainder;
  ShiftEq(n, acc1.remainder, acc2.remainder);
  DigitEq(p1, p2, d1, d2);
  var q := settlement__money_quotientDigit(p1, d1);
  DigitBound(p1, d1);
  SmallEq(d1, d2, q);
  var m1 := settlement__money_multiplySmall(d1, q);
  var m2 := settlement__money_multiplySmall(d2, q);
  settlement__money_lawNumericOrderTotal_ensures(m1, p1);
  settlement__money_lawSubtractCongruence_ensures(p1, p2, m1);
  settlement__money_lawEqualOrder_ensures(p1, p2, m1);
  settlement__money_lawSubtractCongruence_ensures(m1, m2, p2);
  settlement__money_lawSubtractionValid_ensures(p1, m1);
  settlement__money_lawSubtractionValid_ensures(p2, m1);
  settlement__money_lawSubtractionValid_ensures(p2, m2);
  EqTrans(settlement__money_subtractAmounts(p1, m1), settlement__money_subtractAmounts(p2, m1), settlement__money_subtractAmounts(p2, m2));
}

lemma StepsEq(f1: (settlement__money_Division, int) -> settlement__money_Division, f2: (settlement__money_Division, int) -> settlement__money_Division, acc1: settlement__money_Division, acc2: settlement__money_Division, digits: seq<int>, d1: seq<int>, d2: seq<int>)
  requires forall acc, digit :: f1(acc, digit) == settlement__money_divisionStep(acc, digit, d1)
  requires forall acc, digit :: f2(acc, digit) == settlement__money_divisionStep(acc, digit, d2)
  requires acc1.quotient == acc2.quotient
  requires settlement__money_validAmount(acc1.remainder) && settlement__money_validAmount(acc2.remainder) && settlement__money_equalAmounts(acc1.remainder, acc2.remainder)
  requires forall i :: 0 <= i < |digits| ==> 0 <= digits[i] < 1000
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  ensures Std.Collections.Seq.FoldLeft(f1, acc1, digits).quotient == Std.Collections.Seq.FoldLeft(f2, acc2, digits).quotient
  decreases |digits|
{
  if |digits| > 0 {
    StepEq(acc1, acc2, digits[0], d1, d2);
    StepsEq(f1, f2, f1(acc1, digits[0]), f2(acc2, digits[0]), digits[1..], d1, d2);
  }
}

lemma RevFold<T>(f: (seq<T>, T) -> seq<T>, init: seq<T>, xs: seq<T>)
  requires forall a, x :: f(a, x) == [x] + a
  ensures |Std.Collections.Seq.FoldLeft(f, init, xs)| == |xs| + |init|
  ensures forall i :: 0 <= i < |xs| ==> Std.Collections.Seq.FoldLeft(f, init, xs)[i] == xs[|xs| - 1 - i]
  ensures forall i :: 0 <= i < |init| ==> Std.Collections.Seq.FoldLeft(f, init, xs)[|xs| + i] == init[i]
  decreases |xs|
{
  if |xs| > 0 {
    var init2 := [xs[0]] + init;
    var r := Std.Collections.Seq.FoldLeft(f, init2, xs[1..]);
    RevFold(f, init2, xs[1..]);
    assert Std.Collections.Seq.FoldLeft(f, init, xs) == r;
    forall i | 0 <= i < |xs|
      ensures r[i] == xs[|xs| - 1 - i]
    {
      if i < |xs| - 1 {
        assert r[i] == xs[1..][|xs| - 2 - i];
      } else {
        assert r[|xs| - 1 + 0] == init2[0];
      }
    }
    forall i | 0 <= i < |init|
      ensures r[|xs| + i] == init[i]
    {
      assert r[|xs| - 1 + (i + 1)] == init2[i + 1];
    }
  }
}

lemma DivisorCongruence(x: seq<int>, d1: seq<int>, d2: seq<int>)
  requires settlement__money_validAmount(x)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  ensures settlement__money_divideAmounts(x, d1).quotient == settlement__money_divideAmounts(x, d2).quotient
{
  settlement__money_lawEqualOrder_ensures(d1, d2, settlement__money_zero);
  var rf := (acc: seq<int>, digit: int) => ([digit] + acc);
  var digits := settlement__money_reverseAmount(x);
  assert digits == Std.Collections.Seq.FoldLeft(rf, [], x);
  RevFold(rf, [], x);
  forall i | 0 <= i < |digits|
    ensures 0 <= digits[i] < 1000
  {
    assert digits[i] in x;
  }
  var f1 := (acc: settlement__money_Division, digit: int) => settlement__money_divisionStep(acc, digit, d1);
  var f2 := (acc: settlement__money_Division, digit: int) => settlement__money_divisionStep(acc, digit, d2);
  ZeroNotPositive();
  settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  StepsEq(f1, f2, settlement__money_Division([], settlement__money_zero), settlement__money_Division([], settlement__money_zero), digits, d1, d2);
  assert settlement__money_positiveAmount(d1) ==> settlement__money_divideAmounts(x, d1).quotient == settlement__money_reverseAmount(Std.Collections.Seq.FoldLeft(f1, settlement__money_Division([], settlement__money_zero), digits).quotient);
  assert settlement__money_positiveAmount(d2) ==> settlement__money_divideAmounts(x, d2).quotient == settlement__money_reverseAmount(Std.Collections.Seq.FoldLeft(f2, settlement__money_Division([], settlement__money_zero), digits).quotient);
}

lemma ReversedAt(projects: seq<ProjectMonth>)
  ensures |reversed(projects)| == |projects|
  ensures forall i :: 0 <= i < |projects| ==> reversed(projects)[i] == projects[|projects| - 1 - i]
{
  var rf := (acc: seq<ProjectMonth>, p: ProjectMonth) => ([p] + acc);
  assert reversed(projects) == Std.Collections.Seq.FoldLeft(rf, [], projects);
  RevFold(rf, [], projects);
}

lemma FilterRev<T>(p: T -> bool, xs: seq<T>, ys: seq<T>)
  requires |ys| == |xs| && forall i :: 0 <= i < |xs| ==> ys[i] == xs[|xs| - 1 - i]
  ensures var a := ProofLib.Filter(p, xs); var b := ProofLib.Filter(p, ys);
    |b| == |a| && forall i :: 0 <= i < |a| ==> b[i] == a[|a| - 1 - i]
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(p, xs);
    ProofLib.FilterNil(p, ys);
  } else {
    var n := |xs|;
    var ys1 := ys[..n - 1];
    assert ys == ys1 + [ys[n - 1]];
    assert ys[n - 1] == xs[0];
    forall i | 0 <= i < |xs[1..]|
      ensures ys1[i] == xs[1..][|xs[1..]| - 1 - i]
    {
    }
    FilterRev(p, xs[1..], ys1);
    ProofLib.FilterCons(p, xs);
    ProofLib.FilterAppend(p, ys1, xs[0]);
    var h := if p(xs[0]) then [xs[0]] else [];
    var a1 := ProofLib.Filter(p, xs[1..]);
    var b1 := ProofLib.Filter(p, ys1);
    var a := h + a1;
    var b := b1 + h;
    assert ProofLib.Filter(p, xs) == a;
    assert ProofLib.Filter(p, ys) == b;
    forall i | 0 <= i < |a|
      ensures b[i] == a[|a| - 1 - i]
    {
      if i < |b1| {
        assert b[i] == b1[i] == a1[|a1| - 1 - i];
        assert a[|h| + (|a1| - 1 - i)] == a1[|a1| - 1 - i];
      } else {
        assert b[i] == xs[0];
        assert a[0] == xs[0];
      }
    }
  }
}

lemma SumRev<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, xs: seq<T>, ys: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall x :: x in xs ==> settlement__money_validAmount(g(x))
  requires |ys| == |xs| && forall i :: 0 <= i < |xs| ==> ys[i] == xs[|xs| - 1 - i]
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs))
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, ys))
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, ys), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs))
  decreases |xs|
{
  ZeroNotPositive();
  forall x | x in ys
    ensures x in xs
  {
    var i :| 0 <= i < |ys| && ys[i] == x;
  }
  FoldAddValid(f, g, settlement__money_zero, xs);
  FoldAddValid(f, g, settlement__money_zero, ys);
  if |xs| == 0 {
    assert ys == [] && xs == [];
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  } else {
    SumRevStep(f, g, xs, ys);
  }
}

lemma SumRevStep<T>(f: (seq<int>, T) -> seq<int>, g: T -> seq<int>, xs: seq<T>, ys: seq<T>)
  requires forall acc, x :: f(acc, x) == settlement__money_addAmounts(acc, g(x))
  requires forall x :: x in xs ==> settlement__money_validAmount(g(x))
  requires forall x :: x in ys ==> settlement__money_validAmount(g(x))
  requires |xs| > 0
  requires |ys| == |xs| && forall i :: 0 <= i < |xs| ==> ys[i] == xs[|xs| - 1 - i]
  ensures settlement__money_equalAmounts(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, ys), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs))
  decreases |xs|, 0
{
  var n := |xs|;
  var ys1 := ys[..n - 1];
  var x0 := [xs[0]];
  var xs1 := xs[1..];
  assert ys == ys1 + x0;
  assert xs == x0 + xs1;
  forall i | 0 <= i < |xs1|
    ensures ys1[i] == xs1[|xs1| - 1 - i]
  {
  }
  SumRev(f, g, xs1, ys1);
  FoldConcatValue(f, g, x0, xs1);
  FoldConcatValue(f, g, ys1, x0);
  RotateEq(Std.Collections.Seq.FoldLeft(f, settlement__money_zero, ys), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, ys1),
    Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs1), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, x0), Std.Collections.Seq.FoldLeft(f, settlement__money_zero, xs));
}

lemma RotateEq(sy: seq<int>, sb: seq<int>, sa: seq<int>, s0: seq<int>, sx: seq<int>)
  requires settlement__money_validAmount(sb) && settlement__money_validAmount(sa) && settlement__money_validAmount(s0)
  requires settlement__money_equalAmounts(sy, settlement__money_addAmounts(sb, s0))
  requires settlement__money_equalAmounts(sb, sa)
  requires settlement__money_equalAmounts(sx, settlement__money_addAmounts(s0, sa))
  ensures settlement__money_equalAmounts(sy, sx)
{
  settlement__money_lawAddCongruence_ensures(sb, sa, s0);
  settlement__money_lawAddCommutative_ensures(sa, s0);
  EqTrans(sy, settlement__money_addAmounts(sb, s0), settlement__money_addAmounts(sa, s0));
  EqSym(sx, settlement__money_addAmounts(s0, sa));
  EqTrans(sy, settlement__money_addAmounts(s0, sa), sx);
}

lemma ValidMonthRev(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>)
  requires |other| == |projects| && forall i :: 0 <= i < |projects| ==> other[i] == projects[|projects| - 1 - i]
  ensures validMonth(total, other) == validMonth(total, projects)
{
  ValidMonthFilter(total, projects);
  ValidMonthFilter(total, other);
  forall p
    ensures (p in projects <==> p in other)
    ensures |ProofLib.Filter((o: ProjectMonth) => (o.project == p.project), projects)| == |ProofLib.Filter((o: ProjectMonth) => (o.project == p.project), other)|
  {
    if p in projects {
      var i :| 0 <= i < |projects| && projects[i] == p;
      assert other[|projects| - 1 - i] == p;
    }
    if p in other {
      var i :| 0 <= i < |other| && other[i] == p;
    }
    FilterRev((o: ProjectMonth) => (o.project == p.project), projects, other);
  }
}

lemma SameSetSameLength(c: seq<string>, d: seq<string>)
  requires forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j]
  requires forall i, j :: 0 <= i < j < |d| ==> d[i] != d[j]
  requires forall n :: n in c <==> n in d
  ensures |c| == |d|
{
  SeqSetCard(c);
  SeqSetCard(d);
  assert (set x | x in c) == (set x | x in d);
}

lemma RestEq(total: seq<int>, cap: seq<int>, c: seq<string>, d: seq<string>)
  requires |c| == |d|
  ensures restAfterCaps(total, cap, c) == restAfterCaps(total, cap, d)
{
  var f := (rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, cap);
  ProofLib.FoldLeftPointwise(f, f, total, c, d);
}

lemma UncappedRev(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, c: seq<string>, d: seq<string>)
  requires validMonth(total, projects)
  requires |other| == |projects| && forall i :: 0 <= i < |projects| ==> other[i] == projects[|projects| - 1 - i]
  requires forall n :: n in c <==> n in d
  ensures var a := uncappedOf(projects, c); var b := uncappedOf(other, d);
    |b| == |a| && (forall i :: 0 <= i < |a| ==> b[i] == a[|a| - 1 - i])
    && settlement__money_validAmount(totalWeight(a)) && settlement__money_validAmount(totalWeight(b))
    && settlement__money_equalAmounts(totalWeight(b), totalWeight(a))
{
  var pc := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in c)));
  var pd := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in d)));
  UncappedFrom(projects, c);
  UncappedFrom(other, d);
  ProofLib.FilterSamePredicate(pd, pc, other);
  FilterRev(pc, projects, other);
  var a := uncappedOf(projects, c);
  forall x | x in a
    ensures settlement__money_validAmount(projectWeight(x))
  {
    WeightValid(total, projects, x);
  }
  SumRev((sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p)), (p: ProjectMonth) => projectWeight(p), a, uncappedOf(other, d));
}

lemma ExceedsSame(rest: seq<int>, w: seq<int>, cap: seq<int>, wa: seq<int>, wb: seq<int>)
  requires settlement__money_validAmount(cap) && settlement__money_validAmount(wa) && settlement__money_validAmount(wb)
  requires settlement__money_equalAmounts(wb, wa)
  ensures settlement__money_compareAmounts(settlement__money_multiplyAmounts(rest, w), settlement__money_multiplyAmounts(cap, wb))
    == settlement__money_compareAmounts(settlement__money_multiplyAmounts(rest, w), settlement__money_multiplyAmounts(cap, wa))
{
  settlement__money_lawMultiplyCongruence_ensures(wb, wa, cap);
  settlement__money_lawEqualOrder_ensures(settlement__money_multiplyAmounts(cap, wb), settlement__money_multiplyAmounts(cap, wa), settlement__money_multiplyAmounts(rest, w));
}

lemma FillRoundRev(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, c: seq<string>, d: seq<string>)
  requires validMonth(total, projects)
  requires |other| == |projects| && forall i :: 0 <= i < |projects| ==> other[i] == projects[|projects| - 1 - i]
  requires forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j]
  requires forall i, j :: 0 <= i < j < |d| ==> d[i] != d[j]
  requires forall n :: n in c <==> n in d
  ensures forall n :: n in fillRound(total, capOf(total), projects, c) <==> n in fillRound(total, capOf(total), other, d)
{
  var cap := capOf(total);
  CapValid(total);
  FillRoundShape(total, cap, projects, c);
  FillRoundShape(total, cap, other, d);
  SameSetSameLength(c, d);
  RestEq(total, cap, c, d);
  UncappedRev(total, projects, other, c, d);
  var ua := uncappedOf(projects, c);
  var ub := uncappedOf(other, d);
  var rest := restAfterCaps(total, cap, c);
  var wa := totalWeight(ua);
  var wb := totalWeight(ub);
  var ea := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(rest, projectWeight(p)), settlement__money_multiplyAmounts(cap, wa)) > 0);
  var eb := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(rest, projectWeight(p)), settlement__money_multiplyAmounts(cap, wb)) > 0);
  forall i | 0 <= i < |ub|
    ensures eb(ub[i]) == ea(ub[i])
  {
    ExceedsSame(rest, projectWeight(ub[i]), cap, wa, wb);
  }
  ProofLib.FilterSamePredicate(eb, ea, ub);
  FilterRev(ea, ua, ub);
  var sa := ProofLib.Filter(ea, ua);
  var sb := ProofLib.Filter(eb, ub);
  var na := seq(|sa|, i_map requires 0 <= i_map < |sa| => var p := sa[i_map]; p.project);
  var nb := seq(|sb|, i_map requires 0 <= i_map < |sb| => var p := sb[i_map]; p.project);
  assert fillRound(total, cap, projects, c) == c + na;
  assert fillRound(total, cap, other, d) == d + nb;
  forall n
    ensures n in na <==> n in nb
  {
    if n in na {
      var k :| 0 <= k < |na| && na[k] == n;
      assert nb[|sa| - 1 - k] == n;
    }
    if n in nb {
      var k :| 0 <= k < |nb| && nb[k] == n;
      assert na[|sa| - 1 - k] == n;
    }
  }
}

lemma RoundsRev(fa: (seq<string>, ProjectMonth) -> seq<string>, fb: (seq<string>, ProjectMonth) -> seq<string>, total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, c: seq<string>, d: seq<string>, xs: seq<ProjectMonth>, ys: seq<ProjectMonth>)
  requires validMonth(total, projects) && validMonth(total, other)
  requires |other| == |projects| && forall i :: 0 <= i < |projects| ==> other[i] == projects[|projects| - 1 - i]
  requires forall a, x :: fa(a, x) == fillRound(total, capOf(total), projects, a)
  requires forall a, x :: fb(a, x) == fillRound(total, capOf(total), other, a)
  requires |xs| == |ys|
  requires forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j]
  requires forall i, j :: 0 <= i < j < |d| ==> d[i] != d[j]
  requires forall n :: n in c ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  requires forall n :: n in d ==> exists q :: q in other && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  requires forall n :: n in c <==> n in d
  ensures forall n :: n in Std.Collections.Seq.FoldLeft(fa, c, xs) <==> n in Std.Collections.Seq.FoldLeft(fb, d, ys)
  decreases |xs|
{
  if |xs| > 0 {
    FillRoundRev(total, projects, other, c, d);
    FillRoundFacts(total, capOf(total), projects, c);
    FillRoundFacts(total, capOf(total), other, d);
    RoundsRev(fa, fb, total, projects, other, fa(c, xs[0]), fb(d, ys[0]), xs[1..], ys[1..]);
  }
}

lemma CappedRev(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>)
  requires validMonth(total, projects)
  requires |other| == |projects| && forall i :: 0 <= i < |projects| ==> other[i] == projects[|projects| - 1 - i]
  ensures validMonth(total, other)
  ensures forall n :: n in cappedProjects(total, projects) <==> n in cappedProjects(total, other)
  ensures |cappedProjects(total, projects)| == |cappedProjects(total, other)|
{
  ValidMonthRev(total, projects, other);
  var cap := capOf(total);
  var fa := (capped: seq<string>, p: ProjectMonth) => fillRound(total, cap, projects, capped);
  var fb := (capped: seq<string>, p: ProjectMonth) => fillRound(total, cap, other, capped);
  assert cappedProjects(total, projects) == Std.Collections.Seq.FoldLeft(fa, [], projects);
  assert cappedProjects(total, other) == Std.Collections.Seq.FoldLeft(fb, [], other);
  RoundsRev(fa, fb, total, projects, other, [], [], projects, other);
  CappedFold(total, projects);
  CappedFold(total, other);
  SameSetSameLength(cappedProjects(total, projects), cappedProjects(total, other));
}

lemma PartInIndex(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires validMonth(total, projects) && 0 <= i < |projects|
  ensures partIn(projectParts(total, projects), projects[i].project) == projectParts(total, projects)[i].amount
{
  var parts := projectParts(total, projects);
  var name := projects[i].project;
  ProjectPartsAt(total, projects, i);
  forall j | 0 <= j < |parts| && parts[j].project == name
    ensures parts[j].amount == parts[i].amount
  {
    ProjectPartsAt(total, projects, j);
    if j != i {
      DistinctNamesAt(total, projects, projects[i], i, j);
    }
  }
  PartInConst(parts, name, settlement__money_zero, parts[i].amount);
}

lemma PartRevAt(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, i: int)
  requires validMonth(total, projects)
  requires |other| == |projects| && forall k :: 0 <= k < |projects| ==> other[k] == projects[|projects| - 1 - k]
  requires 0 <= i < |projects|
  ensures validMonth(total, other)
  ensures projectParts(total, other)[|projects| - 1 - i].amount == projectParts(total, projects)[i].amount
{
  var j := |projects| - 1 - i;
  CappedRev(total, projects, other);
  var cap := capOf(total);
  var ca := cappedProjects(total, projects);
  var cb := cappedProjects(total, other);
  RestEq(total, cap, ca, cb);
  UncappedRev(total, projects, other, ca, cb);
  var p := projects[i];
  assert other[j] == p;
  PartAt(total, projects, i);
  PartAt(total, other, j);
  if settlement__money_positiveAmount(projectWeight(p)) && p.project !in ca {
    var rest := restAfterCaps(total, cap, ca);
    var w := projectWeight(p);
    CapValid(total);
    RestValid(total, cap, ca);
    WeightValid(total, projects, p);
    settlement__money_lawMultiplyValid_ensures(rest, w);
    PartRevDivide(rest, w, totalWeight(uncappedOf(other, cb)), totalWeight(uncappedOf(projects, ca)));
  }
}

lemma PartRevDivide(rest: seq<int>, w: seq<int>, d1: seq<int>, d2: seq<int>)
  requires settlement__money_validAmount(rest) && settlement__money_validAmount(w)
  requires settlement__money_lawMultiplyValid(rest, w)
  requires settlement__money_validAmount(d1) && settlement__money_validAmount(d2) && settlement__money_equalAmounts(d1, d2)
  ensures settlement__money_divideAmounts(settlement__money_multiplyAmounts(rest, w), d1).quotient == settlement__money_divideAmounts(settlement__money_multiplyAmounts(rest, w), d2).quotient
{
  DivisorCongruence(settlement__money_multiplyAmounts(rest, w), d1, d2);
}

lemma PartAt(total: seq<int>, projects: seq<ProjectMonth>, i: int)
  requires 0 <= i < |projects|
  ensures projectParts(total, projects)[i].amount == (if !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(projects[i])) then settlement__money_zero else if projects[i].project in cappedProjects(total, projects) then capOf(total) else settlement__money_divideAmounts(settlement__money_multiplyAmounts(restAfterCaps(total, capOf(total), cappedProjects(total, projects)), projectWeight(projects[i])), totalWeight(uncappedOf(projects, cappedProjects(total, projects)))).quotient)
{
}

lemma PartInRev(total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, i: int)
  requires |other| == |projects| && forall k :: 0 <= k < |projects| ==> other[k] == projects[|projects| - 1 - k]
  requires 0 <= i < |projects|
  ensures partIn(projectParts(total, other), projects[i].project) == partIn(projectParts(total, projects), projects[i].project)
{
  var j := |projects| - 1 - i;
  assert other[j] == projects[i];
  ValidMonthRev(total, projects, other);
  if validMonth(total, projects) {
    PartRevAt(total, projects, other, i);
    PartInIndex(total, projects, i);
    PartInIndex(total, other, j);
  } else {
    PartZero(total, projects, projects[i]);
    PartZero(total, other, projects[i]);
  }
}

lemma CatInit(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, init: seq<Entry>, xs: seq<seq<Entry>>)
  requires forall a, es :: cat(a, es) == a + es
  ensures Std.Collections.Seq.FoldLeft(cat, init, xs) == init + Std.Collections.Seq.FoldLeft(cat, [], xs)
  decreases |xs|
{
  if |xs| > 0 {
    CatInit(cat, init + xs[0], xs[1..]);
    CatInit(cat, xs[0], xs[1..]);
    assert cat([], xs[0]) == xs[0];
  }
}

lemma FlatHead(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, per: seq<seq<Entry>>)
  requires forall a, es :: cat(a, es) == a + es
  requires |per| > 0
  ensures Std.Collections.Seq.FoldLeft(cat, [], per) == per[0] + Std.Collections.Seq.FoldLeft(cat, [], per[1..])
{
  assert cat([], per[0]) == per[0];
  CatInit(cat, per[0], per[1..]);
}

lemma FlatLast(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, other: seq<seq<Entry>>)
  requires forall a, es :: cat(a, es) == a + es
  requires |other| > 0
  ensures Std.Collections.Seq.FoldLeft(cat, [], other) == Std.Collections.Seq.FoldLeft(cat, [], other[..|other| - 1]) + other[|other| - 1]
{
  var o1 := other[..|other| - 1];
  var last := other[|other| - 1];
  var joined := o1 + [last];
  assert |joined| == |other|;
  forall i | 0 <= i < |other|
    ensures joined[i] == other[i]
  {
  }
  assert joined == other;
  ProofLib.FoldLeftAppend(cat, [], o1, last);
}

lemma FlatRevMultiset(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, per: seq<seq<Entry>>, other: seq<seq<Entry>>)
  requires forall a, es :: cat(a, es) == a + es
  requires |other| == |per| && forall i :: 0 <= i < |per| ==> other[i] == per[|per| - 1 - i]
  ensures multiset(Std.Collections.Seq.FoldLeft(cat, [], other)) == multiset(Std.Collections.Seq.FoldLeft(cat, [], per))
  decreases |per|
{
  if |per| > 0 {
    FlatHead(cat, per);
    FlatLast(cat, other);
    var o1 := other[..|other| - 1];
    var p1 := per[1..];
    forall i | 0 <= i < |p1|
      ensures o1[i] == p1[|p1| - 1 - i]
    {
    }
    FlatRevMultiset(cat, p1, o1);
  } else {
    assert other == [] && per == [];
  }
}

lemma FlatRevSum(cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, per: seq<seq<Entry>>, other: seq<seq<Entry>>)
  requires forall a, es :: cat(a, es) == a + es
  requires |other| == |per| && forall i :: 0 <= i < |per| ==> other[i] == per[|per| - 1 - i]
  requires forall i: int, e: Entry :: 0 <= i < |per| && e in per[i] ==> settlement__money_validAmount(e.amount)
  ensures settlement__money_equalAmounts(entriesTotal(Std.Collections.Seq.FoldLeft(cat, [], other)), entriesTotal(Std.Collections.Seq.FoldLeft(cat, [], per)))
  decreases |per|
{
  ZeroNotPositive();
  if |per| == 0 {
    assert other == [] && per == [];
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  } else {
    FlatHead(cat, per);
    FlatLast(cat, other);
    var o1 := other[..|other| - 1];
    var p1 := per[1..];
    forall i | 0 <= i < |p1|
      ensures o1[i] == p1[|p1| - 1 - i]
    {
    }
    forall i: int, e: Entry | 0 <= i < |p1| && e in p1[i]
      ensures settlement__money_validAmount(e.amount)
    {
      assert p1[i] == per[i + 1];
    }
    FlatRevSum(cat, p1, o1);
    var fa := Std.Collections.Seq.FoldLeft(cat, [], p1);
    var fb := Std.Collections.Seq.FoldLeft(cat, [], o1);
    forall e | e in fa
      ensures settlement__money_validAmount(e.amount)
    {
      ProofLib.FoldLeftConcatMember(cat, (es: seq<Entry>) => es, [], p1, e);
    }
    assert multiset(fb) == multiset(fa) by {
      FlatRevMultiset(cat, p1, o1);
    }
    forall e | e in fb
      ensures settlement__money_validAmount(e.amount)
    {
      assert e in multiset(fb);
    }
    var s := (sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount);
    var g := (e: Entry) => e.amount;
    assert forall es :: entriesTotal(es) == Std.Collections.Seq.FoldLeft(s, settlement__money_zero, es);
    FoldConcatValue(s, g, per[0], fa);
    FoldConcatValue(s, g, fb, per[0]);
    RotateEq(entriesTotal(Std.Collections.Seq.FoldLeft(cat, [], other)), entriesTotal(fb), entriesTotal(fa), entriesTotal(per[0]), entriesTotal(Std.Collections.Seq.FoldLeft(cat, [], per)));
  }
}

lemma PerRev(period: int, total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>)
  requires |other| == |projects| && forall k :: 0 <= k < |projects| ==> other[k] == projects[|projects| - 1 - k]
  ensures var per := seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(projectParts(total, projects), p.project)));
    var perR := seq(|other|, i_map requires 0 <= i_map < |other| => var p := other[i_map]; projectEntries(period, p, partIn(projectParts(total, other), p.project)));
    |perR| == |per| && forall j :: 0 <= j < |per| ==> perR[j] == per[|per| - 1 - j]
{
  forall j | 0 <= j < |projects|
    ensures partIn(projectParts(total, other), other[j].project) == partIn(projectParts(total, projects), projects[|projects| - 1 - j].project)
  {
    PartInRev(total, projects, other, |projects| - 1 - j);
  }
}

lemma lawOrderIndependent_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawOrderIndependent(period, total, projects) == true)
{
  var other := reversed(projects);
  ReversedAt(projects);
  var d := distribute(period, total, projects);
  var r := distribute(period, total, other);
  var cat := (acc: seq<Entry>, es: seq<Entry>) => (acc + es);
  var per := seq(|projects|, i_map requires 0 <= i_map < |projects| => var p := projects[i_map]; projectEntries(period, p, partIn(projectParts(total, projects), p.project)));
  var perR := seq(|other|, i_map requires 0 <= i_map < |other| => var p := other[i_map]; projectEntries(period, p, partIn(projectParts(total, other), p.project)));
  EntriesAsFold(period, total, projects);
  EntriesAsFold(period, total, other);
  assert d.entries == Std.Collections.Seq.FoldLeft(cat, [], per);
  assert r.entries == Std.Collections.Seq.FoldLeft(cat, [], perR);
  PerRev(period, total, projects, other);
  FlatRevMultiset(cat, per, perR);
  assert |d.entries| == |multiset(d.entries)| == |multiset(r.entries)| == |r.entries|;
  assert forall e :: e in d.entries <==> e in multiset(d.entries);
  assert forall e :: e in r.entries <==> e in multiset(r.entries);
  assert sameEntries(d.entries, r.entries);
  if settlement__money_validAmount(total) {
    OrderCarry(period, total, projects, other, cat, per, perR);
  } else {
    settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  }
}

lemma OrderCarry(period: int, total: seq<int>, projects: seq<ProjectMonth>, other: seq<ProjectMonth>, cat: (seq<Entry>, seq<Entry>) -> seq<Entry>, per: seq<seq<Entry>>, perR: seq<seq<Entry>>)
  requires settlement__money_validAmount(total)
  requires forall a, es :: cat(a, es) == a + es
  requires distribute(period, total, projects).entries == Std.Collections.Seq.FoldLeft(cat, [], per)
  requires distribute(period, total, other).entries == Std.Collections.Seq.FoldLeft(cat, [], perR)
  requires |perR| == |per| && forall j :: 0 <= j < |per| ==> perR[j] == per[|per| - 1 - j]
  ensures settlement__money_equalAmounts(distribute(period, total, projects).carry, distribute(period, total, other).carry)
{
  var d := distribute(period, total, projects);
  var r := distribute(period, total, other);
  lawAmountsWhole_ensures(period, total, projects);
  assert lawAmountsWhole(period, total, projects);
  forall i: int, e: Entry | 0 <= i < |per| && e in per[i]
    ensures settlement__money_validAmount(e.amount)
  {
    ProofLib.FoldLeftConcatMember(cat, (es: seq<Entry>) => es, [], per, e);
    assert e in d.entries;
  }
  FlatRevSum(cat, per, perR);
  var ea := entriesTotal(d.entries);
  var eb := entriesTotal(r.entries);
  lawAmountsWhole_ensures(period, total, other);
  assert lawAmountsWhole(period, total, other);
  EntriesTotalValid(d.entries);
  EntriesTotalValid(r.entries);
  lawDistributionConserves_ensures(period, total, projects);
  assert lawDistributionConserves(period, total, projects);
  settlement__money_lawNumericOrderTotal_ensures(ea, total);
  EqSym(eb, ea);
  settlement__money_lawSubtractCongruence_ensures(ea, eb, total);
  assert d.carry == settlement__money_subtractAmounts(total, ea);
  assert r.carry == settlement__money_subtractAmounts(total, eb);
}

lemma RaisedValid(total: seq<int>, projects: seq<ProjectMonth>, extra: seq<int>)
  requires validMonth(total, projects) && |projects| > 0 && settlement__money_validAmount(extra)
  ensures validMonth(total, raised(projects, projects[0].project, extra))
{
  var name := projects[0].project;
  var other := raised(projects, name, extra);
  ValidMonthFilter(total, projects);
  ValidMonthFilter(total, other);
  forall q | q in other
    ensures q.project != "" && settlement__money_validAmount(q.reserved) && distinctWeights(q.contributors) && distinctWeights(q.maintainers)
    ensures |ProofLib.Filter((o: ProjectMonth) => (o.project == q.project), other)| == 1
  {
    var i :| 0 <= i < |other| && other[i] == q;
    var p := projects[i];
    assert p in projects;
    settlement__money_lawAdditionValid_ensures(p.reserved, extra);
    assert q.project == p.project;
    ProofLib.FilterLengthPointwise((o: ProjectMonth) => (o.project == q.project), (o: ProjectMonth) => (o.project == q.project), projects, other);
  }
}

lemma RaisingWeightEasyCases(period: int, total: seq<int>, projects: seq<ProjectMonth>, extra: seq<int>)
  requires settlement__money_validAmount(extra)
  requires |projects| == 0 || !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(projects[0]))
    || projects[0].project in cappedProjects(total, raised(projects, projects[0].project, extra))
  ensures lawRaisingWeightNeverLowersPart(period, total, projects, extra)
{
  ZeroNotPositive();
  settlement__money_lawEqualReflexive_ensures(settlement__money_zero);
  if |projects| > 0 {
    var name := projects[0].project;
    var other := raised(projects, name, extra);
    var before := partOf(total, projects, name);
    var after := partOf(total, other, name);
    assert other[0].project == name;
    if !settlement__money_validAmount(total) {
      PartZero(total, projects, projects[0]);
      PartZero(total, other, other[0]);
    } else if !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(projects[0])) {
      PartZero(total, projects, projects[0]);
      PartInValid(total, other, name);
      settlement__money_lawZeroOrder_ensures(after);
    } else {
      var p := projects[0];
      RaisedValid(total, projects, extra);
      assert other[0] == p.(reserved := settlement__money_addAmounts(p.reserved, extra));
      settlement__money_lawPositiveAddition_ensures(p.reserved, extra);
      assert settlement__money_positiveAmount(projectWeight(other[0]));
      PartInIndex(total, other, 0);
      assert after == capOf(total);
      CapValid(total);
      PartInAt(total, projects, 0);
      PartInValid(total, projects, name);
      settlement__money_lawNumericOrderTotal_ensures(before, after);
    }
  } else {
    assert raised(projects, "", extra) == [];
  }
}

// spec/fees/buybackDistribution.md, "Laws of the month's distribution": raising one project's weight never lowers its part
lemma RwFoldScale(g: ((int, int), int) -> (int, int), s: int, p: int, xs: seq<int>)
  requires forall acc: (int, int), d: int :: g(acc, d) == (acc.0 + d * acc.1, 1000 * acc.1)
  ensures Std.Collections.Seq.FoldLeft(g, (s, p), xs).0 == s + p * Std.Collections.Seq.FoldLeft(g, (0, 1), xs).0
  ensures Std.Collections.Seq.FoldLeft(g, (s, p), xs).1 == p * Std.Collections.Seq.FoldLeft(g, (0, 1), xs).1
  decreases |xs|
{
  if |xs| > 0 {
    var x := xs[0];
    var t := xs[1..];
    RwFoldScale(g, s + x * p, 1000 * p, t);
    RwFoldScale(g, x, 1000, t);
    var F := Std.Collections.Seq.FoldLeft(g, (0, 1), t);
    assert g((s, p), x) == (s + x * p, 1000 * p);
    assert g((0, 1), x) == (x, 1000);
    assert p * (x + 1000 * F.0) == x * p + 1000 * p * F.0;
    assert p * (1000 * F.1) == 1000 * p * F.1;
  }
}

lemma RwValCons(V: seq<int> -> int, a: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  ensures V([]) == 0
  ensures |a| > 0 ==> V(a) == a[0] + 1000 * V(a[1..])
{
  var g := (acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1);
  assert V([]) == Std.Collections.Seq.FoldLeft(g, (0, 1), []).0;
  if |a| > 0 {
    assert V(a) == Std.Collections.Seq.FoldLeft(g, (0, 1), a).0;
    assert g((0, 1), a[0]) == (a[0], 1000);
    assert Std.Collections.Seq.FoldLeft(g, (0, 1), a) == Std.Collections.Seq.FoldLeft(g, (a[0], 1000), a[1..]);
    RwFoldScale(g, a[0], 1000, a[1..]);
    assert V(a[1..]) == Std.Collections.Seq.FoldLeft(g, (0, 1), a[1..]).0;
  }
}

lemma RwNonneg(V: seq<int> -> int, a: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall d :: d in a ==> 0 <= d
  ensures V(a) >= 0
  decreases |a|
{
  RwValCons(V, a);
  if |a| > 0 {
    assert a[0] in a;
    forall d | d in a[1..] ensures 0 <= d { assert d in a; }
    RwNonneg(V, a[1..]);
  }
}

lemma RwValidNonneg(V: seq<int> -> int, a: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a)
  ensures V(a) >= 0
{
  RwNonneg(V, a);
}

lemma RwValAt(V: seq<int> -> int, a: seq<int>, i: int)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires 0 <= i < |a|
  ensures V(a[i..]) == a[i] + 1000 * V(a[i + 1..])
{
  RwValCons(V, a[i..]);
  assert a[i..][0] == a[i];
  assert a[i..][1..] == a[i + 1..];
}

lemma RwCmpSuffix(V: seq<int> -> int, a: seq<int>, b: seq<int>, f: (settlement__money_CompareFold, int) -> settlement__money_CompareFold, index: int, previous: int, work: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall c: settlement__money_CompareFold, x: int :: f(c, x) == settlement__money_CompareFold((c.index + 1), (if (settlement__money_nthOr0_settlement__money(a, c.index, 0) == settlement__money_nthOr0_settlement__money(b, c.index, 0)) then c.comparison else (if (settlement__money_nthOr0_settlement__money(a, c.index, 0) > settlement__money_nthOr0_settlement__money(b, c.index, 0)) then 1 else -1)))
  requires forall d :: d in a ==> 0 <= d < 1000
  requires forall d :: d in b ==> 0 <= d < 1000
  requires 0 <= index && index + |work| == (if |a| >= |b| then |a| else |b|)
  ensures var u := V(a[(if index < |a| then index else |a|)..]);
    var v := V(b[(if index < |b| then index else |b|)..]);
    Std.Collections.Seq.FoldLeft(f, settlement__money_CompareFold(index, previous), work).comparison == (if u > v then 1 else if u < v then -1 else previous)
  decreases |work|
{
  RwValCons(V, []);
  if |work| == 0 {
    assert a[|a|..] == [] && b[|b|..] == [];
  } else {
    var k := index + 1;
    var da := settlement__money_nthOr0_settlement__money(a, index, 0);
    var db := settlement__money_nthOr0_settlement__money(b, index, 0);
    var next := if da == db then previous else if da > db then 1 else -1;
    assert f(settlement__money_CompareFold(index, previous), work[0]) == settlement__money_CompareFold(k, next);
    RwCmpSuffix(V, a, b, f, k, next, work[1..]);
    var u := V(a[(if index < |a| then index else |a|)..]);
    var v := V(b[(if index < |b| then index else |b|)..]);
    var tu := V(a[(if k < |a| then k else |a|)..]);
    var tv := V(b[(if k < |b| then k else |b|)..]);
    if index < |a| {
      RwValAt(V, a, index);
      assert a[index] in a;
    } else {
      assert a[|a|..] == [];
    }
    if index < |b| {
      RwValAt(V, b, index);
      assert b[index] in b;
    } else {
      assert b[|b|..] == [];
    }
    assert u == da + 1000 * tu && v == db + 1000 * tv;
    assert 0 <= da < 1000 && 0 <= db < 1000;
  }
}

lemma RwCmp(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  ensures settlement__money_compareAmounts(a, b) == (if V(a) > V(b) then 1 else if V(a) < V(b) then -1 else 0)
{
  var longest := (if (|a| >= |b|) then a else b);
  var f := (acc: settlement__money_CompareFold, ignored: int) => settlement__money_CompareFold((acc.index + 1), (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) == settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then acc.comparison else (if (settlement__money_nthOr0_settlement__money(a, acc.index, 0) > settlement__money_nthOr0_settlement__money(b, acc.index, 0)) then 1 else -1)));
  assert settlement__money_compareAmounts(a, b) == Std.Collections.Seq.FoldLeft(f, settlement__money_CompareFold(0, 0), longest).comparison;
  RwCmpSuffix(V, a, b, f, 0, 0, longest);
  assert a[0..] == a && b[0..] == b;
}

lemma RwEq(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  ensures settlement__money_equalAmounts(a, b) <==> V(a) == V(b)
{
  RwCmp(V, a, b);
}

lemma RwSmall(V: seq<int> -> int)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  ensures settlement__money_validAmount([0]) && settlement__money_validAmount([1])
  ensures V([0]) == 0 && V([1]) == 1
  ensures settlement__money_zero == [0]
{
  RwValCons(V, []);
  RwValCons(V, [0]);
  RwValCons(V, [1]);
  assert [0][1..] == [] && [1][1..] == [];
}

lemma RwPos(V: seq<int> -> int, a: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a)
  ensures settlement__money_positiveAmount(a) <==> V(a) > 0
{
  RwSmall(V);
  RwCmp(V, a, settlement__money_zero);
}

lemma RwAmt(V: seq<int> -> int, n: int) returns (a: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires n >= 0
  ensures settlement__money_validAmount(a) && V(a) == n
  decreases n
{
  if n < 1000 {
    a := [n];
    RwValCons(V, []);
    RwValCons(V, a);
    assert a[1..] == [];
  } else {
    var r := RwAmt(V, n / 1000);
    a := [n % 1000] + r;
    RwValCons(V, a);
    assert a[1..] == r && a[0] == n % 1000;
    forall x | x in a ensures 0 <= x < 1000 {
      if x != n % 1000 { assert x in r; }
    }
  }
}

lemma RwAddOne(V: seq<int> -> int, x: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(x)
  ensures settlement__money_validAmount(settlement__money_addAmounts(x, [1]))
  ensures V(settlement__money_addAmounts(x, [1])) == V(x) + 1
{
  RwSmall(V);
  var one: seq<int> := [1];
  var zero := settlement__money_zero;
  settlement__money_lawAdditionValid_ensures(x, one);
  settlement__money_lawAdditionValid_ensures(x, zero);
  settlement__money_lawAddOrder_ensures(zero, one, x);
  RwCmp(V, zero, one);
  settlement__money_lawAddCommutative_ensures(zero, x);
  settlement__money_lawAddCommutative_ensures(one, x);
  settlement__money_lawZeroIdentity_ensures(x);
  RwEq(V, settlement__money_addAmounts(x, zero), x);
  RwCmp(V, settlement__money_addAmounts(x, zero), settlement__money_addAmounts(x, one));
  RwValidNonneg(V, x);
  var y := RwAmt(V, V(x) + 1);
  RwCmp(V, x, y);
  settlement__money_lawUnitGap_ensures(x, y);
  RwCmp(V, settlement__money_addAmounts(x, one), y);
}

lemma RwAdd(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  ensures settlement__money_validAmount(settlement__money_addAmounts(a, b))
  ensures V(settlement__money_addAmounts(a, b)) == V(a) + V(b)
  decreases V(b)
{
  RwSmall(V);
  RwValidNonneg(V, b);
  var zero := settlement__money_zero;
  var one: seq<int> := [1];
  settlement__money_lawAdditionValid_ensures(a, b);
  if V(b) == 0 {
    RwEq(V, b, zero);
    settlement__money_lawAddCongruence_ensures(b, zero, a);
    settlement__money_lawZeroIdentity_ensures(a);
    settlement__money_lawAdditionValid_ensures(a, zero);
    RwEq(V, settlement__money_addAmounts(a, b), settlement__money_addAmounts(a, zero));
    RwEq(V, settlement__money_addAmounts(a, zero), a);
  } else {
    var b1 := settlement__money_subtractAmounts(b, one);
    settlement__money_lawSubtractionValid_ensures(b, one);
    RwCmp(V, b, one);
    settlement__money_lawSubtractionReconstructs_ensures(b, one);
    var bb := settlement__money_addAmounts(b1, one);
    RwAddOne(V, b1);
    RwEq(V, bb, b);
    RwValidNonneg(V, b1);
    RwAdd(V, a, b1);
    var ab1 := settlement__money_addAmounts(a, b1);
    RwAddOne(V, ab1);
    settlement__money_lawAddAssociative_ensures(a, b1, one);
    settlement__money_lawAdditionValid_ensures(a, bb);
    settlement__money_lawAddCongruence_ensures(bb, b, a);
    RwEq(V, settlement__money_addAmounts(ab1, one), settlement__money_addAmounts(a, bb));
    RwEq(V, settlement__money_addAmounts(a, bb), settlement__money_addAmounts(a, b));
  }
}

lemma RwSub(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  requires V(a) >= V(b)
  ensures settlement__money_validAmount(settlement__money_subtractAmounts(a, b))
  ensures V(settlement__money_subtractAmounts(a, b)) == V(a) - V(b)
{
  var d := settlement__money_subtractAmounts(a, b);
  settlement__money_lawSubtractionValid_ensures(a, b);
  RwCmp(V, a, b);
  settlement__money_lawSubtractionReconstructs_ensures(a, b);
  RwAdd(V, d, b);
  RwEq(V, settlement__money_addAmounts(d, b), a);
}

lemma RwDistrib(x: int, y: int)
  ensures x * (y - 1) + x == x * y
{
}

lemma RwMul(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  ensures settlement__money_validAmount(settlement__money_multiplyAmounts(a, b))
  ensures V(settlement__money_multiplyAmounts(a, b)) == V(a) * V(b)
  decreases V(b)
{
  RwSmall(V);
  RwValidNonneg(V, b);
  var zero := settlement__money_zero;
  var one: seq<int> := [1];
  settlement__money_lawMultiplyValid_ensures(a, b);
  if V(b) == 0 {
    RwEq(V, b, zero);
    settlement__money_lawMultiplyCongruence_ensures(b, zero, a);
    settlement__money_lawMultiplyZero_ensures(a);
    settlement__money_lawMultiplyValid_ensures(a, zero);
    RwEq(V, settlement__money_multiplyAmounts(a, b), settlement__money_multiplyAmounts(a, zero));
    RwEq(V, settlement__money_multiplyAmounts(a, zero), zero);
  } else {
    var b1 := settlement__money_subtractAmounts(b, one);
    RwSub(V, b, one);
    RwValidNonneg(V, b1);
    settlement__money_lawSubtractionReconstructs_ensures(b, one);
    RwCmp(V, b, one);
    var bb := settlement__money_addAmounts(b1, one);
    settlement__money_lawAdditionValid_ensures(b1, one);
    RwMul(V, a, b1);
    settlement__money_lawMultiplyValid_ensures(a, one);
    settlement__money_lawMultiplyValid_ensures(a, bb);
    settlement__money_lawMultiplyAddition_ensures(a, b1, one);
    settlement__money_lawMultiplyOne_ensures(a);
    settlement__money_lawMultiplyCongruence_ensures(bb, b, a);
    var m1 := settlement__money_multiplyAmounts(a, b1);
    var ma := settlement__money_multiplyAmounts(a, one);
    RwAdd(V, m1, ma);
    RwEq(V, ma, a);
    RwEq(V, settlement__money_multiplyAmounts(a, bb), settlement__money_addAmounts(m1, ma));
    RwEq(V, settlement__money_multiplyAmounts(a, bb), settlement__money_multiplyAmounts(a, b));
    RwDistrib(V(a), V(b));
  }
}

lemma RwMulLe(a: int, b: int, k: int)
  requires a <= b && k >= 0
  ensures a * k <= b * k
{
  assert b * k - a * k == (b - a) * k;
}

lemma RwMulLt(a: int, b: int, k: int)
  requires a < b && k > 0
  ensures a * k < b * k
{
  assert b * k - a * k == (b - a) * k;
}

lemma RwMulLtCancel(a: int, b: int, k: int)
  requires a * k < b * k && k > 0
  ensures a < b
{
  if a >= b {
    RwMulLe(b, a, k);
  }
}

lemma RwDivUnique(a: int, b: int, q: int, r: int)
  requires b > 0 && 0 <= r < b && q * b + r == a
  ensures q == a / b
{
  var q0 := a / b;
  var r0 := a % b;
  assert a == q0 * b + r0 && 0 <= r0 < b;
  if q > q0 {
    RwMulLe(q0 + 1, q, b);
    assert (q0 + 1) * b == q0 * b + b;
  } else if q < q0 {
    RwMulLe(q + 1, q0, b);
    assert (q + 1) * b == q * b + b;
  }
}

lemma RwFloorLt(x: int, y: int, b: int)
  requires y > 0 && x / y < b
  ensures x < b * y
{
  assert x == (x / y) * y + x % y;
  RwMulLe(x / y + 1, b, y);
  assert (x / y + 1) * y == (x / y) * y + y;
}

lemma RwFloorLe(x: int, y: int)
  requires y > 0
  ensures (x / y) * y <= x
{
  assert x == (x / y) * y + x % y;
}

lemma RwDiv(V: seq<int> -> int, a: seq<int>, b: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b) && V(b) > 0
  ensures settlement__money_validAmount(settlement__money_divideAmounts(a, b).quotient)
  ensures V(settlement__money_divideAmounts(a, b).quotient) == V(a) / V(b)
{
  var q := settlement__money_divideAmounts(a, b).quotient;
  var r := settlement__money_divideAmounts(a, b).remainder;
  RwPos(V, b);
  settlement__money_lawDivisionValid_ensures(a, b);
  settlement__money_lawDivisionReconstructs_ensures(a, b);
  settlement__money_lawDivisionRemainder_ensures(a, b);
  RwCmp(V, r, b);
  RwValidNonneg(V, r);
  RwMul(V, q, b);
  var qb := settlement__money_multiplyAmounts(q, b);
  RwAdd(V, qb, r);
  RwEq(V, settlement__money_addAmounts(qb, r), a);
  RwDivUnique(V(a), V(b), V(q), V(r));
}

lemma RwSumStep(S: (int, int -> int) -> int, n: int, f: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  ensures n <= 0 ==> S(n, f) == 0
  ensures n >= 0 ==> S(n + 1, f) == S(n, f) + f(n)
{
  var g := (acc: int, i: int) => acc + f(i);
  if n <= 0 {
    assert seq(if n < 0 then 0 else n, (i: int) => i) == [];
    assert S(n, f) == Std.Collections.Seq.FoldLeft(g, 0, []);
  }
  if n >= 0 {
    var xs := seq(n, (i: int) => i);
    assert seq(n + 1, (i: int) => i) == xs + [n];
    ProofLib.FoldLeftAppend(g, 0, xs, n);
    assert S(n + 1, f) == Std.Collections.Seq.FoldLeft(g, 0, xs + [n]);
    assert S(n, f) == Std.Collections.Seq.FoldLeft(g, 0, xs);
  }
}

lemma RwSumExt(S: (int, int -> int) -> int, n: int, f: int -> int, g: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> f(i) == g(i)
  ensures S(n, f) == S(n, g)
  decreases n
{
  if n > 0 {
    RwSumExt(S, n - 1, f, g);
    RwSumStep(S, n - 1, f);
    RwSumStep(S, n - 1, g);
  } else {
    RwSumStep(S, n, f);
    RwSumStep(S, n, g);
  }
}

lemma RwSumLe(S: (int, int -> int) -> int, n: int, f: int -> int, g: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> f(i) <= g(i)
  ensures S(n, f) <= S(n, g)
  decreases n
{
  if n > 0 {
    RwSumLe(S, n - 1, f, g);
    RwSumStep(S, n - 1, f);
    RwSumStep(S, n - 1, g);
  } else {
    RwSumStep(S, n, f);
    RwSumStep(S, n, g);
  }
}

lemma RwSumLt(S: (int, int -> int) -> int, n: int, f: int -> int, g: int -> int, k: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> f(i) <= g(i)
  requires 0 <= k < n && f(k) < g(k)
  ensures S(n, f) < S(n, g)
  decreases n
{
  RwSumStep(S, n - 1, f);
  RwSumStep(S, n - 1, g);
  if k == n - 1 {
    RwSumLe(S, n - 1, f, g);
  } else {
    RwSumLt(S, n - 1, f, g, k);
  }
}

lemma RwSumLin(S: (int, int -> int) -> int, n: int, f: int -> int, g: int -> int, h: int -> int, x: int, y: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> h(i) == x * f(i) + y * g(i)
  ensures S(n, h) == x * S(n, f) + y * S(n, g)
  decreases n
{
  if n > 0 {
    RwSumLin(S, n - 1, f, g, h, x, y);
    RwSumStep(S, n - 1, f);
    RwSumStep(S, n - 1, g);
    RwSumStep(S, n - 1, h);
    var a := S(n - 1, f);
    var b := S(n - 1, g);
    assert x * (a + f(n - 1)) == x * a + x * f(n - 1);
    assert y * (b + g(n - 1)) == y * b + y * g(n - 1);
  } else {
    RwSumStep(S, n, f);
    RwSumStep(S, n, g);
    RwSumStep(S, n, h);
  }
}

lemma RwSumZero(S: (int, int -> int) -> int, n: int, f: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> f(i) == 0
  ensures S(n, f) == 0
  decreases n
{
  if n > 0 {
    RwSumZero(S, n - 1, f);
    RwSumStep(S, n - 1, f);
  } else {
    RwSumStep(S, n, f);
  }
}

lemma RwSumWitness(S: (int, int -> int) -> int, n: int, f: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires S(n, f) != 0
  ensures exists i :: 0 <= i < n && f(i) != 0
{
  if forall i :: 0 <= i < n ==> f(i) == 0 {
    RwSumZero(S, n, f);
  }
}

lemma RwFilterWeight(V: seq<int> -> int, S: (int, int -> int) -> int, P: ProjectMonth -> bool, xs: seq<ProjectMonth>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < |xs| ==> settlement__money_validAmount(projectWeight(xs[i]))
  ensures settlement__money_validAmount(totalWeight(ProofLib.Filter(P, xs)))
  ensures V(totalWeight(ProofLib.Filter(P, xs))) == S(|xs|, (i: int) => if 0 <= i < |xs| && P(xs[i]) then V(projectWeight(xs[i])) else 0)
  decreases |xs|
{
  RwSmall(V);
  var f := (i: int) => if 0 <= i < |xs| && P(xs[i]) then V(projectWeight(xs[i])) else 0;
  if |xs| == 0 {
    ProofLib.FilterNil(P, xs);
    RwSumStep(S, 0, f);
  } else {
    var init := xs[..|xs| - 1];
    var x := xs[|xs| - 1];
    assert xs == init + [x];
    assert forall i :: 0 <= i < |init| ==> init[i] == xs[i];
    RwFilterWeight(V, S, P, init);
    ProofLib.FilterAppend(P, init, x);
    var g := (i: int) => if 0 <= i < |init| && P(init[i]) then V(projectWeight(init[i])) else 0;
    RwSumExt(S, |init|, f, g);
    var fi := ProofLib.Filter(P, init);
    var add := (sum: seq<int>, p: ProjectMonth) => settlement__money_addAmounts(sum, projectWeight(p));
    RwSumStep(S, |init|, f);
    assert f(|init|) == (if P(x) then V(projectWeight(x)) else 0);
    if P(x) {
      assert ProofLib.Filter(P, xs) == fi + [x];
      ProofLib.FoldLeftAppend(add, settlement__money_zero, fi, x);
      assert totalWeight(fi + [x]) == settlement__money_addAmounts(totalWeight(fi), projectWeight(x));
      RwAdd(V, totalWeight(fi), projectWeight(x));
    } else {
      assert ProofLib.Filter(P, xs) == fi + [];
      assert fi + [] == fi;
    }
  }
}

lemma RwFilterCount<T>(S: (int, int -> int) -> int, Q: T -> bool, E: T -> bool, xs: seq<T>, f: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: f(i) == (if 0 <= i < |xs| && Q(xs[i]) && E(xs[i]) then 1 else 0)
  ensures |ProofLib.Filter(E, ProofLib.Filter(Q, xs))| == S(|xs|, f)
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(Q, xs);
    ProofLib.FilterNil(E, ProofLib.Filter(Q, xs));
    RwSumStep(S, 0, f);
  } else {
    var init := xs[..|xs| - 1];
    var x := xs[|xs| - 1];
    assert xs == init + [x];
    var g := (i: int) => if 0 <= i < |init| && Q(init[i]) && E(init[i]) then 1 else 0;
    RwFilterCount(S, Q, E, init, g);
    ProofLib.FilterAppend(Q, init, x);
    RwSumExt(S, |init|, f, g);
    RwSumStep(S, |init|, f);
    var fq := ProofLib.Filter(Q, init);
    if Q(x) {
      assert ProofLib.Filter(Q, xs) == fq + [x];
      ProofLib.FilterAppend(E, fq, x);
    } else {
      assert ProofLib.Filter(Q, xs) == fq + [];
      assert fq + [] == fq;
    }
  }
}

lemma RwFoldCat<A, T>(f: (A, T) -> A, init: A, xs: seq<T>, ys: seq<T>)
  ensures Std.Collections.Seq.FoldLeft(f, init, xs + ys) == Std.Collections.Seq.FoldLeft(f, Std.Collections.Seq.FoldLeft(f, init, xs), ys)
  decreases |xs|
{
  if |xs| == 0 {
    assert xs + ys == ys;
  } else {
    assert (xs + ys)[1..] == xs[1..] + ys;
    RwFoldCat(f, f(init, xs[0]), xs[1..], ys);
  }
}

lemma RwRestFold(V: seq<int> -> int, f: (seq<int>, string) -> seq<int>, cap: seq<int>, init: seq<int>, xs: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall a, x :: f(a, x) == settlement__money_subtractAmounts(a, cap)
  requires settlement__money_validAmount(cap) && settlement__money_validAmount(init)
  requires V(init) >= |xs| * V(cap)
  ensures settlement__money_validAmount(Std.Collections.Seq.FoldLeft(f, init, xs))
  ensures V(Std.Collections.Seq.FoldLeft(f, init, xs)) == V(init) - |xs| * V(cap)
  decreases |xs|
{
  if |xs| > 0 {
    RwValidNonneg(V, cap);
    var c := V(cap);
    assert |xs| * c == (|xs| - 1) * c + c;
    RwMulLe(0, |xs| - 1, c);
    RwSub(V, init, cap);
    RwRestFold(V, f, cap, f(init, xs[0]), xs[1..]);
  }
}

lemma RwWeights(V: seq<int> -> int, total: seq<int>, projects: seq<ProjectMonth>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires validMonth(total, projects)
  ensures forall i :: 0 <= i < |projects| ==> (settlement__money_validAmount(projectWeight(projects[i])) && V(projectWeight(projects[i])) >= 0
    && (settlement__money_positiveAmount(projectWeight(projects[i])) <==> V(projectWeight(projects[i])) > 0))
{
  forall i | 0 <= i < |projects|
    ensures settlement__money_validAmount(projectWeight(projects[i])) && V(projectWeight(projects[i])) >= 0
    ensures settlement__money_positiveAmount(projectWeight(projects[i])) <==> V(projectWeight(projects[i])) > 0
  {
    WeightValid(total, projects, projects[i]);
    RwValidNonneg(V, projectWeight(projects[i]));
    RwPos(V, projectWeight(projects[i]));
  }
}

lemma RwUWSum(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  ensures settlement__money_validAmount(totalWeight(uncappedOf(projects, capped)))
  ensures V(totalWeight(uncappedOf(projects, capped))) == S(|projects|, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped then V(projectWeight(projects[i])) else 0)
  ensures V(totalWeight(uncappedOf(projects, capped))) >= 0
{
  RwWeights(V, total, projects);
  UncappedFrom(projects, capped);
  var Q := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped)));
  RwFilterWeight(V, S, Q, projects);
  RwSumExt(S, |projects|, (i: int) => if 0 <= i < |projects| && Q(projects[i]) then V(projectWeight(projects[i])) else 0, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped then V(projectWeight(projects[i])) else 0);
  RwValidNonneg(V, totalWeight(uncappedOf(projects, capped)));
}

lemma RwCapFacts(V: seq<int> -> int, total: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires settlement__money_validAmount(total)
  ensures settlement__money_validAmount(capOf(total)) && V(capOf(total)) >= 0
{
  CapValid(total);
  RwValidNonneg(V, capOf(total));
}

lemma RwArith(R: int, c: int, W: int, Wp: int, S: int, m: int)
  requires R >= 0 && c >= 0 && Wp >= 0 && S >= 0 && m >= 0 && W == Wp + S
  requires R * S - c * W * m >= 0
  requires m > 0 ==> R * S - c * W * m > 0 && S > 0
  ensures R - m * c >= 0
  ensures (R - m * c) * W >= R * Wp
{
  RwMulLe(S, W, R);
  assert R * W == R * Wp + R * S;
  assert (R - m * c) * W == R * W - c * W * m;
  if m > 0 {
    assert W > 0;
    assert (R - m * c) * W > 0;
    if R - m * c < 0 {
      RwMulLt(R - m * c, 0, W);
    }
  }
}

lemma RwArithSum(R: int, c: int, W: int, Wp: int, Sw: int, m: int, H: int)
  requires R >= 0 && c >= 0 && Wp >= 0 && Sw >= 0 && m >= 0 && W == Wp + Sw
  requires H == R * Sw + (-(c * W)) * m && H >= 0
  requires m > 0 ==> H > 0 && Sw > 0
  ensures R - m * c >= 0
  ensures (R - m * c) * W >= R * Wp
{
  RwNegMul(c * W, m);
  RwArith(R, c, W, Wp, Sw, m);
}

lemma RwArithShare(R: int, c: int, W: int, Wp: int, Rp: int, w: int)
  requires R >= 0 && c >= 0 && w >= 0 && 0 <= Wp <= W && Rp >= 0
  requires Rp * W >= R * Wp && R * w >= c * W
  ensures Rp * w >= c * Wp
{
  if W == 0 {
    assert Wp == 0;
    RwMulLe(0, Rp, w);
  } else {
    RwMulLe(R * Wp, Rp * W, w);
    RwMulLe(c * W, R * w, Wp);
    assert (Rp * w) * W == (Rp * W) * w;
    assert (R * Wp) * w == (R * w) * Wp;
    assert (c * W) * Wp == (c * Wp) * W;
    if Rp * w < c * Wp {
      RwMulLt(Rp * w, c * Wp, W);
    }
  }
}

lemma RwStepNames(total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, sm: seq<ProjectMonth>, names: seq<string>, E: ProjectMonth -> bool)
  requires validMonth(total, projects)
  requires sm == ProofLib.Filter(E, uncappedOf(projects, capped))
  requires |names| == |sm| && forall k :: 0 <= k < |sm| ==> names[k] == sm[k].project
  ensures forall i :: 0 <= i < |projects| ==> (projects[i].project in names <==> (settlement__money_positiveAmount(projectWeight(projects[i])) && projects[i].project !in capped && E(projects[i])))
{
  UncappedFrom(projects, capped);
  var Q := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped)));
  var U := uncappedOf(projects, capped);
  forall i | 0 <= i < |projects|
    ensures projects[i].project in names <==> (settlement__money_positiveAmount(projectWeight(projects[i])) && projects[i].project !in capped && E(projects[i]))
  {
    var p := projects[i];
    if p.project in names {
      var k :| 0 <= k < |names| && names[k] == p.project;
      ProofLib.FilterMember(E, U, sm[k]);
      assert sm[k] in sm;
      SameNameSameProject(total, projects, p, sm[k]);
    }
    if settlement__money_positiveAmount(projectWeight(p)) && p.project !in capped && E(p) {
      ProofLib.FilterMember(Q, projects, p);
      ProofLib.FilterMember(E, U, p);
      var k :| 0 <= k < |sm| && sm[k] == p;
      assert names[k] == p.project;
    }
  }
}

lemma RwStepMembers(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>) returns (after: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  requires (forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j])
  requires (forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  requires S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in capped then 1 else 0) == |capped|
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), capped))
  requires V(restAfterCaps(total, capOf(total), capped)) == V(total) - |capped| * V(capOf(total))
  requires V(restAfterCaps(total, capOf(total), capped)) >= 0
  requires (forall i :: 0 <= i < |projects| && projects[i].project in capped ==> V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))))
  ensures after == fillRound(total, capOf(total), projects, capped)
  ensures forall i, j :: 0 <= i < j < |after| ==> after[i] != after[j]
  ensures forall n :: n in after ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  ensures forall i :: 0 <= i < |projects| ==> (projects[i].project in after <==> projects[i].project in capped || (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))))
  ensures |after| == |capped| + S(|projects|, (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0)
  ensures |capped| <= |after|
  ensures Std.Collections.Seq.FoldLeft((rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, capOf(total)), restAfterCaps(total, capOf(total), capped), after[|capped|..]) == restAfterCaps(total, capOf(total), after)
{
  var n := |projects|;
  var cap := capOf(total);
  RwCapFacts(V, total);
  var c := V(cap);
  RwWeights(V, total, projects);
  var U := uncappedOf(projects, capped);
  UncappedFrom(projects, capped);
  var rest := restAfterCaps(total, cap, capped);
  var R := V(rest);
  var uw := totalWeight(U);
  RwUWSum(V, S, total, projects, capped);
  var W := V(uw);
  var E := (p: ProjectMonth) => (settlement__money_compareAmounts(settlement__money_multiplyAmounts(rest, projectWeight(p)), settlement__money_multiplyAmounts(cap, uw)) > 0);
  var sm := ProofLib.Filter(E, U);
  var names := seq(|sm|, k requires 0 <= k < |sm| => sm[k].project);
  FillRoundShape(total, cap, projects, capped);
  after := fillRound(total, cap, projects, capped);
  assert after == capped + names;
  assert after[|capped|..] == names;
  FillRoundFacts(total, cap, projects, capped);
  RwStepNames(total, projects, capped, sm, names, E);
  RwMul(V, cap, uw);
  forall i | 0 <= i < n
    ensures E(projects[i]) <==> R * V(projectWeight(projects[i])) > c * W
  {
    RwMul(V, rest, projectWeight(projects[i]));
    RwCmp(V, settlement__money_multiplyAmounts(rest, projectWeight(projects[i])), settlement__money_multiplyAmounts(cap, uw));
  }
  var Q := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in capped)));
  var qe := (i: int) => if 0 <= i < |projects| && Q(projects[i]) && E(projects[i]) then 1 else 0;
  var isn := (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0;
  RwFilterCount(S, Q, E, projects, qe);
  assert U == ProofLib.Filter(Q, projects);
  assert sm == ProofLib.Filter(E, ProofLib.Filter(Q, projects));
  assert |sm| == S(n, qe);
  forall i | 0 <= i < n
    ensures qe(i) == isn(i)
  {
  }
  RwSumExt(S, n, qe, isn);
  assert |after| == |capped| + S(n, isn);
  var lam := (rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, cap);
  assert restAfterCaps(total, cap, after) == Std.Collections.Seq.FoldLeft(lam, total, capped + names);
  RwFoldCat(lam, total, capped, names);
}

lemma RwStepIntSums(S: (int, int -> int) -> int, n: int, R: int, c: int, W: int, Wp: int, cnt: int, w: int -> int, inC: int -> bool, inA: int -> bool, isNew: int -> bool) returns (m: int, Sw: int, H: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n ==> w(i) >= 0
  requires forall i :: 0 <= i < n && isNew(i) ==> w(i) > 0 && !inC(i) && R * w(i) > c * W
  requires forall i :: 0 <= i < n ==> (inA(i) <==> inC(i) || isNew(i))
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires W == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0)
  requires Wp == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inA(i) then w(i) else 0)
  ensures m == S(n, (i: int) => if 0 <= i < n && isNew(i) then 1 else 0)
  ensures S(n, (i: int) => if 0 <= i < n && inA(i) then 1 else 0) == cnt + m
  ensures W == Wp + Sw && Sw >= 0 && m >= 0
  ensures H == R * Sw + (-(c * W)) * m && H >= 0
  ensures m > 0 ==> H > 0 && Sw > 0
{
  var inB := (i: int) => if 0 <= i < n && inC(i) then 1 else 0;
  var inP := (i: int) => if 0 <= i < n && inA(i) then 1 else 0;
  var uB := (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0;
  var uP := (i: int) => if 0 <= i < n && w(i) > 0 && !inA(i) then w(i) else 0;
  var nn := (i: int) => if 0 <= i < n && isNew(i) then 1 else 0;
  var nw := (i: int) => if 0 <= i < n && isNew(i) then w(i) else 0;
  m := S(n, nn);
  RwSumLin(S, n, inB, nn, inP, 1, 1);
  RwSumLin(S, n, uP, nw, uB, 1, 1);
  Sw := S(n, nw);
  H := RwStepIntExcess(S, n, R, c, W, w, isNew, nn, nw);
}

lemma RwStepIntExcess(S: (int, int -> int) -> int, n: int, R: int, c: int, W: int, w: int -> int, isNew: int -> bool, nn: int -> int, nw: int -> int) returns (H: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: 0 <= i < n && isNew(i) ==> w(i) > 0 && R * w(i) > c * W
  requires forall i :: nn(i) == (if 0 <= i < n && isNew(i) then 1 else 0)
  requires forall i :: nw(i) == (if 0 <= i < n && isNew(i) then w(i) else 0)
  ensures H == R * S(n, nw) + (-(c * W)) * S(n, nn) && H >= 0 && S(n, nw) >= 0 && S(n, nn) >= 0
  ensures S(n, nn) > 0 ==> H > 0 && S(n, nw) > 0
{
  var h := (i: int) => R * nw(i) + (-(c * W)) * nn(i);
  RwSumLin(S, n, nw, nn, h, R, -(c * W));
  H := S(n, h);
  var zero := (i: int) => 0;
  RwSumZero(S, n, zero);
  forall i | 0 <= i < n
    ensures zero(i) <= h(i) && zero(i) <= nw(i) && zero(i) <= nn(i)
  {
  }
  RwSumLe(S, n, zero, h);
  RwSumLe(S, n, zero, nw);
  RwSumLe(S, n, zero, nn);
  if S(n, nn) > 0 {
    RwSumWitness(S, n, nn);
    var k :| 0 <= k < n && nn(k) != 0;
    RwSumLt(S, n, zero, h, k);
    RwSumLt(S, n, zero, nw, k);
  }
}

lemma RwStepInt(S: (int, int -> int) -> int, n: int, R: int, c: int, W: int, Wp: int, cnt: int, w: int -> int, inC: int -> bool, inA: int -> bool, isNew: int -> bool) returns (m: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires R >= 0 && c >= 0 && Wp >= 0
  requires forall i :: 0 <= i < n ==> w(i) >= 0
  requires forall i :: 0 <= i < n ==> (isNew(i) <==> w(i) > 0 && !inC(i) && R * w(i) > c * W)
  requires forall i :: 0 <= i < n ==> (inA(i) <==> inC(i) || isNew(i))
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires W == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0)
  requires Wp == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inA(i) then w(i) else 0)
  requires forall i :: 0 <= i < n && inC(i) ==> R * w(i) >= c * W
  ensures m == S(n, (i: int) => if 0 <= i < n && isNew(i) then 1 else 0)
  ensures S(n, (i: int) => if 0 <= i < n && inA(i) then 1 else 0) == cnt + m
  ensures R - m * c >= 0
  ensures (R - m * c) * W >= R * Wp
  ensures Wp <= W
  ensures forall i :: 0 <= i < n && inA(i) ==> R * w(i) >= c * W
{
  var Sw, H;
  m, Sw, H := RwStepIntSums(S, n, R, c, W, Wp, cnt, w, inC, inA, isNew);
  RwArithSum(R, c, W, Wp, Sw, m, H);
  forall i | 0 <= i < n && inA(i)
    ensures R * w(i) >= c * W
  {
    if !inC(i) {
      assert isNew(i);
    }
  }
}

lemma RwStepIntShares(n: int, R: int, c: int, W: int, Wp: int, Rp: int, w: int -> int, inA: int -> bool)
  requires R >= 0 && c >= 0 && Rp >= 0 && 0 <= Wp <= W && Rp * W >= R * Wp
  requires forall i :: 0 <= i < n ==> w(i) >= 0
  requires forall i :: 0 <= i < n && inA(i) ==> R * w(i) >= c * W
  ensures forall i :: 0 <= i < n && inA(i) ==> Rp * w(i) >= c * Wp
{
  forall i | 0 <= i < n && inA(i)
    ensures Rp * w(i) >= c * Wp
  {
    RwArithShare(R, c, W, Wp, Rp, w(i));
  }
}

lemma RwStepShares(V: seq<int> -> int, projects: seq<ProjectMonth>, after: seq<string>, Rp: int, bound: int, w: int -> int, inA: int -> bool)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall i :: 0 <= i < |projects| && inA(i) ==> Rp * w(i) >= bound
  requires forall i :: 0 <= i < |projects| ==> (inA(i) <==> projects[i].project in after) && w(i) == V(projectWeight(projects[i]))
  ensures forall i :: 0 <= i < |projects| && projects[i].project in after ==> Rp * V(projectWeight(projects[i])) >= bound
{
  forall i | 0 <= i < |projects| && projects[i].project in after
    ensures Rp * V(projectWeight(projects[i])) >= bound
  {
    assert inA(i);
    RwSubstMul(Rp, V(projectWeight(projects[i])), Rp, w(i));
  }
}

lemma RwSubstMul(a: int, b: int, a2: int, b2: int)
  requires a == a2 && b == b2
  ensures a * b == a2 * b2
{
}

lemma RwNegMul(x: int, y: int)
  ensures (-x) * y == -(x * y)
{
}

lemma RwShareRing(c: int, W: int, cnt: int, R: int)
  ensures c * W * cnt + R * W == W * (R + cnt * c)
{
}

lemma RwSwap(x: int, y: int, z: int)
  ensures x * (y * z) == y * (x * z)
{
}

lemma RwRot(x: int, y: int, z: int)
  ensures (x * y) * z == (x * z) * y
{
}

lemma RwDistrib3(a: int, b: int, c: int)
  ensures (a + b) * c == a * c + b * c
{
}

lemma RwExtIn(S: (int, int -> int) -> int, projects: seq<ProjectMonth>, C: seq<string>, inC: int -> bool)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: inC(i) == (0 <= i < |projects| && projects[i].project in C)
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in C then 1 else 0) == S(|projects|, (i: int) => if 0 <= i < |projects| && inC(i) then 1 else 0)
{
  RwSumExt(S, |projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in C then 1 else 0, (i: int) => if 0 <= i < |projects| && inC(i) then 1 else 0);
}

lemma RwExtUnc(V: seq<int> -> int, S: (int, int -> int) -> int, projects: seq<ProjectMonth>, C: seq<string>, w: int -> int, inC: int -> bool)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: inC(i) == (0 <= i < |projects| && projects[i].project in C)
  requires forall i :: w(i) == (if 0 <= i < |projects| then V(projectWeight(projects[i])) else 0)
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C then V(projectWeight(projects[i])) else 0) == S(|projects|, (i: int) => if 0 <= i < |projects| && w(i) > 0 && !inC(i) then w(i) else 0)
{
  RwSumExt(S, |projects|, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C then V(projectWeight(projects[i])) else 0, (i: int) => if 0 <= i < |projects| && w(i) > 0 && !inC(i) then w(i) else 0);
}

lemma RwExtNew(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, isNew: int -> bool)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall i :: isNew(i) == (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))))
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && isNew(i) then 1 else 0) == S(|projects|, (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0)
{
  RwSumExt(S, |projects|, (i: int) => if 0 <= i < |projects| && isNew(i) then 1 else 0, (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0);
}

lemma RwStepCountInt(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, after: seq<string>) returns (m: int)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  requires (forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j])
  requires (forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  requires S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in capped then 1 else 0) == |capped|
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), capped))
  requires V(restAfterCaps(total, capOf(total), capped)) == V(total) - |capped| * V(capOf(total))
  requires V(restAfterCaps(total, capOf(total), capped)) >= 0
  requires (forall i :: 0 <= i < |projects| && projects[i].project in capped ==> V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))))
  requires forall i :: 0 <= i < |projects| ==> (projects[i].project in after <==> projects[i].project in capped || (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))))
  requires |after| == |capped| + S(|projects|, (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0)
  ensures m == |after| - |capped|
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in after then 1 else 0) == |after|
  ensures V(restAfterCaps(total, capOf(total), capped)) - m * V(capOf(total)) >= 0
  ensures (V(restAfterCaps(total, capOf(total), capped)) - m * V(capOf(total))) * V(totalWeight(uncappedOf(projects, capped))) >= V(restAfterCaps(total, capOf(total), capped)) * V(totalWeight(uncappedOf(projects, after)))
  ensures 0 <= V(totalWeight(uncappedOf(projects, after))) <= V(totalWeight(uncappedOf(projects, capped)))
  ensures forall i :: 0 <= i < |projects| && projects[i].project in after ==> V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))
{
  assert settlement__money_validAmount(total);
  RwCapFacts(V, total);
  RwWeights(V, total, projects);
  RwUWSum(V, S, total, projects, capped);
  RwUWSum(V, S, total, projects, after);
  hide *;
  var n := |projects|;
  var w := (i: int) => if 0 <= i < n then V(projectWeight(projects[i])) else 0;
  var inC := (i: int) => 0 <= i < n && projects[i].project in capped;
  var inA := (i: int) => 0 <= i < n && projects[i].project in after;
  var isNew := (i: int) => (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))));
  RwExtIn(S, projects, capped, inC);
  RwExtIn(S, projects, after, inA);
  RwExtUnc(V, S, projects, capped, w, inC);
  RwExtUnc(V, S, projects, after, w, inA);
  RwExtNew(V, S, total, projects, capped, isNew);
  m := RwStepInt(S, n, V(restAfterCaps(total, capOf(total), capped)), V(capOf(total)), V(totalWeight(uncappedOf(projects, capped))), V(totalWeight(uncappedOf(projects, after))), |capped|, w, inC, inA, isNew);
  RwStepShares(V, projects, after, V(restAfterCaps(total, capOf(total), capped)), V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))), w, inA);
}

lemma RwStepCount(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>, after: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  requires (forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j])
  requires (forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  requires S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in capped then 1 else 0) == |capped|
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), capped))
  requires V(restAfterCaps(total, capOf(total), capped)) == V(total) - |capped| * V(capOf(total))
  requires V(restAfterCaps(total, capOf(total), capped)) >= 0
  requires (forall i :: 0 <= i < |projects| && projects[i].project in capped ==> V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))))
  requires forall i :: 0 <= i < |projects| ==> (projects[i].project in after <==> projects[i].project in capped || (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))))
  requires |after| == |capped| + S(|projects|, (i: int) => if (0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in capped && V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) > V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped)))) then 1 else 0)
  requires |capped| <= |after|
  requires Std.Collections.Seq.FoldLeft((rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, capOf(total)), restAfterCaps(total, capOf(total), capped), after[|capped|..]) == restAfterCaps(total, capOf(total), after)
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in after then 1 else 0) == |after|
  ensures settlement__money_validAmount(restAfterCaps(total, capOf(total), after))
  ensures V(restAfterCaps(total, capOf(total), after)) == V(total) - |after| * V(capOf(total))
  ensures V(restAfterCaps(total, capOf(total), after)) >= 0
  ensures forall i :: 0 <= i < |projects| && projects[i].project in after ==> V(restAfterCaps(total, capOf(total), after)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, after)))
{
  assert settlement__money_validAmount(total);
  RwCapFacts(V, total);
  RwWeights(V, total, projects);
  var m := RwStepCountInt(V, S, total, projects, capped, after);
  hide *;
  var n := |projects|;
  var cap := capOf(total);
  var c := V(capOf(total));
  var R := V(restAfterCaps(total, capOf(total), capped));
  var W := V(totalWeight(uncappedOf(projects, capped)));
  var Wp := V(totalWeight(uncappedOf(projects, after)));
  var lam := (rest: seq<int>, ignored: string) => settlement__money_subtractAmounts(rest, capOf(total));
  RwMulLe(0, m, c);
  assert |after[|capped|..]| == m;
  RwRestFold(V, lam, cap, restAfterCaps(total, cap, capped), after[|capped|..]);
  var Rp := V(restAfterCaps(total, capOf(total), after));
  assert Rp == R - m * c;
  RwDistrib3(|capped|, m, c);
  assert Rp == V(total) - |after| * c;
  RwSubstMul(Rp, W, R - m * c, W);
  var w := (i: int) => if 0 <= i < n then V(projectWeight(projects[i])) else 0;
  var inA := (i: int) => 0 <= i < n && projects[i].project in after;
  RwStepIntShares(n, R, c, W, Wp, Rp, w, inA);
  RwStepShares(V, projects, after, Rp, c * Wp, w, inA);
}

lemma RwStep(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, capped: seq<string>) returns (after: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  requires (forall i, j :: 0 <= i < j < |capped| ==> capped[i] != capped[j])
  requires (forall n :: n in capped ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  requires S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in capped then 1 else 0) == |capped|
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), capped))
  requires V(restAfterCaps(total, capOf(total), capped)) == V(total) - |capped| * V(capOf(total))
  requires V(restAfterCaps(total, capOf(total), capped)) >= 0
  requires (forall i :: 0 <= i < |projects| && projects[i].project in capped ==> V(restAfterCaps(total, capOf(total), capped)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, capped))))
  ensures after == fillRound(total, capOf(total), projects, capped)
  ensures validMonth(total, projects)
  ensures (forall i, j :: 0 <= i < j < |after| ==> after[i] != after[j])
  ensures (forall n :: n in after ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in after then 1 else 0) == |after|
  ensures settlement__money_validAmount(restAfterCaps(total, capOf(total), after))
  ensures V(restAfterCaps(total, capOf(total), after)) == V(total) - |after| * V(capOf(total))
  ensures V(restAfterCaps(total, capOf(total), after)) >= 0
  ensures (forall i :: 0 <= i < |projects| && projects[i].project in after ==> V(restAfterCaps(total, capOf(total), after)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, after))))
{
  after := RwStepMembers(V, S, total, projects, capped);
  hide *;
  RwStepCount(V, S, total, projects, capped, after);
}

lemma RwRounds(V: seq<int> -> int, S: (int, int -> int) -> int, fr: (seq<string>, ProjectMonth) -> seq<string>, total: seq<int>, projects: seq<ProjectMonth>, c: seq<string>, xs: seq<ProjectMonth>) returns (r: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires forall a, x :: fr(a, x) == fillRound(total, capOf(total), projects, a)
  requires validMonth(total, projects)
  requires (forall i, j :: 0 <= i < j < |c| ==> c[i] != c[j])
  requires (forall n :: n in c ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  requires S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in c then 1 else 0) == |c|
  requires settlement__money_validAmount(restAfterCaps(total, capOf(total), c))
  requires V(restAfterCaps(total, capOf(total), c)) == V(total) - |c| * V(capOf(total))
  requires V(restAfterCaps(total, capOf(total), c)) >= 0
  requires (forall i :: 0 <= i < |projects| && projects[i].project in c ==> V(restAfterCaps(total, capOf(total), c)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, c))))
  ensures r == Std.Collections.Seq.FoldLeft(fr, c, xs)
  ensures validMonth(total, projects)
  ensures (forall i, j :: 0 <= i < j < |r| ==> r[i] != r[j])
  ensures (forall n :: n in r ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in r then 1 else 0) == |r|
  ensures settlement__money_validAmount(restAfterCaps(total, capOf(total), r))
  ensures V(restAfterCaps(total, capOf(total), r)) == V(total) - |r| * V(capOf(total))
  ensures V(restAfterCaps(total, capOf(total), r)) >= 0
  ensures (forall i :: 0 <= i < |projects| && projects[i].project in r ==> V(restAfterCaps(total, capOf(total), r)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, r))))
  decreases |xs|
{
  if |xs| > 0 {
    var next := RwStep(V, S, total, projects, c);
    r := RwRounds(V, S, fr, total, projects, next, xs[1..]);
  } else {
    r := c;
  }
}

lemma RwCapped(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>) returns (r: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  ensures r == cappedProjects(total, projects)
  ensures validMonth(total, projects)
  ensures (forall i, j :: 0 <= i < j < |r| ==> r[i] != r[j])
  ensures (forall n :: n in r ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in r then 1 else 0) == |r|
  ensures settlement__money_validAmount(restAfterCaps(total, capOf(total), r))
  ensures V(restAfterCaps(total, capOf(total), r)) == V(total) - |r| * V(capOf(total))
  ensures V(restAfterCaps(total, capOf(total), r)) >= 0
  ensures (forall i :: 0 <= i < |projects| && projects[i].project in r ==> V(restAfterCaps(total, capOf(total), r)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, r))))
{
  var local_3 := capOf(total);
  RwCapFacts(V, total);
  var fr := (capped: seq<string>, p: ProjectMonth) => fillRound(total, local_3, projects, capped);
  assert cappedProjects(total, projects) == Std.Collections.Seq.FoldLeft(fr, [], projects);
  var empty: seq<string> := [];
  RwSumZero(S, |projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in empty then 1 else 0);
  assert restAfterCaps(total, local_3, empty) == total;
  assert restAfterCaps(total, capOf(total), empty) == total;
  RwValidNonneg(V, total);
  r := RwRounds(V, S, fr, total, projects, empty, projects);
}

lemma RwConfig(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>) returns (C: seq<string>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires validMonth(total, projects)
  ensures C == cappedProjects(total, projects)
  ensures validMonth(total, projects)
  ensures (forall i, j :: 0 <= i < j < |C| ==> C[i] != C[j])
  ensures (forall n :: n in C ==> exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q)))
  ensures S(|projects|, (i: int) => if 0 <= i < |projects| && projects[i].project in C then 1 else 0) == |C|
  ensures settlement__money_validAmount(restAfterCaps(total, capOf(total), C))
  ensures V(restAfterCaps(total, capOf(total), C)) == V(total) - |C| * V(capOf(total))
  ensures V(restAfterCaps(total, capOf(total), C)) >= 0
  ensures (forall i :: 0 <= i < |projects| && projects[i].project in C ==> V(restAfterCaps(total, capOf(total), C)) * V(projectWeight(projects[i])) >= V(capOf(total)) * V(totalWeight(uncappedOf(projects, C))))
  ensures V(capOf(total)) >= 0
  ensures V(totalWeight(uncappedOf(projects, C))) == S(|projects|, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C then V(projectWeight(projects[i])) else 0)
  ensures V(totalWeight(uncappedOf(projects, C))) >= 0
  ensures forall i :: 0 <= i < |projects| ==> V(projectWeight(projects[i])) >= 0
  ensures forall i :: 0 <= i < |projects| && projects[i].project in C ==> V(projectWeight(projects[i])) > 0
  ensures forall i :: 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C ==> V(restAfterCaps(total, capOf(total), C)) * V(projectWeight(projects[i])) <= V(capOf(total)) * V(totalWeight(uncappedOf(projects, C))) && V(totalWeight(uncappedOf(projects, C))) > 0
  ensures forall i :: 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 ==> settlement__money_validAmount(partOf(total, projects, projects[i].project))
  ensures forall i :: 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 ==> V(partOf(total, projects, projects[i].project)) == (if projects[i].project in C then V(capOf(total)) else V(restAfterCaps(total, capOf(total), C)) * V(projectWeight(projects[i])) / V(totalWeight(uncappedOf(projects, C))))
{
  C := RwCapped(V, S, total, projects);
  var cap := capOf(total);
  RwCapFacts(V, total);
  RwWeights(V, total, projects);
  RwUWSum(V, S, total, projects, C);
  CappedStable(total, projects);
  var U := uncappedOf(projects, C);
  UncappedFrom(projects, C);
  var Q := (p: ProjectMonth) => (settlement__money_positiveAmount(projectWeight(p)) && !((p.project in C)));
  var rest := restAfterCaps(total, cap, C);
  var uw := totalWeight(U);
  RwMul(V, cap, uw);
  forall i | 0 <= i < |projects| && projects[i].project in C
    ensures V(projectWeight(projects[i])) > 0
  {
    var q :| q in projects && q.project == projects[i].project && settlement__money_positiveAmount(projectWeight(q));
    SameNameSameProject(total, projects, q, projects[i]);
  }
  forall i | 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C
    ensures V(restAfterCaps(total, capOf(total), C)) * V(projectWeight(projects[i])) <= V(cap) * V(totalWeight(uncappedOf(projects, C))) && V(totalWeight(uncappedOf(projects, C))) > 0
  {
    ProofLib.FilterMember(Q, projects, projects[i]);
    FillRoundStable(total, cap, projects, C, projects[i]);
    RwMul(V, rest, projectWeight(projects[i]));
    RwCmp(V, settlement__money_multiplyAmounts(rest, projectWeight(projects[i])), settlement__money_multiplyAmounts(cap, uw));
    UncappedWeightPositive(total, projects, C, projects[i]);
    RwPos(V, uw);
  }
  forall i | 0 <= i < |projects| && V(projectWeight(projects[i])) > 0
    ensures settlement__money_validAmount(partOf(total, projects, projects[i].project))
    ensures V(partOf(total, projects, projects[i].project)) == (if projects[i].project in C then V(cap) else V(restAfterCaps(total, capOf(total), C)) * V(projectWeight(projects[i])) / V(totalWeight(uncappedOf(projects, C))))
  {
    PartInIndex(total, projects, i);
    var parts := projectParts(total, projects);
    assert partOf(total, projects, projects[i].project) == parts[i].amount;
    if projects[i].project in C {
      assert parts[i].amount == cap;
    } else {
      assert parts[i].amount == settlement__money_divideAmounts(settlement__money_multiplyAmounts(rest, projectWeight(projects[i])), uw).quotient;
      RwMul(V, rest, projectWeight(projects[i]));
      RwDiv(V, settlement__money_multiplyAmounts(rest, projectWeight(projects[i])), uw);
    }
  }
}

lemma RwShareSum(S: (int, int -> int) -> int, n: int, c: int, R: int, W: int, T: int, cnt: int, w: int -> int, inC: int -> bool, f: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires W == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0)
  requires R + cnt * c == T
  requires forall i :: 0 <= i < n && inC(i) ==> w(i) > 0
  requires forall i :: f(i) == (if 0 <= i < n && w(i) > 0 then (if inC(i) then c * W else R * w(i)) else 0)
  ensures S(n, f) == W * T
{
  var inB := (i: int) => if 0 <= i < n && inC(i) then 1 else 0;
  var uB := (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0;
  RwSumLin(S, n, inB, uB, f, c * W, R);
  RwShareRing(c, W, cnt, R);
}

lemma RwPointAbove(c: int, R: int, W: int, Rp: int, Wp: int, x: int, inc: bool, incp: bool)
  requires c >= 0 && R >= 0 && W > 0 && Wp > 0 && Rp >= 0 && x > 0 && Rp * W <= R * Wp
  requires inc ==> R * x >= c * W
  requires !inc ==> R * x <= c * W
  requires incp ==> Rp * x >= c * Wp
  requires !incp ==> Rp * x <= c * Wp
  ensures W * (if incp then c * Wp else Rp * x) <= Wp * (if inc then c * W else R * x)
{
  if incp && inc {
    assert W * (c * Wp) == Wp * (c * W);
  } else if incp {
    RwMulLe(c * Wp, Rp * x, W);
    RwMulLe(Rp * W, R * Wp, x);
    assert (Rp * x) * W == (Rp * W) * x && (R * Wp) * x == Wp * (R * x) && (c * Wp) * W == W * (c * Wp);
  } else if inc {
    RwMulLe(Rp * x, c * Wp, W);
    assert (Rp * x) * W == W * (Rp * x) && (c * Wp) * W == Wp * (c * W);
  } else {
    RwMulLe(Rp * W, R * Wp, x);
    assert (Rp * W) * x == W * (Rp * x) && (R * Wp) * x == Wp * (R * x);
  }
}

lemma RwFirstBelow(c: int, R: int, W: int, Rp: int, Wp: int, w0: int, wp0: int, inc: bool, before: int, after: int)
  requires c >= 0 && R >= 0 && W > 0 && Wp > 0 && Rp >= 0 && wp0 >= w0 > 0
  requires inc ==> R * w0 >= c * W
  requires before == (if inc then c else R * w0 / W)
  requires after == Rp * wp0 / Wp
  requires after < before
  ensures W * (Rp * wp0) < Wp * (if inc then c * W else R * w0)
  ensures Rp * W < R * Wp
{
  RwMulLe(w0, wp0, R);
  if inc {
    RwFloorLt(Rp * wp0, Wp, c);
    RwMulLt(Rp * wp0, c * Wp, W);
    RwMulLe(c * W, R * w0, Wp);
    RwMulLe(w0 * R, wp0 * R, Wp);
    assert (Rp * wp0) * W == W * (Rp * wp0) && (c * Wp) * W == Wp * (c * W);
  } else {
    var b := R * w0 / W;
    RwFloorLt(Rp * wp0, Wp, b);
    RwFloorLe(R * w0, W);
    RwMulLt(Rp * wp0, b * Wp, W);
    RwMulLe(b * W, R * w0, Wp);
    RwMulLe(w0 * R, wp0 * R, Wp);
    assert b * Wp * W == b * W * Wp;
    assert (Rp * wp0) * W == W * (Rp * wp0) && (R * w0) * Wp == Wp * (R * w0);
  }
  RwRot(Rp, W, wp0);
  RwRot(R, Wp, wp0);
  RwRot(R, wp0, Wp);
  assert (Rp * W) * wp0 < (R * Wp) * wp0;
  RwMulLtCancel(Rp * W, R * Wp, wp0);
}

lemma RwNoDrop(S: (int, int -> int) -> int, n: int, T: int, c: int, R: int, W: int, cnt: int, Rp: int, Wp: int, cntp: int, w: int -> int, wp: int -> int, inC: int -> bool, inCp: int -> bool, before: int, after: int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires n > 0 && c >= 0 && R >= 0 && Rp >= 0 && W >= 0 && Wp > 0
  requires R + cnt * c == T && Rp + cntp * c == T
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires cntp == S(n, (i: int) => if 0 <= i < n && inCp(i) then 1 else 0)
  requires W == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0)
  requires Wp == S(n, (i: int) => if 0 <= i < n && wp(i) > 0 && !inCp(i) then wp(i) else 0)
  requires forall i :: 0 <= i < n ==> w(i) >= 0 && wp(i) >= 0 && (w(i) > 0 <==> wp(i) > 0)
  requires forall i :: 0 < i < n ==> wp(i) == w(i)
  requires wp(0) >= w(0) > 0 && !inCp(0)
  requires forall i :: 0 <= i < n && inC(i) ==> w(i) > 0 && R * w(i) >= c * W
  requires forall i :: 0 <= i < n && w(i) > 0 && !inC(i) ==> R * w(i) <= c * W && W > 0
  requires forall i :: 0 <= i < n && inCp(i) ==> wp(i) > 0 && Rp * wp(i) >= c * Wp
  requires forall i :: 0 <= i < n && wp(i) > 0 && !inCp(i) ==> Rp * wp(i) <= c * Wp
  requires before == (if inC(0) then c else R * w(0) / W)
  requires after == Rp * wp(0) / Wp
  ensures after >= before
{
  if after < before {
    var fp := (i: int) => if 0 <= i < n && wp(i) > 0 then (if inCp(i) then c * Wp else Rp * wp(i)) else 0;
    RwShareSum(S, n, c, Rp, Wp, T, cntp, wp, inCp, fp);
    if W > 0 {
      RwNoDropPos(S, n, T, c, R, W, cnt, Rp, Wp, cntp, w, wp, inC, inCp, before, after, fp);
    } else {
      RwNoDropZero(S, n, T, c, R, W, cnt, Rp, Wp, cntp, w, wp, inC, inCp, before, after, fp);
    }
  }
}

lemma RwNoDropPos(S: (int, int -> int) -> int, n: int, T: int, c: int, R: int, W: int, cnt: int, Rp: int, Wp: int, cntp: int, w: int -> int, wp: int -> int, inC: int -> bool, inCp: int -> bool, before: int, after: int, fp: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires n > 0 && c >= 0 && R >= 0 && Rp >= 0 && W >= 0 && Wp > 0
  requires R + cnt * c == T && Rp + cntp * c == T
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires cntp == S(n, (i: int) => if 0 <= i < n && inCp(i) then 1 else 0)
  requires W == S(n, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0)
  requires Wp == S(n, (i: int) => if 0 <= i < n && wp(i) > 0 && !inCp(i) then wp(i) else 0)
  requires forall i :: 0 <= i < n ==> w(i) >= 0 && wp(i) >= 0 && (w(i) > 0 <==> wp(i) > 0)
  requires forall i :: 0 < i < n ==> wp(i) == w(i)
  requires wp(0) >= w(0) > 0 && !inCp(0)
  requires forall i :: 0 <= i < n && inC(i) ==> w(i) > 0 && R * w(i) >= c * W
  requires forall i :: 0 <= i < n && w(i) > 0 && !inC(i) ==> R * w(i) <= c * W && W > 0
  requires forall i :: 0 <= i < n && inCp(i) ==> wp(i) > 0 && Rp * wp(i) >= c * Wp
  requires forall i :: 0 <= i < n && wp(i) > 0 && !inCp(i) ==> Rp * wp(i) <= c * Wp
  requires before == (if inC(0) then c else R * w(0) / W)
  requires after == Rp * wp(0) / Wp
  requires forall i :: fp(i) == (if 0 <= i < n && wp(i) > 0 then (if inCp(i) then c * Wp else Rp * wp(i)) else 0)
  requires S(n, fp) == Wp * T
  requires W > 0 && after < before
  ensures false
{
  RwFirstBelow(c, R, W, Rp, Wp, w(0), wp(0), inC(0), before, after);
  var f := (i: int) => if 0 <= i < n && w(i) > 0 then (if inC(i) then c * W else R * w(i)) else 0;
  RwShareSum(S, n, c, R, W, T, cnt, w, inC, f);
  var a := (i: int) => Wp * f(i) + 0 * f(i);
  var ap := (i: int) => W * fp(i) + 0 * fp(i);
  RwSumLin(S, n, f, f, a, Wp, 0);
  RwSumLin(S, n, fp, fp, ap, W, 0);
  RwNoDropPoints(n, c, R, W, Rp, Wp, w, wp, inC, inCp, f, fp, a, ap);
  RwSumLt(S, n, ap, a, 0);
  RwSwap(Wp, W, T);
}

lemma RwNoDropPoints(n: int, c: int, R: int, W: int, Rp: int, Wp: int, w: int -> int, wp: int -> int, inC: int -> bool, inCp: int -> bool, f: int -> int, fp: int -> int, a: int -> int, ap: int -> int)
  requires n > 0 && c >= 0 && R >= 0 && Rp >= 0 && W > 0 && Wp > 0 && Rp * W < R * Wp
  requires forall i :: 0 <= i < n ==> w(i) >= 0 && wp(i) >= 0 && (w(i) > 0 <==> wp(i) > 0)
  requires forall i :: 0 < i < n ==> wp(i) == w(i)
  requires wp(0) >= w(0) > 0 && !inCp(0)
  requires forall i :: 0 <= i < n && inC(i) ==> w(i) > 0 && R * w(i) >= c * W
  requires forall i :: 0 <= i < n && w(i) > 0 && !inC(i) ==> R * w(i) <= c * W
  requires forall i :: 0 <= i < n && inCp(i) ==> wp(i) > 0 && Rp * wp(i) >= c * Wp
  requires forall i :: 0 <= i < n && wp(i) > 0 && !inCp(i) ==> Rp * wp(i) <= c * Wp
  requires forall i :: f(i) == (if 0 <= i < n && w(i) > 0 then (if inC(i) then c * W else R * w(i)) else 0)
  requires forall i :: fp(i) == (if 0 <= i < n && wp(i) > 0 then (if inCp(i) then c * Wp else Rp * wp(i)) else 0)
  requires forall i :: a(i) == Wp * f(i) + 0 * f(i)
  requires forall i :: ap(i) == W * fp(i) + 0 * fp(i)
  requires W * (Rp * wp(0)) < Wp * (if inC(0) then c * W else R * w(0))
  ensures forall i :: 0 <= i < n ==> ap(i) <= a(i)
  ensures ap(0) < a(0)
{
  forall i | 0 <= i < n
    ensures ap(i) <= a(i)
  {
    if i == 0 {
      assert a(i) == Wp * (if inC(0) then c * W else R * w(0));
    } else if w(i) > 0 {
      RwPointAbove(c, R, W, Rp, Wp, w(i), inC(i), inCp(i));
    }
  }
}

lemma RwNoDropZero(S: (int, int -> int) -> int, n: int, T: int, c: int, R: int, W: int, cnt: int, Rp: int, Wp: int, cntp: int, w: int -> int, wp: int -> int, inC: int -> bool, inCp: int -> bool, before: int, after: int, fp: int -> int)
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires n > 0 && c >= 0 && R >= 0 && Rp >= 0 && Wp > 0
  requires R + cnt * c == T
  requires cnt == S(n, (i: int) => if 0 <= i < n && inC(i) then 1 else 0)
  requires forall i :: 0 <= i < n ==> (w(i) > 0 <==> wp(i) > 0)
  requires w(0) > 0 && !inCp(0)
  requires forall i :: 0 <= i < n && inC(i) ==> w(i) > 0
  requires forall i :: 0 <= i < n && w(i) > 0 && !inC(i) ==> W > 0
  requires forall i :: 0 <= i < n && wp(i) > 0 && !inCp(i) ==> Rp * wp(i) <= c * Wp
  requires before == (if inC(0) then c else R * w(0) / W)
  requires after == Rp * wp(0) / Wp
  requires forall i :: fp(i) == (if 0 <= i < n && wp(i) > 0 then (if inCp(i) then c * Wp else Rp * wp(i)) else 0)
  requires S(n, fp) == Wp * T
  requires W == 0 && after < before
  ensures false
{
  assert inC(0);
  RwFloorLt(Rp * wp(0), Wp, c);
  var inB := (i: int) => if 0 <= i < n && inC(i) then 1 else 0;
  var gg := (i: int) => (c * Wp) * inB(i) + 0 * inB(i);
  RwSumLin(S, n, inB, inB, gg, c * Wp, 0);
  forall i | 0 <= i < n
    ensures fp(i) <= gg(i)
  {
    if w(i) > 0 {
      assert inC(i);
    }
  }
  assert fp(0) < gg(0);
  RwSumLt(S, n, fp, gg, 0);
  RwZeroArith(c, Wp, cnt, T, R, S(n, gg));
}

lemma RwZeroArith(c: int, Wp: int, cnt: int, T: int, R: int, G: int)
  requires c >= 0 && Wp > 0 && R >= 0 && R + cnt * c == T
  requires G == (c * Wp) * cnt + 0 * cnt
  ensures G <= Wp * T
{
  RwMulLe(cnt * c, T, Wp);
  RwRot(c, Wp, cnt);
}

lemma RwMain(V: seq<int> -> int, S: (int, int -> int) -> int, total: seq<int>, projects: seq<ProjectMonth>, extra: seq<int>)
  requires forall a: seq<int> :: V(a) == Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0
  requires forall n: int, f: int -> int :: S(n, f) == Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i))
  requires settlement__money_validAmount(extra) && validMonth(total, projects) && |projects| > 0
  requires settlement__money_positiveAmount(projectWeight(projects[0]))
  requires projects[0].project !in cappedProjects(total, raised(projects, projects[0].project, extra))
  ensures settlement__money_compareAmounts(partOf(total, raised(projects, projects[0].project, extra), projects[0].project), partOf(total, projects, projects[0].project)) >= 0
{
  var n := |projects|;
  var name := projects[0].project;
  var other := raised(projects, name, extra);
  var p0 := projects[0];
  RaisedValid(total, projects, extra);
  assert |other| == n;
  forall i | 0 <= i < n
    ensures other[i].project == projects[i].project
    ensures i > 0 ==> other[i] == projects[i]
  {
    if i > 0 {
      DistinctNamesAt(total, projects, p0, 0, i);
    }
  }
  ZeroNotPositive();
  assert p0.usdMicro && p0.obligationsCreated;
  assert other[0] == p0.(reserved := settlement__money_addAmounts(p0.reserved, extra));
  WeightValid(total, projects, p0);
  RwAdd(V, p0.reserved, extra);
  RwValidNonneg(V, extra);
  RwPos(V, projectWeight(p0));
  var C := RwConfig(V, S, total, projects);
  var Cp := RwConfig(V, S, total, other);
  var c := V(capOf(total));
  var T := V(total);
  var R := V(restAfterCaps(total, capOf(total), C));
  var Rp := V(restAfterCaps(total, capOf(total), Cp));
  var W := V(totalWeight(uncappedOf(projects, C)));
  var Wp := V(totalWeight(uncappedOf(other, Cp)));
  var w := (i: int) => if 0 <= i < n then V(projectWeight(projects[i])) else 0;
  var wp := (i: int) => if 0 <= i < n then V(projectWeight(other[i])) else 0;
  var inC := (i: int) => 0 <= i < n && projects[i].project in C;
  var inCp := (i: int) => 0 <= i < n && other[i].project in Cp;
  RwSumExt(S, n, (i: int) => if 0 <= i < |projects| && projects[i].project in C then 1 else 0, (i: int) => if 0 <= i < n && inC(i) then 1 else 0);
  RwSumExt(S, n, (i: int) => if 0 <= i < |other| && other[i].project in Cp then 1 else 0, (i: int) => if 0 <= i < n && inCp(i) then 1 else 0);
  RwSumExt(S, n, (i: int) => if 0 <= i < |projects| && V(projectWeight(projects[i])) > 0 && projects[i].project !in C then V(projectWeight(projects[i])) else 0, (i: int) => if 0 <= i < n && w(i) > 0 && !inC(i) then w(i) else 0);
  RwSumExt(S, n, (i: int) => if 0 <= i < |other| && V(projectWeight(other[i])) > 0 && other[i].project !in Cp then V(projectWeight(other[i])) else 0, (i: int) => if 0 <= i < n && wp(i) > 0 && !inCp(i) then wp(i) else 0);
  assert wp(0) > 0 && !inCp(0);
  assert Wp > 0;
  var before := V(partOf(total, projects, name));
  var after := V(partOf(total, other, name));
  assert other[0].project == name;
  RwNoDrop(S, n, T, c, R, W, |C|, Rp, Wp, |Cp|, w, wp, inC, inCp, before, after);
  RwCmp(V, partOf(total, other, name), partOf(total, projects, name));
}

lemma lawRaisingWeightNeverLowersPart_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>, extra: seq<int>)
  ensures (lawRaisingWeightNeverLowersPart(period, total, projects, extra) == true)
{
  if settlement__money_validAmount(extra) {
    if |projects| == 0 || !validMonth(total, projects) || !settlement__money_positiveAmount(projectWeight(projects[0]))
      || projects[0].project in cappedProjects(total, raised(projects, projects[0].project, extra)) {
      RaisingWeightEasyCases(period, total, projects, extra);
    } else {
      var V := (a: seq<int>) => Std.Collections.Seq.FoldLeft((acc: (int, int), d: int) => (acc.0 + d * acc.1, 1000 * acc.1), (0, 1), a).0;
      var S := (n: int, f: int -> int) => Std.Collections.Seq.FoldLeft((acc: int, i: int) => acc + f(i), 0, seq(if n < 0 then 0 else n, (i: int) => i));
      RwMain(V, S, total, projects, extra);
      assert nthOr0_fees__buybackDistribution(projects, 0, ProjectMonth("", settlement__money_zero, true, true, [], [], [])) == projects[0];
    }
  }
}
