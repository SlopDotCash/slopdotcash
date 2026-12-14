lemma CoveredFilter(reviews: seq<SourceReview>, assessedIds: seq<string>)
  ensures coveredReviews(reviews, assessedIds) == ProofLib.Filter((r: SourceReview) => (!(r.afterMerge) || (r.reviewId in assessedIds)), reviews)
{
}

lemma lawUnassessedLaterReviewIsLeftOut_ensures(sourceReviews: seq<SourceReview>, assessedIds: seq<string>, laterReview: SourceReview)
  ensures (lawUnassessedLaterReviewIsLeftOut(sourceReviews, assessedIds, laterReview) == true)
{
  CoveredFilter(sourceReviews + [laterReview], assessedIds);
  CoveredFilter(sourceReviews, assessedIds);
  ProofLib.FilterAppend((r: SourceReview) => (!(r.afterMerge) || (r.reviewId in assessedIds)), sourceReviews, laterReview);
}

lemma lawEveryOtherReviewIsCovered_ensures(sourceReviews: seq<SourceReview>, assessedIds: seq<string>)
  ensures (lawEveryOtherReviewIsCovered(sourceReviews, assessedIds) == true)
{
  CoveredFilter(sourceReviews, assessedIds);
  forall r | r in sourceReviews
    ensures (r in coveredReviews(sourceReviews, assessedIds)) || (r.afterMerge && !((r.reviewId in assessedIds)))
  {
    ProofLib.FilterMember((r: SourceReview) => (!(r.afterMerge) || (r.reviewId in assessedIds)), sourceReviews, r);
  }
}
