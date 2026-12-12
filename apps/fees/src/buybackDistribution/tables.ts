// spec/fees/distributionFilings.md, "A month is filed once, in period order, only after it closed and its allocations froze, from December 2026"
export const writes = ["slop_distribution_closes", "slop_distribution_filings", "slop_distribution_filing_entries", "slop_distribution_funding_decisions", "slop_distribution_funding_sends"] as const;
