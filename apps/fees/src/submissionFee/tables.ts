// spec/fees/submissionFeeDeposits.md, "A deposit is recorded once confirmed and final once finalized, and a reorganised one stops paying"

export const writes = [
  "submission_fee_deposits",
  "submission_fee_cursors",
  "standing_deposits",
  "standing_deposit_covers",
  "standing_deposit_merged_authors",
] as const;
