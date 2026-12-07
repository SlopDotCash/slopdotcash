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

lemma lawAmountsWhole_ensures(period: int, total: seq<int>, projects: seq<ProjectMonth>)
  ensures (lawAmountsWhole(period, total, projects) == true)
{
  if settlement__money_validAmount(total) {
    var d := distribute(period, total, projects);
    EntriesValid(period, total, projects);
    SharesValid(period, total, projects);
    EntriesTotalValid(d.entries);
    settlement__money_lawSubtractionValid_ensures(total, entriesTotal(d.entries));
    assert d.carry == settlement__money_subtractAmounts(total, entriesTotal(d.entries));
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
  QuarterBounds(part, maintainers);
  assert settlement__money_validAmount(toMaintainers);
  settlement__money_lawSubtractionValid_ensures(part, toMaintainers);
  var rest := settlement__money_subtractAmounts(part, toMaintainers);
  forall s | s in toContributors
    ensures settlement__money_validAmount(s.amount)
  {
    ShareOrigin(rest, contributors, s);
  }
  forall s | s in maintainerShares
    ensures settlement__money_validAmount(s.amount)
  {
    ShareOrigin(toMaintainers, maintainers, s);
  }
  EntriesOfTotal(toContributors, Contributor, p.project);
  EntriesOfTotal(maintainerShares, Maintainer, p.project);
  var fE := (sum: seq<int>, e: Entry) => settlement__money_addAmounts(sum, e.amount);
  FoldConcatValue(fE, (e: Entry) => e.amount, ec, em);
  var etc := entriesTotal(ec);
  var etm := entriesTotal(em);
  var a := settlement__allocation_allocatedTotal(toContributors);
  var b := settlement__allocation_allocatedTotal(maintainerShares);
  FoldAddValid((sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount), (share: settlement__allocation_Share) => share.amount, settlement__money_zero, toContributors);
  FoldAddValid((sum: seq<int>, share: settlement__allocation_Share) => settlement__money_addAmounts(sum, share.amount), (share: settlement__allocation_Share) => share.amount, settlement__money_zero, maintainerShares);
  var fm := (e: Entry) => ((e.project == project) && e.role.Maintainer?);
  FilterConcat(fm, ec, em);
  FilterEmpty(fm, ec);
  FilterAll(fm, em);
  assert ProofLib.Filter(fm, es) == em;
  if settlement__money_positiveAmount(toMaintainers) {
    assert settlement__allocation_validWeights(maintainers);
    settlement__allocation_lawAllocationConserves_ensures(toMaintainers, maintainers);
  } else {
    NotPositiveIsZero(toMaintainers);
    EqSym(toMaintainers, settlement__money_zero);
    assert b == settlement__money_zero;
  }
  assert settlement__money_equalAmounts(b, toMaintainers);
  EqTrans(etm, b, toMaintainers);
  settlement__money_lawMultiplyCongruence_ensures(etm, toMaintainers, settlement__money_smallAmount(settlement__money_basisPointsScale));
  if placed {
    EqLe(settlement__money_multiplyAmounts(etm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(toMaintainers, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints)));
    settlement__allocation_lawAllocationConserves_ensures(rest, contributors);
    EqTrans(etc, a, rest);
    settlement__money_lawAddCongruence_ensures(etc, rest, etm);
    settlement__money_lawAddCongruence_ensures(etm, toMaintainers, rest);
    settlement__money_lawAdditionValid_ensures(rest, etm);
    EqTrans(settlement__money_addAmounts(etc, etm), settlement__money_addAmounts(rest, etm), settlement__money_addAmounts(rest, toMaintainers));
    settlement__money_lawNumericOrderTotal_ensures(toMaintainers, part);
    settlement__money_lawSubtractionReconstructs_ensures(part, toMaintainers);
    EqTrans(settlement__money_addAmounts(etc, etm), settlement__money_addAmounts(rest, toMaintainers), part);
    EqTrans(entriesTotal(es), settlement__money_addAmounts(etc, etm), part);
  } else {
    ScaledZeroBelow(part, toMaintainers);
    EqLe(settlement__money_multiplyAmounts(etm, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(toMaintainers, settlement__money_smallAmount(settlement__money_basisPointsScale)), settlement__money_multiplyAmounts(part, settlement__money_smallAmount(maintainerBasisPoints)));
    assert a == settlement__money_zero;
    EqTrans(etc, a, settlement__money_zero);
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
  forall i, j | 0 <= i < j < |after|
    ensures after[i] != after[j]
  {
    if j >= |capped| && i < |capped| {
      assert after[j] == s_map[j - |capped|].project;
    } else if i >= |capped| {
      assert after[i] == s_map[i - |capped|].project && after[j] == s_map[j - |capped|].project;
    }
  }
  forall n | n in after
    ensures exists q :: q in projects && q.project == n && settlement__money_positiveAmount(projectWeight(q))
  {
    if n !in capped {
      var k :| 0 <= k < |names| && names[k] == n;
      assert s_map[k].project == n;
    }
  }
  if |s_map| == 0 {
    assert names == [];
    assert after == capped;
  } else {
    assert |after| > |capped|;
    assert after[|capped|] == s_map[0].project;
    assert after[|capped|] in after;
  }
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
