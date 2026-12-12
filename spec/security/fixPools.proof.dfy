// spec/security/fixPools.md, "Privacy, budget conservation, slot integrity and permanence hold in every reachable state"
lemma ZeroValid()
  ensures settlement__money_validAmount(settlement__money_zero)
  ensures settlement__money_equalAmounts(settlement__money_zero, settlement__money_addAmounts(settlement__money_zero, settlement__money_zero))
{
  assert |settlement__money_zero| == 1 && settlement__money_zero[0] == 0;
  settlement__money_lawZeroIdentity_ensures(settlement__money_zero);
  settlement__money_lawEqualSymmetric_ensures(settlement__money_addAmounts(settlement__money_zero, settlement__money_zero), settlement__money_zero);
}

lemma ReservedValid(mode: FeeMode, award: seq<int>)
  requires validAwardForMode(mode, award)
  ensures settlement__money_validAmount(reservedForAward(mode, award))
{
  if mode.SponsorOnTop15? {
    settlement__money_lawFullSponsoredConservation_ensures(award);
  }
}

lemma AddZeroLeft(x: seq<int>)
  requires settlement__money_validAmount(x)
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(settlement__money_zero, x), x)
  ensures settlement__money_equalAmounts(x, settlement__money_addAmounts(settlement__money_zero, x))
{
  settlement__money_lawAddCommutative_ensures(settlement__money_zero, x);
  settlement__money_lawZeroIdentity_ensures(x);
  settlement__money_lawEqualSymmetric_ensures(settlement__money_addAmounts(settlement__money_zero, x), x);
}

lemma AddToEmptyFirst(acc: seq<int>, other: seq<int>, award: seq<int>)
  requires settlement__money_validAmount(acc)
  requires settlement__money_validAmount(other)
  requires settlement__money_validAmount(award)
  requires settlement__money_equalAmounts(acc, settlement__money_addAmounts(settlement__money_zero, other))
  ensures settlement__money_validAmount(settlement__money_addAmounts(acc, award))
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(acc, award), settlement__money_addAmounts(award, other))
{
  settlement__money_lawAdditionValid_ensures(acc, award);
  AddZeroLeft(other);
  settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(settlement__money_zero, other), other, acc);
  settlement__money_lawAddCongruence_ensures(acc, other, award);
  settlement__money_lawAddCommutative_ensures(other, award);
}

lemma AddToEmptySecond(acc: seq<int>, other: seq<int>, award: seq<int>)
  requires settlement__money_validAmount(acc)
  requires settlement__money_validAmount(other)
  requires settlement__money_validAmount(award)
  requires settlement__money_equalAmounts(acc, settlement__money_addAmounts(other, settlement__money_zero))
  ensures settlement__money_validAmount(settlement__money_addAmounts(acc, award))
  ensures settlement__money_equalAmounts(settlement__money_addAmounts(acc, award), settlement__money_addAmounts(other, award))
{
  settlement__money_lawAdditionValid_ensures(acc, award);
  settlement__money_lawZeroIdentity_ensures(other);
  settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(other, settlement__money_zero), other, acc);
  settlement__money_lawAddCongruence_ensures(acc, other, award);
}

lemma SubtractFromFirst(acc: seq<int>, award: seq<int>, gross: seq<int>, other: seq<int>)
  requires settlement__money_validAmount(acc)
  requires settlement__money_validAmount(award)
  requires settlement__money_validAmount(gross)
  requires settlement__money_validAmount(other)
  requires settlement__money_equalAmounts(gross, award)
  requires settlement__money_compareAmounts(acc, gross) >= 0
  requires settlement__money_equalAmounts(acc, settlement__money_addAmounts(award, other))
  ensures settlement__money_validAmount(settlement__money_subtractAmounts(acc, gross))
  ensures settlement__money_equalAmounts(settlement__money_subtractAmounts(acc, gross), settlement__money_addAmounts(settlement__money_zero, other))
{
  var diff := settlement__money_subtractAmounts(acc, gross);
  settlement__money_lawSubtractionValid_ensures(acc, gross);
  settlement__money_lawSubtractionReconstructs_ensures(acc, gross);
  settlement__money_lawAddCongruence_ensures(gross, award, diff);
  settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(diff, gross), settlement__money_addAmounts(diff, award), acc);
  settlement__money_lawEqualSymmetric_ensures(acc, settlement__money_addAmounts(diff, award));
  settlement__money_lawEqualSubstitution_ensures(acc, settlement__money_addAmounts(award, other), settlement__money_addAmounts(diff, award));
  settlement__money_lawAddCommutative_ensures(award, other);
  settlement__money_lawAddOrder_ensures(diff, other, award);
  AddZeroLeft(other);
  settlement__money_lawEqualSubstitution_ensures(other, settlement__money_addAmounts(settlement__money_zero, other), diff);
}

