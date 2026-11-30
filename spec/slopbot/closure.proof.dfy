lemma lawUiWithoutVideoIsAFinding_ensures(types: seq<ChangeType>, supplied: seq<EvidenceField>, guideScreenshots: bool)
  ensures (lawUiWithoutVideoIsAFinding(types, supplied, guideScreenshots) == true)
{
  if (typed0_slopbot__closure(ChangeType.Ui) in types) && !(typed1_slopbot__closure(EvidenceField.UiVideo) in supplied) {
    reveal Std.Collections.Seq.Filter();
    assert typed1_slopbot__closure(EvidenceField.UiVideo) in requiredEvidence(types, guideScreenshots);
  }
}

lemma UnlistedFoldKeepsStart(category: slopbot__categories_Category, start: CategoryMode, xs: seq<CategoryOverride>)
  requires forall o :: o in xs ==> o.categoryKey != categoryKeyOf(category)
  ensures Std.Collections.Seq.FoldLeft((mode: CategoryMode, o: CategoryOverride) => (if (o.categoryKey == categoryKeyOf(category)) then modeNamed(o.modeName) else mode), start, xs) == start
  decreases |xs|
{
  if |xs| > 0 {
    assert forall o :: o in xs[1..] ==> o in xs;
    UnlistedFoldKeepsStart(category, start, xs[1..]);
  }
}

lemma lawUnlistedCategoryKeepsDefault_ensures(sampleFile: RepositoryFile, category: slopbot__categories_Category)
  ensures (lawUnlistedCategoryKeepsDefault(sampleFile, category) == true)
{
  if !(exists o :: o in sampleFile.overrides && (o.categoryKey == categoryKeyOf(category))) {
    UnlistedFoldKeepsStart(category, defaultMode(category), sampleFile.overrides);
  }
}
