// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { vectors } from "../../kernels/vectors.ts";
import { convertedAmount } from "./feeReport.ts";

const baseUsdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

export const aConvertedTotalReadsAsTheReviewedStablecoinOnlyForACanonicalAmount = vectors<string, string>(
  [
    ["3150250000", "3,150.25 USDC"],
    ["0", "0 USDC"],
    ["1.5", `1.5 base units of token ${baseUsdc}`],
    ["-5", `-5 base units of token ${baseUsdc}`],
    ["", ` base units of token ${baseUsdc}`],
    [" 100", ` 100 base units of token ${baseUsdc}`],
    ["0x10", `0x10 base units of token ${baseUsdc}`],
  ],
  (amount) => convertedAmount("base", baseUsdc, amount),
);
