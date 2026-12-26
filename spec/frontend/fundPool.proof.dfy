lemma UnlockedPartValid(m: FundMonth, locks: bool)
  requires validMonth(m)
  ensures settlement__money_validAmount(unlockedPart(m, locks))
{
  settlement__money_lawSubtractionValid_ensures(m.cap, m.locked);
}

lemma AskedForValid(f: FundFacts, count: int, offset: int)
  requires validFacts(f) && 0 <= offset <= 2
  ensures settlement__money_validAmount(askedFor(f, count, offset))
{
  UnlockedPartValid(monthAt(f, 0), f.vault.locks);
  UnlockedPartValid(monthAt(f, 1), f.vault.locks);
  UnlockedPartValid(monthAt(f, 2), f.vault.locks);
  UnlockedPartValid(monthAt(f, 3), f.vault.locks);
}

lemma AskedValid(f: FundFacts, count: int)
  requires validFacts(f)
  ensures settlement__money_validAmount(settlement__money_addAmounts(monthsAsked(f, count), keptForThisMonth(f)))
{
  AskedForValid(f, count, 0);
  AskedForValid(f, count, 1);
  AskedForValid(f, count, 2);
  UnlockedPartValid(monthAt(f, 0), f.vault.locks);
  settlement__money_lawAdditionValid_ensures(askedFor(f, count, 0), askedFor(f, count, 1));
  settlement__money_lawAdditionValid_ensures(settlement__money_addAmounts(askedFor(f, count, 0), askedFor(f, count, 1)), askedFor(f, count, 2));
  settlement__money_lawAdditionValid_ensures(monthsAsked(f, count), keptForThisMonth(f));
}

lemma RequiredKeeps(f: FundFacts, count: int)
  requires validFacts(f)
  ensures settlement__money_validAmount(required(f, count))
  ensures settlement__money_compareAmounts(required(f, count), keptBesides(f)) >= 0
{
  AskedValid(f, count);
  var asked := settlement__money_addAmounts(monthsAsked(f, count), keptForThisMonth(f));
  settlement__money_lawAdditionValid_ensures(asked, keptBesides(f));
  settlement__money_lawAddCommutative_ensures(asked, keptBesides(f));
  settlement__money_lawAddMonotone_ensures(keptBesides(f), asked);
}

lemma lawTheDepositReachesTheRequiredAmount_ensures(f: FundFacts, count: int)
  ensures (lawTheDepositReachesTheRequiredAmount(f, count) == true)
{
  if validFacts(f) && settlement__money_compareAmounts(required(f, count), f.vault.free) > 0 {
    RequiredKeeps(f, count);
    settlement__money_lawSubtractionReconstructs_ensures(required(f, count), f.vault.free);
  }
}

lemma lawLastMonthsUnpaidAmountIsKept_ensures(f: FundFacts, count: int)
  ensures (lawLastMonthsUnpaidAmountIsKept(f, count) == true)
{
  if validFacts(f) {
    RequiredKeeps(f, count);
  }
}

lemma lawLockedFundsAreKept_ensures(f: FundFacts, count: int)
  ensures (lawLockedFundsAreKept(f, count) == true)
{
  if validFacts(f) {
    RequiredKeeps(f, count);
  }
}

lemma lawAnUnmovedPageBalanceClosesNothing_ensures(openedCounted: seq<int>, openedFree: seq<int>)
  ensures (lawAnUnmovedPageBalanceClosesNothing(openedCounted, openedFree) == true)
{
  settlement__money_lawEqualReflexive_ensures(openedCounted);
}

lemma lawABalanceTheReviewShowedClosesNothing_ensures(openedCounted: seq<int>, openedFree: seq<int>)
  ensures (lawABalanceTheReviewShowedClosesNothing(openedCounted, openedFree) == true)
{
  settlement__money_lawEqualReflexive_ensures(openedFree);
}
