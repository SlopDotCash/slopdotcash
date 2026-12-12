// The fold compares each canonical record at its original position.
lemma observeCanonical_ensures(p: Publication, snapshot: seq<PublishedRecord>, verified: bool)
  ensures (inv(p) ==> canObserveCanonical(p, snapshot, verified) ==> alwaysUniqueVisible(observeCanonical(p, snapshot, verified)))
  ensures (inv(p) ==> canObserveCanonical(p, snapshot, verified) ==> alwaysCanonicalVisible(observeCanonical(p, snapshot, verified)))
  ensures (inv(p) ==> canObserveCanonical(p, snapshot, verified) ==> stepCanonicalObservationsOnly(p, "observeCanonical", observeCanonical(p, snapshot, verified)))
  ensures (inv(p) ==> canObserveCanonical(p, snapshot, verified) ==> stepExactHistory(p, observeCanonical(p, snapshot, verified)))
  ensures (inv(p) ==> canObserveCanonical(p, snapshot, verified) ==> stepOnlyPublicationChangesHistory(p, "observeCanonical", observeCanonical(p, snapshot, verified)))
{
  if inv(p) && canObserveCanonical(p, snapshot, verified) {
    PrefixTransitive(p.visible, p.canonical, snapshot);
    PrefixAgreesWithSlice(p.visible, p.visible);
  }
}

lemma PrefixTransitive(a: seq<PublishedRecord>, b: seq<PublishedRecord>, c: seq<PublishedRecord>)
  requires exactPrefix(a, b) && exactPrefix(b, c)
  ensures exactPrefix(a, c)
{
  PrefixAgreesWithSlice(a, b);
  PrefixAgreesWithSlice(b, c);
  PrefixAgreesWithSlice(a, c);
  assert b[..|a|] == c[..|b|][..|a|];
  assert c[..|b|][..|a|] == c[..|a|];
}

lemma PrefixAgreesWithSlice(prefix: seq<PublishedRecord>, full: seq<PublishedRecord>)
  requires |prefix| <= |full|
  ensures exactPrefix(prefix, full) == (prefix == full[..|prefix|])
{
  var f := (acc: PrefixCheck, row: PublishedRecord) => PrefixCheck((acc.offset + 1), (acc.exact && (row == nthOr0_points__publication(full, acc.offset, absentRecord))));
  if |prefix| > 0 {
    var smaller := prefix[..|prefix|-1];
    var last := prefix[|prefix|-1];
    assert prefix == smaller + [last];
    PrefixAgreesWithSlice(smaller, full);
    PrefixFoldLength(smaller, full);
    ProofLib.FoldLeftAppend(f, PrefixCheck(0, true), smaller, last);
    assert nthOr0_points__publication(full, |smaller|, absentRecord) == full[|smaller|];
    assert full[..|prefix|] == full[..|smaller|] + [full[|smaller|]];
  }
}

lemma PrefixFoldLength(prefix: seq<PublishedRecord>, full: seq<PublishedRecord>)
  ensures Std.Collections.Seq.FoldLeft((acc: PrefixCheck, row: PublishedRecord) => PrefixCheck((acc.offset + 1), (acc.exact && (row == nthOr0_points__publication(full, acc.offset, absentRecord)))), PrefixCheck(0, true), prefix).offset == |prefix|
{
  var f := (acc: PrefixCheck, row: PublishedRecord) => PrefixCheck((acc.offset + 1), (acc.exact && (row == nthOr0_points__publication(full, acc.offset, absentRecord))));
  if |prefix| > 0 {
    var smaller := prefix[..|prefix|-1];
    var last := prefix[|prefix|-1];
    assert prefix == smaller + [last];
    PrefixFoldLength(smaller, full);
    ProofLib.FoldLeftAppend(f, PrefixCheck(0, true), smaller, last);
  }
}

lemma stage_ensures(p: Publication, candidate: seq<PublishedRecord>, censusPhase: points__census_CensusPhase, historicalHold: bool)
  ensures (inv(p) ==> canStage(p, censusPhase, historicalHold) ==> alwaysUniqueVisible(stage(p, candidate, censusPhase, historicalHold)))
  ensures (inv(p) ==> canStage(p, censusPhase, historicalHold) ==> alwaysCanonicalVisible(stage(p, candidate, censusPhase, historicalHold)))
  ensures (inv(p) ==> canStage(p, censusPhase, historicalHold) ==> stepCanonicalObservationsOnly(p, "stage", stage(p, candidate, censusPhase, historicalHold)))
  ensures (inv(p) ==> canStage(p, censusPhase, historicalHold) ==> stepExactHistory(p, stage(p, candidate, censusPhase, historicalHold)))
  ensures (inv(p) ==> canStage(p, censusPhase, historicalHold) ==> stepOnlyPublicationChangesHistory(p, "stage", stage(p, candidate, censusPhase, historicalHold)))
{
  if inv(p) && canStage(p, censusPhase, historicalHold) {
    PrefixAgreesWithSlice(p.visible, p.visible);
  }
}

