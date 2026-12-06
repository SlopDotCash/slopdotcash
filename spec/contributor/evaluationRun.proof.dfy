// spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"; spec/contributor/evaluationRun.md, "The server accepts the evaluation run before any branch, and a refused PR is closed"
lemma createRun_ensures(s: EvaluationRuns, serverRun: string, project: int, evaluation: bool, saved: backend__closureConsent_SavedConsent, revision: int)
  ensures (inv(s) ==> canCreateRun(s, serverRun, project, evaluation, saved, revision) ==> alwaysEvaluationRunsWereAccepted(createRun(s, serverRun, project, evaluation, saved, revision)))
  ensures (inv(s) ==> canCreateRun(s, serverRun, project, evaluation, saved, revision) ==> alwaysOneMarkPerRun(createRun(s, serverRun, project, evaluation, saved, revision)))
  ensures (inv(s) ==> canCreateRun(s, serverRun, project, evaluation, saved, revision) ==> stepMarksAreAppendOnly(s, createRun(s, serverRun, project, evaluation, saved, revision)))
  ensures (inv(s) ==> canCreateRun(s, serverRun, project, evaluation, saved, revision) ==> stepRefusalRecordsNothing(s, createRun(s, serverRun, project, evaluation, saved, revision)))
{
  if inv(s) && canCreateRun(s, serverRun, project, evaluation, saved, revision) {
    var after := createRun(s, serverRun, project, evaluation, saved, revision);
    RecordedAsBridge(s, serverRun);
    if |recordedAs(s, serverRun)| == 0 && !(evaluation && !(backend__evaluationOptIn_acceptsEvaluation(saved))) {
      var added := MarkedRun(serverRun, project, evaluation, revision, saved);
      assert after.runs == s.runs + [added];
      forall m | m in after.runs
        ensures |recordedAs(after, m.serverRun)| == 1
      {
        var p := (r: MarkedRun) => (r.serverRun == m.serverRun);
        RecordedAsBridge(after, m.serverRun);
        RecordedAsBridge(s, m.serverRun);
        ProofLib.FilterAppend(p, s.runs, added);
        if m in s.runs {
          ProofLib.FilterMember((r: MarkedRun) => (r.serverRun == serverRun), s.runs, m);
          assert m.serverRun != serverRun;
          assert |recordedAs(s, m.serverRun)| == 1;
        } else {
          assert m == added;
          assert |ProofLib.Filter(p, s.runs)| == 0;
        }
      }
    } else {
      assert after.runs == s.runs;
      forall m | m in after.runs
        ensures |recordedAs(after, m.serverRun)| == 1
      {
        RecordedAsBridge(after, m.serverRun);
        RecordedAsBridge(s, m.serverRun);
      }
    }
  }
}

lemma lawRefusedCreationOpensNothing_ensures(s: EvaluationRuns, serverRun: string, project: int, saved: backend__closureConsent_SavedConsent, revision: int)
  ensures (lawRefusedCreationOpensNothing(s, serverRun, project, saved, revision) == true)
{
  if |recordedAs(s, serverRun)| == 0 && !(backend__evaluationOptIn_acceptsEvaluation(saved)) {
    var after := createRun(s, serverRun, project, true, saved, revision);
    assert after.runs == s.runs;
    RecordedAsBridge(s, serverRun);
    forall m | m in s.runs
      ensures m.serverRun != serverRun
    {
      ProofLib.FilterMember((r: MarkedRun) => (r.serverRun == serverRun), s.runs, m);
    }
  }
}

lemma RecordedAsBridge(s: EvaluationRuns, serverRun: string)
  ensures recordedAs(s, serverRun) == ProofLib.Filter((r: MarkedRun) => (r.serverRun == serverRun), s.runs)
{
}