lemma SubtractFromSecond(acc: seq<int>, other: seq<int>, award: seq<int>, gross: seq<int>)
  requires settlement__money_validAmount(acc)
  requires settlement__money_validAmount(other)
  requires settlement__money_validAmount(award)
  requires settlement__money_validAmount(gross)
  requires settlement__money_equalAmounts(gross, award)
  requires settlement__money_compareAmounts(acc, gross) >= 0
  requires settlement__money_equalAmounts(acc, settlement__money_addAmounts(other, award))
  ensures settlement__money_validAmount(settlement__money_subtractAmounts(acc, gross))
  ensures settlement__money_equalAmounts(settlement__money_subtractAmounts(acc, gross), settlement__money_addAmounts(other, settlement__money_zero))
{
  var diff := settlement__money_subtractAmounts(acc, gross);
  settlement__money_lawSubtractionValid_ensures(acc, gross);
  settlement__money_lawSubtractionReconstructs_ensures(acc, gross);
  settlement__money_lawAddCongruence_ensures(gross, award, diff);
  settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(diff, gross), settlement__money_addAmounts(diff, award), acc);
  settlement__money_lawEqualSymmetric_ensures(acc, settlement__money_addAmounts(diff, award));
  settlement__money_lawEqualSubstitution_ensures(acc, settlement__money_addAmounts(other, award), settlement__money_addAmounts(diff, award));
  settlement__money_lawAddOrder_ensures(diff, other, award);
  settlement__money_lawZeroIdentity_ensures(other);
  settlement__money_lawEqualSymmetric_ensures(settlement__money_addAmounts(other, settlement__money_zero), other);
  settlement__money_lawEqualSubstitution_ensures(other, settlement__money_addAmounts(other, settlement__money_zero), diff);
}

lemma UnchangedTotals(p: FixProgramme, after: FixProgramme)
  requires alwaysBudgetConserved(p)
  requires after.kind == p.kind
  requires after.feeMode == p.feeMode
  requires after.poolBudget == p.poolBudget
  requires after.defaultAward == p.defaultAward
  requires after.monthlyBudget == p.monthlyBudget
  requires after.monthlyPrice == p.monthlyPrice
  requires after.committed == p.committed
  requires after.openReserved == p.openReserved
  requires after.monthSpend == p.monthSpend
  requires after.activeMonth == p.activeMonth
  requires after.monthsRecorded == p.monthsRecorded
  requires slotCommitted(after.first) == slotCommitted(p.first)
  requires slotCommitted(after.second) == slotCommitted(p.second)
  requires slotOpenReserved(after.feeMode, after.first) == slotOpenReserved(p.feeMode, p.first)
  requires slotOpenReserved(after.feeMode, after.second) == slotOpenReserved(p.feeMode, p.second)
  requires slotMonthCommitted(after.first, after.activeMonth) == slotMonthCommitted(p.first, p.activeMonth)
  requires slotMonthCommitted(after.second, after.activeMonth) == slotMonthCommitted(p.second, p.activeMonth)
  ensures alwaysBudgetConserved(after)
{
  assert totalCommitted(after) == totalCommitted(p);
  assert totalOpenReserved(after) == totalOpenReserved(p);
  assert activeMonthCommitted(after) == activeMonthCommitted(p);
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  ZeroValid();
  settlement__money_lawZeroOrder_ensures(settlement__money_zero);
}

