// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"; spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import type { FeeConversionRoute, FeeConversionsReport, FeeConversionTotal } from "@repo/fees/client";
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { rewardNetwork } from "../setup/fields/rewardAsset.ts";
import { chainOf, networkName } from "./projects.ts";

export type FeeReport = FeeConversionsReport;

export interface ConversionTotal {
  readonly token: string;
  readonly tokenPreview: string;
  readonly amountIn: string;
  readonly converted: string;
  readonly conversions: number;
}

export interface NetworkConversions {
  readonly network: string;
  readonly name: string;
  readonly target: "USDC" | "Not converted";
  readonly totals: ReadonlyArray<ConversionTotal>;
  readonly none: boolean;
}

const canonicalUint = /^(0|[1-9][0-9]*)$/u;

/** @throws {never} */
function routeHolds(route: FeeConversionRoute): boolean {
  return route.network.trim() !== "" && ((route.status === "usdc" && route.targetToken !== null && route.targetToken.trim() !== "") || (route.status === "not_converted" && route.targetToken === null));
}

/** @throws {never} */
function totalHolds(total: FeeConversionTotal): boolean {
  return total.network.trim() !== "" && total.token.trim() !== "" && total.targetToken.trim() !== "" && Number.isSafeInteger(total.conversions) && total.conversions > 0 && canonicalUint.test(total.amountIn) && canonicalUint.test(total.amountOut);
}

/** @throws {never} */
export function wellFormedReport(report: FeeReport): boolean {
  const networks = report.routes.map((route) => route.network.trim());
  return new Set(networks).size === networks.length && report.routes.every(routeHolds) && report.totals.every(totalHolds);
}

/** @throws {never} */
function tokenLabel(address: string): string {
  return address.trim() === "" ? "token —" : `token ${address.trim()}`;
}

/** @throws {never} */
export function convertedAmount(network: string, targetToken: string, amount: string): string {
  const chain = chainOf(network);
  const stablecoin = chain === undefined ? undefined : rewardNetwork(chain)?.stablecoin;
  const reviewed = stablecoin !== undefined && (chain === "solana" ? stablecoin.address === targetToken : stablecoin.address.toLowerCase() === targetToken.toLowerCase());
  const recorded = amount.trim();
  return reviewed && canonicalUint.test(recorded) ? `${formatBaseUnits({ value: BigInt(recorded), decimals: stablecoin.decimals })} ${stablecoin.symbol}` : `${recorded || "—"} base units of ${tokenLabel(targetToken)}`;
}

/** @throws {never} */
export function shortAddress(address: string): string {
  const trimmed = address.trim();
  return trimmed === "" ? "—" : trimmed.length > 13 ? `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}` : trimmed;
}

/** @throws {never} */
function totalOf(total: FeeConversionTotal): ConversionTotal {
  return { token: total.token, tokenPreview: shortAddress(total.token), amountIn: total.amountIn, converted: convertedAmount(total.network, total.targetToken, total.amountOut), conversions: total.conversions };
}

/** @throws {never} */
export function networkConversions(report: FeeReport): ReadonlyArray<NetworkConversions> {
  const seen = new Set<string>();
  return report.routes.filter((route) => {
    if (seen.has(route.network)) return false;
    seen.add(route.network);
    return true;
  }).map((route) => {
    const totals = report.totals.filter((total) => total.network === route.network).map(totalOf);
    return { network: route.network, name: networkName(route.network), target: route.status === "usdc" ? "USDC" : "Not converted", totals, none: totals.length === 0 && route.status === "usdc" };
  });
}
