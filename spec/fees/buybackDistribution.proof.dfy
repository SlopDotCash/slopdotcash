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
  if settlement__money_positiveAmount(projectWeight(p)) && p.project !in ca {
    var rest := restAfterCaps(total, cap, ca);
    var w := projectWeight(p);
    CapValid(total);
    RestValid(total, cap, ca);
    WeightValid(total, projects, p);
    settlement__money_lawMultiplyValid_ensures(rest, w);
    DivisorCongruence(settlement__money_multiplyAmounts(rest, w), totalWeight(uncappedOf(other, cb)), totalWeight(uncappedOf(projects, ca)));
    assert projectParts(total, other)[j].amount == settlement__money_divideAmounts(settlement__money_multiplyAmounts(restAfterCaps(total, cap, cb), w), totalWeight(uncappedOf(other, cb))).quotient;
  }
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
  assert other == o1 + [last];
  ProofLib.FoldLeftAppend(cat, [], o1, last);
  var x := Std.Collections.Seq.FoldLeft(cat, [], o1);
  calc {
    Std.Collections.Seq.FoldLeft(cat, [], other);
    { assert other == o1 + [last]; }
    Std.Collections.Seq.FoldLeft(cat, [], o1 + [last]);
    cat(x, last);
    x + last;
  }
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
