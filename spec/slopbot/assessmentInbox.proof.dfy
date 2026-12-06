lemma lawContinuationVisitsEachRemainingOnce_ensures(listed: seq<PageKey>, cursor: Continuation, perPage: int)
  ensures (lawContinuationVisitsEachRemainingOnce(listed, cursor, perPage) == true)
{
  var following := nextOf(listed, cursor, perPage);
  var remaining := remainingAfter(listed, cursor);
  assert pageOf(listed, cursor, perPage) == ProofLib.Filter((x: PageKey) => onPage(x, following), remaining);
  forall k | k in remaining
    ensures (k in pageOf(listed, cursor, perPage)) == onPage(k, following)
  {
    ProofLib.FilterMember((x: PageKey) => onPage(x, following), remaining, k);
  }
}

lemma lawPageHoldsOnlyRemainingKeys_ensures(listed: seq<PageKey>, cursor: Continuation, perPage: int)
  ensures (lawPageHoldsOnlyRemainingKeys(listed, cursor, perPage) == true)
{
  var following := nextOf(listed, cursor, perPage);
  var remaining := remainingAfter(listed, cursor);
  assert pageOf(listed, cursor, perPage) == ProofLib.Filter((x: PageKey) => onPage(x, following), remaining);
  assert remaining == ProofLib.Filter((x: PageKey) => beyond(x, cursor), listed);
  forall k | k in pageOf(listed, cursor, perPage)
    ensures beyond(k, cursor)
  {
    ProofLib.FilterMember((x: PageKey) => onPage(x, following), remaining, k);
    ProofLib.FilterMember((x: PageKey) => beyond(x, cursor), listed, k);
  }
}
