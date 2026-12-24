lemma LessOrZeroValid(a: seq<int>, b: seq<int>)
  requires settlement__money_validAmount(a) && settlement__money_validAmount(b)
  ensures settlement__money_validAmount(lessOrZero(a, b))
{
  settlement__money_lawSubtractionValid_ensures(a, b);
}

lemma RequiredValid(f: FundFacts, months: int)
  requires validFacts(f) && 0 <= months < 1000
  ensures settlement__money_validAmount(required(f, months))
{
  var asked := monthsAt(targetCap(f), months);
  settlement__money_lawMultiplySmallValid_ensures(targetCap(f), months);
  assert settlement__money_validAmount(asked);
  settlement__money_lawAdditionValid_ensures(alreadyLocked(f), asked);
  var held := settlement__money_addAmounts(alreadyLocked(f), asked);
  LessOrZeroValid(held, lockedForTarget(f));
  LessOrZeroValid(f.capNow, f.vault.lockedNow);
  assert settlement__money_validAmount(keptForThisMonth(f));
  settlement__money_lawAdditionValid_ensures(lessOrZero(held, lockedForTarget(f)), keptForThisMonth(f));
}

lemma lawTheDepositReachesTheRequiredAmount_ensures(f: FundFacts, months: int)
  ensures (lawTheDepositReachesTheRequiredAmount(f, months) == true)
{
  if validFacts(f) && 0 <= months < 1000 && settlement__money_compareAmounts(required(f, months), f.vault.free) > 0 {
    RequiredValid(f, months);
    settlement__money_lawSubtractionReconstructs_ensures(required(f, months), f.vault.free);
  }
}