lemma recordEarlierProgramme_ensures(p: FixProgramme, by_: int)
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysFeeModeMatchesPolicy(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysFundsObserved(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysFindingPrivateUntilFixShips(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysSlotsValid(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysBudgetConserved(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> alwaysPublishedTermsValid(recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> stepFeeModeFixed(p, "recordEarlierProgramme", recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> stepNoRemovalAndImmutableTerms(p, recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> stepAcceptedFixesPermanent(p, recordEarlierProgramme(p, by_)))
  ensures (inv(p) ==> canRecordEarlierProgramme(p, by_) ==> stepDisclosureNeedsShippedFix(p, recordEarlierProgramme(p, by_)))
{
  if inv(p) && canRecordEarlierProgramme(p, by_) {
    var after := recordEarlierProgramme(p, by_);
    assert p.first.stage.SlotEmpty? && p.second.stage.SlotEmpty?;
    assert totalOpenReserved(after) == totalOpenReserved(p);
    assert totalCommitted(after) == totalCommitted(p);
    assert activeMonthCommitted(after) == activeMonthCommitted(p);
  }
}

lemma configure_ensures(p: FixProgramme, by_: int, project: string, kind: ProgrammeKind, feeMode: FeeMode, asset: string, poolBudget: seq<int>, defaultAward: seq<int>, monthlyBudget: seq<int>, monthlyPrice: seq<int>)
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysFeeModeMatchesPolicy(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysFundsObserved(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysFindingPrivateUntilFixShips(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysSlotsValid(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysBudgetConserved(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> alwaysPublishedTermsValid(configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> stepFeeModeFixed(p, "configure", configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> stepNoRemovalAndImmutableTerms(p, configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> stepAcceptedFixesPermanent(p, configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
  ensures (inv(p) ==> canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) ==> stepDisclosureNeedsShippedFix(p, configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice)))
{
  if inv(p) && canConfigure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice) {
    ZeroValid();
    var after := configure(p, by_, project, kind, feeMode, asset, poolBudget, defaultAward, monthlyBudget, monthlyPrice);
    assert p.first.stage.SlotEmpty? && p.second.stage.SlotEmpty?;
    assert totalCommitted(after) == totalCommitted(p) == settlement__money_addAmounts(settlement__money_zero, settlement__money_zero);
    assert totalOpenReserved(after) == totalOpenReserved(p) == settlement__money_addAmounts(settlement__money_zero, settlement__money_zero);
    assert activeMonthCommitted(after) == activeMonthCommitted(p) == settlement__money_addAmounts(settlement__money_zero, settlement__money_zero);
    settlement__money_lawEqualSymmetric_ensures(settlement__money_zero, settlement__money_addAmounts(settlement__money_zero, settlement__money_zero));
    settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(settlement__money_zero, settlement__money_zero), settlement__money_zero, p.committed);
    if p.kind.ContinuousMonthly? {
      settlement__money_lawEqualSubstitution_ensures(settlement__money_addAmounts(settlement__money_zero, settlement__money_zero), settlement__money_zero, p.monthSpend);
    }
    assert settlement__money_equalAmounts(p.monthSpend, settlement__money_zero);
    settlement__money_lawEqualSubstitution_ensures(settlement__money_zero, settlement__money_addAmounts(settlement__money_zero, settlement__money_zero), p.monthSpend);
    if kind.FixPool? {
      settlement__money_lawZeroOrder_ensures(poolBudget);
      settlement__money_lawEqualOrder_ensures(p.committed, settlement__money_zero, poolBudget);
    } else {
      settlement__money_lawZeroOrder_ensures(monthlyBudget);
      settlement__money_lawEqualOrder_ensures(p.monthSpend, settlement__money_zero, monthlyBudget);
    }
  }
}

lemma openMonth_ensures(p: FixProgramme, by_: int, month: int)
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysFeeModeMatchesPolicy(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysFundsObserved(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysFindingPrivateUntilFixShips(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysSlotsValid(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysBudgetConserved(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> alwaysPublishedTermsValid(openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> stepFeeModeFixed(p, "openMonth", openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> stepNoRemovalAndImmutableTerms(p, openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> stepAcceptedFixesPermanent(p, openMonth(p, by_, month)))
  ensures (inv(p) ==> canOpenMonth(p, by_, month) ==> stepDisclosureNeedsShippedFix(p, openMonth(p, by_, month)))
{
  if inv(p) && canOpenMonth(p, by_, month) {
    ZeroValid();
    settlement__money_lawZeroOrder_ensures(p.monthlyBudget);
    var after := openMonth(p, by_, month);
    assert slotMonthCommitted(after.first, after.activeMonth) == settlement__money_zero;
    assert slotMonthCommitted(after.second, after.activeMonth) == settlement__money_zero;
    assert activeMonthCommitted(after) == settlement__money_addAmounts(settlement__money_zero, settlement__money_zero);
    forall m | m in after.monthsRecorded
      ensures 0 < m <= after.activeMonth
    {
      assert m in p.monthsRecorded || m == month;
    }
  }
}

lemma registerVulnerability_ensures(p: FixProgramme, by_: int, slotId: int, finding: string, findingDigest: int, award: seq<int>)
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysFeeModeMatchesPolicy(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysFundsObserved(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysFindingPrivateUntilFixShips(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysSlotsValid(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysBudgetConserved(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> alwaysPublishedTermsValid(registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> stepFeeModeFixed(p, "registerVulnerability", registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> stepNoRemovalAndImmutableTerms(p, registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> stepAcceptedFixesPermanent(p, registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
  ensures (inv(p) ==> canRegisterVulnerability(p, by_, slotId, findingDigest, award) ==> stepDisclosureNeedsShippedFix(p, registerVulnerability(p, by_, slotId, finding, findingDigest, award)))
{
  if inv(p) && canRegisterVulnerability(p, by_, slotId, findingDigest, award) {
    var after := registerVulnerability(p, by_, slotId, finding, findingDigest, award);
    UnchangedTotals(p, after);
  }
}

lemma submitFix_ensures(p: FixProgramme, by_: int, slotId: int, patchDigest: int)
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysFeeModeMatchesPolicy(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysFundsObserved(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysFindingPrivateUntilFixShips(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysSlotsValid(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysBudgetConserved(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> alwaysPublishedTermsValid(submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> stepFeeModeFixed(p, "submitFix", submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> stepNoRemovalAndImmutableTerms(p, submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> stepAcceptedFixesPermanent(p, submitFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canSubmitFix(p, by_, slotId, patchDigest) ==> stepDisclosureNeedsShippedFix(p, submitFix(p, by_, slotId, patchDigest)))
{
  if inv(p) && canSubmitFix(p, by_, slotId, patchDigest) {
    var after := submitFix(p, by_, slotId, patchDigest);
    UnchangedTotals(p, after);
  }
}

lemma rejectFix_ensures(p: FixProgramme, by_: int, slotId: int)
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysFeeModeMatchesPolicy(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysFundsObserved(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysFindingPrivateUntilFixShips(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysSlotsValid(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysBudgetConserved(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> alwaysPublishedTermsValid(rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> stepFeeModeFixed(p, "rejectFix", rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> stepNoRemovalAndImmutableTerms(p, rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> stepAcceptedFixesPermanent(p, rejectFix(p, by_, slotId)))
  ensures (inv(p) ==> canRejectFix(p, by_, slotId) ==> stepDisclosureNeedsShippedFix(p, rejectFix(p, by_, slotId)))
{
  if inv(p) && canRejectFix(p, by_, slotId) {
    var after := rejectFix(p, by_, slotId);
    UnchangedTotals(p, after);
  }
}

lemma acceptFix_ensures(p: FixProgramme, by_: int, slotId: int, patchDigest: int)
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysFeeModeMatchesPolicy(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysFundsObserved(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysFindingPrivateUntilFixShips(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysSlotsValid(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysBudgetConserved(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> alwaysPublishedTermsValid(acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> stepFeeModeFixed(p, "acceptFix", acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> stepNoRemovalAndImmutableTerms(p, acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> stepAcceptedFixesPermanent(p, acceptFix(p, by_, slotId, patchDigest)))
  ensures (inv(p) ==> canAcceptFix(p, by_, slotId, patchDigest) ==> stepDisclosureNeedsShippedFix(p, acceptFix(p, by_, slotId, patchDigest)))
{
  if inv(p) && canAcceptFix(p, by_, slotId, patchDigest) {
    ZeroValid();
    var after := acceptFix(p, by_, slotId, patchDigest);
    if slotId == 1 {
      ReservedValid(p.feeMode, p.first.fixedAward);
      if (p.second.stage.FixAccepted? || p.second.stage.FixShipped?) && p.second.settledReceipt == 0 {
        ReservedValid(p.feeMode, p.second.fixedAward);
      }
      assert slotCommitted(p.first) == settlement__money_zero;
      assert slotOpenReserved(p.feeMode, p.first) == settlement__money_zero;
      assert slotCommitted(after.first) == p.first.fixedAward && slotCommitted(after.second) == slotCommitted(p.second);
      assert slotOpenReserved(after.feeMode, after.first) == reservedForAward(p.feeMode, p.first.fixedAward)
        && slotOpenReserved(after.feeMode, after.second) == slotOpenReserved(p.feeMode, p.second);
      AddToEmptyFirst(p.committed, slotCommitted(p.second), p.first.fixedAward);
      AddToEmptyFirst(p.openReserved, slotOpenReserved(p.feeMode, p.second), reservedForAward(p.feeMode, p.first.fixedAward));
      if p.kind.ContinuousMonthly? {
        assert slotMonthCommitted(p.first, p.activeMonth) == settlement__money_zero;
        assert slotMonthCommitted(after.first, after.activeMonth) == p.first.fixedAward;
        assert slotMonthCommitted(after.second, after.activeMonth) == slotMonthCommitted(p.second, p.activeMonth);
        AddToEmptyFirst(p.monthSpend, slotMonthCommitted(p.second, p.activeMonth), p.first.fixedAward);
      }
    } else {
      ReservedValid(p.feeMode, p.second.fixedAward);
      if (p.first.stage.FixAccepted? || p.first.stage.FixShipped?) && p.first.settledReceipt == 0 {
        ReservedValid(p.feeMode, p.first.fixedAward);
      }
      assert slotCommitted(p.second) == settlement__money_zero;
      assert slotOpenReserved(p.feeMode, p.second) == settlement__money_zero;
      assert slotCommitted(after.second) == p.second.fixedAward && slotCommitted(after.first) == slotCommitted(p.first);
      assert slotOpenReserved(after.feeMode, after.second) == reservedForAward(p.feeMode, p.second.fixedAward)
        && slotOpenReserved(after.feeMode, after.first) == slotOpenReserved(p.feeMode, p.first);
      AddToEmptySecond(p.committed, slotCommitted(p.first), p.second.fixedAward);
      AddToEmptySecond(p.openReserved, slotOpenReserved(p.feeMode, p.first), reservedForAward(p.feeMode, p.second.fixedAward));
      if p.kind.ContinuousMonthly? {
        assert slotMonthCommitted(p.second, p.activeMonth) == settlement__money_zero;
        assert slotMonthCommitted(after.second, after.activeMonth) == p.second.fixedAward;
        assert slotMonthCommitted(after.first, after.activeMonth) == slotMonthCommitted(p.first, p.activeMonth);
        AddToEmptySecond(p.monthSpend, slotMonthCommitted(p.first, p.activeMonth), p.second.fixedAward);
      }
    }
  }
}

lemma shipFix_ensures(p: FixProgramme, by_: int, slotId: int, shippedDigest: int)
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysFeeModeMatchesPolicy(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysFundsObserved(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysFindingPrivateUntilFixShips(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysSlotsValid(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysBudgetConserved(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> alwaysPublishedTermsValid(shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> stepFeeModeFixed(p, "shipFix", shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> stepNoRemovalAndImmutableTerms(p, shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> stepAcceptedFixesPermanent(p, shipFix(p, by_, slotId, shippedDigest)))
  ensures (inv(p) ==> canShipFix(p, by_, slotId, shippedDigest) ==> stepDisclosureNeedsShippedFix(p, shipFix(p, by_, slotId, shippedDigest)))
{
  if inv(p) && canShipFix(p, by_, slotId, shippedDigest) {
    var after := shipFix(p, by_, slotId, shippedDigest);
    UnchangedTotals(p, after);
  }
}

lemma discloseFinding_ensures(p: FixProgramme, by_: int, slotId: int, approvedDigest: int)
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysFeeModeMatchesPolicy(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysFundsObserved(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysFindingPrivateUntilFixShips(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysSlotsValid(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysBudgetConserved(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> alwaysPublishedTermsValid(discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> stepFeeModeFixed(p, "discloseFinding", discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> stepNoRemovalAndImmutableTerms(p, discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> stepAcceptedFixesPermanent(p, discloseFinding(p, by_, slotId, approvedDigest)))
  ensures (inv(p) ==> canDiscloseFinding(p, by_, slotId, approvedDigest) ==> stepDisclosureNeedsShippedFix(p, discloseFinding(p, by_, slotId, approvedDigest)))
{
  if inv(p) && canDiscloseFinding(p, by_, slotId, approvedDigest) {
    var after := discloseFinding(p, by_, slotId, approvedDigest);
    UnchangedTotals(p, after);
  }
}

lemma settleFixPayout_ensures(p: FixProgramme, by_: int, slotId: int, payout: FixPayout)
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysFeeModeMatchesPolicy(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysFundsObserved(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysFindingPrivateUntilFixShips(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysSlotsValid(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysBudgetConserved(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> alwaysPublishedTermsValid(settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> stepFeeModeFixed(p, "settleFixPayout", settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> stepNoRemovalAndImmutableTerms(p, settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> stepAcceptedFixesPermanent(p, settleFixPayout(p, by_, slotId, payout)))
  ensures (inv(p) ==> canSettleFixPayout(p, by_, slotId, payout) ==> stepDisclosureNeedsShippedFix(p, settleFixPayout(p, by_, slotId, payout)))
{
  if inv(p) && canSettleFixPayout(p, by_, slotId, payout) {
    ZeroValid();
    var after := settleFixPayout(p, by_, slotId, payout);
    assert totalCommitted(after) == totalCommitted(p);
    assert activeMonthCommitted(after) == activeMonthCommitted(p);
    if settlement__money_compareAmounts(p.funds.free, payout.gross) >= 0 {
      settlement__money_lawSubtractionValid_ensures(p.funds.free, payout.gross);
    }
    if slotId == 1 {
      ReservedValid(p.feeMode, p.first.fixedAward);
      if (p.second.stage.FixAccepted? || p.second.stage.FixShipped?) && p.second.settledReceipt == 0 {
        ReservedValid(p.feeMode, p.second.fixedAward);
      }
      assert slotOpenReserved(p.feeMode, p.first) == reservedForAward(p.feeMode, p.first.fixedAward);
      assert slotOpenReserved(after.feeMode, after.first) == settlement__money_zero;
      assert slotOpenReserved(after.feeMode, after.second) == slotOpenReserved(p.feeMode, p.second);
      SubtractFromFirst(p.openReserved, reservedForAward(p.feeMode, p.first.fixedAward), payout.gross, slotOpenReserved(p.feeMode, p.second));
    } else {
      ReservedValid(p.feeMode, p.second.fixedAward);
      if (p.first.stage.FixAccepted? || p.first.stage.FixShipped?) && p.first.settledReceipt == 0 {
        ReservedValid(p.feeMode, p.first.fixedAward);
      }
      assert slotOpenReserved(p.feeMode, p.second) == reservedForAward(p.feeMode, p.second.fixedAward);
      assert slotOpenReserved(after.feeMode, after.second) == settlement__money_zero;
      assert slotOpenReserved(after.feeMode, after.first) == slotOpenReserved(p.feeMode, p.first);
      SubtractFromSecond(p.openReserved, slotOpenReserved(p.feeMode, p.first), reservedForAward(p.feeMode, p.second.fixedAward), payout.gross);
    }
  }
}

lemma lawFixedAwardSplitConserved_ensures(mode: FeeMode, award: seq<int>)
  ensures (lawFixedAwardSplitConserved(mode, award) == true)
{
  if validAwardForMode(mode, award) {
    if mode.SponsorOnTop15? {
      settlement__money_lawEqualReflexive_ensures(settlement__money_sponsoredReservedAmount(award));
    } else {
      settlement__money_lawFullPrivateConservation_ensures(award);
      settlement__money_lawAddCommutative_ensures(settlement__money_privateFeeAmount(award), settlement__money_privateResearcherAmount(award));
    }
  }
}

lemma lawSponsorOnTopPaysFullAward_ensures(award: seq<int>)
  ensures (lawSponsorOnTopPaysFullAward(award) == true)
{
  if settlement__money_validAmount(award) && settlement__money_positiveAmount(award) {
    settlement__money_lawSponsoredSplitHolds_ensures(award);
  }
}