lemma reject_ensures(p: Publication)
  ensures (inv(p) ==> canReject(p) ==> alwaysUniqueVisible(reject(p)))
  ensures (inv(p) ==> canReject(p) ==> alwaysCanonicalVisible(reject(p)))
  ensures (inv(p) ==> canReject(p) ==> stepCanonicalObservationsOnly(p, "reject", reject(p)))
  ensures (inv(p) ==> canReject(p) ==> stepExactHistory(p, reject(p)))
  ensures (inv(p) ==> canReject(p) ==> stepOnlyPublicationChangesHistory(p, "reject", reject(p)))
{
  if inv(p) && canReject(p) {
    PrefixAgreesWithSlice(p.visible, p.visible);
  }
}

lemma interrupt_ensures(p: Publication)
  ensures (inv(p) ==> canInterrupt(p) ==> alwaysUniqueVisible(interrupt(p)))
  ensures (inv(p) ==> canInterrupt(p) ==> alwaysCanonicalVisible(interrupt(p)))
  ensures (inv(p) ==> canInterrupt(p) ==> stepCanonicalObservationsOnly(p, "interrupt", interrupt(p)))
  ensures (inv(p) ==> canInterrupt(p) ==> stepExactHistory(p, interrupt(p)))
  ensures (inv(p) ==> canInterrupt(p) ==> stepOnlyPublicationChangesHistory(p, "interrupt", interrupt(p)))
{
  if inv(p) && canInterrupt(p) {
    PrefixAgreesWithSlice(p.visible, p.visible);
  }
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  PrefixAgreesWithSlice(initial.visible, initial.canonical);
  var only := initial.visible;
  var good := (other: PublishedRecord) => (other.id == firstRecord.id);
  reveal ProofLib.Filter();
  reveal Std.Collections.Seq.Filter();
  ProofLib.FilterAppend(good, [], firstRecord);
  ProofLib.FilterNil(good, []);
  assert |Std.Collections.Seq.Filter(good, only)| == 1;
  assert forall row :: row in only ==> row == firstRecord;
  assert uniqueRecords(initial.visible);
}

lemma lawNoEndIsAfterCollectedThrough_ensures(coverageEnds: seq<int>)
  ensures (lawNoEndIsAfterCollectedThrough(coverageEnds) == true)
{
  ProofLib.FoldLeftMax((newest: int, end: int) => (if (end > newest) then end else newest), 0, coverageEnds);
  EveryEndAtMostCollectedThrough(coverageEnds, true, coverageEnds);
}

lemma lawRepublishKeepsCollectedThrough_ensures(coverageEnds: seq<int>)
  ensures (lawRepublishKeepsCollectedThrough(coverageEnds) == true)
{
  ProofLib.FoldLeftMax((newest: int, end: int) => (if (end > newest) then end else newest), 0, coverageEnds);
  NewestOverConcat(0, coverageEnds, coverageEnds);
  NewestStaysAboveEvery(collectedThrough(coverageEnds), coverageEnds);
}

lemma lawNewerCollectionMovesCollectedThrough_ensures(coverageEnds: seq<int>, end: int)
  ensures (lawNewerCollectionMovesCollectedThrough(coverageEnds, end) == true)
{
  ProofLib.FoldLeftAppend((newest: int, end: int) => (if (end > newest) then end else newest), 0, coverageEnds, end);
}

lemma EveryEndAtMostCollectedThrough(coverageEnds: seq<int>, held: bool, rest: seq<int>)
  requires held
  requires forall i :: 0 <= i < |rest| ==> rest[i] <= collectedThrough(coverageEnds)
  ensures Std.Collections.Seq.FoldLeft((before: bool, end: int) => (before && (end <= collectedThrough(coverageEnds))), held, rest)
  decreases |rest|
{
  if |rest| > 0 {
    EveryEndAtMostCollectedThrough(coverageEnds, held && rest[0] <= collectedThrough(coverageEnds), rest[1..]);
  }
}

lemma NewestOverConcat(start: int, xs: seq<int>, ys: seq<int>)
  ensures Std.Collections.Seq.FoldLeft((newest: int, end: int) => (if (end > newest) then end else newest), start, xs + ys)
    == Std.Collections.Seq.FoldLeft((newest: int, end: int) => (if (end > newest) then end else newest), Std.Collections.Seq.FoldLeft((newest: int, end: int) => (if (end > newest) then end else newest), start, xs), ys)
  decreases |xs|
{
  if |xs| > 0 {
    assert (xs + ys)[1..] == xs[1..] + ys;
    NewestOverConcat(if (xs[0] > start) then xs[0] else start, xs[1..], ys);
  } else {
    assert xs + ys == ys;
  }
}

lemma NewestStaysAboveEvery(start: int, xs: seq<int>)
  requires forall i :: 0 <= i < |xs| ==> xs[i] <= start
  ensures Std.Collections.Seq.FoldLeft((newest: int, end: int) => (if (end > newest) then end else newest), start, xs) == start
  decreases |xs|
{
  if |xs| > 0 {
    NewestStaysAboveEvery(start, xs[1..]);
  }
}
