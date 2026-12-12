lemma lawAPrizeFounderIsExcluded_ensures(sponsor: string, listed: seq<string>, founder: string)
  ensures (lawAPrizeFounderIsExcluded(sponsor, listed, founder) == true)
{
  reveal Std.Collections.Seq.Filter();
}
