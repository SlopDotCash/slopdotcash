// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { vectors } from "../../kernels/vectors.ts";
import { convertedAmount } from "./feeReport.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

export const convertedAmountsNeverThrowOnAMalformedAmount = vectors<readonly [string, string, string], string>([
  [["base", usdc, "1500000"], "1.5 USDC"],
  [["base", usdc, "0"], "0 USDC"],
  [["base", usdc, "1.5"], `1.5 base units of token ${usdc}`],
  [["base", usdc, ""], ` base units of token ${usdc}`],
  [["base", usdc, "-5"], `-5 base units of token ${usdc}`],
], ([network, targetToken, amount]) => convertedAmount(network, targetToken, amount));
