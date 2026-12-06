// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"

export const writes = [
  "review_funds",
  "review_fund_terms",
  "review_fund_months",
  "review_fund_receipts",
  "review_fund_payouts",
] as const;
