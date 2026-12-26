// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { vectors } from "../../kernels/vectors.ts";
import { type FeeReport, wellFormedReport } from "./feeReport.ts";

const report = (totals: FeeReport["totals"]): FeeReport => ({
  schemaVersion: "1",
  recent: [],
  routes: [
    { network: "base", targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", status: "usdc" },
    { network: "robinhood", targetToken: null, status: "not_converted" },
  ],
  totals,
  last24Hours: [],
  buyback: { recent: [], totals: [] },
  claims: { recent: [], totals: [], last24Hours: [] },
});

const total = (network: string, targetToken: string): FeeReport["totals"][number] => ({
  network,
  token: "0x4200000000000000000000000000000000000006",
  targetToken,
  conversions: 2,
  amountIn: "1000",
  amountOut: "900",
});

export const aFeeTotalNamesAConvertedRouteForItsNetworkAndTarget = vectors<FeeReport, boolean>(
  [
    [report([]), true],
    [report([total("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")]), true],
    [report([total("base", "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913")]), true],
    [report([total("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")]), false],
    [report([total("robinhood", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")]), false],
    [report([total("base", "0x0000000000000000000000000000000000000001")]), false],
  ],
  wellFormedReport,
);
