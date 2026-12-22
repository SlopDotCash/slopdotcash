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
  const status = route.status.trim().toLowerCase();
  return route.network.trim() !== "" && ((status === "usdc" && route.targetToken !== null && route.targetToken.trim() !== "") || (status === "not_converted" && route.targetToken === null));
}

/** @throws {never} */
function totalHolds(total: FeeConversionTotal): boolean {
  return total.network.trim() !== "" && total.token.trim() !== "" && total.targetToken.trim() !== "" && Number.isSafeInteger(total.conversions) && total.conversions > 0 && canonicalUint.test(total.amountIn.trim()) && canonicalUint.test(total.amountOut.trim());
}

/** @throws {never} */
export function wellFormedReport(report: FeeReport): boolean {
  return report.routes.every(routeHolds) && report.totals.every(totalHolds);
}

/** @throws {never} */
function tokenLabel(address: string): string {
  return `token ${address}`;
}

/** @throws {never} */
export function convertedAmount(network: string, targetToken: string, amount: string): string {
  const recordedToken = targetToken.trim();
  const chain = chainOf(network.trim());
  const stablecoin = chain === undefined ? undefined : rewardNetwork(chain)?.stablecoin;
  const reviewed = stablecoin !== undefined && (chain === "solana" ? stablecoin.address === recordedToken : stablecoin.address.toLowerCase() === recordedToken.toLowerCase());
  return reviewed ? `${formatBaseUnits({ value: BigInt(amount.trim()), decimals: stablecoin.decimals })} ${stablecoin.symbol}` : `${amount.trim()} base units of ${tokenLabel(recordedToken)}`;
}

/** @throws {never} */
export function shortAddress(address: string): string {
  const recorded = address.trim();
  return recorded.length > 13 ? `${recorded.slice(0, 6)}…${recorded.slice(-4)}` : recorded;
}

/** @throws {never} */
function totalOf(total: FeeConversionTotal): ConversionTotal {
  return { token: total.token, tokenPreview: shortAddress(total.token), amountIn: total.amountIn, converted: convertedAmount(total.network, total.targetToken, total.amountOut), conversions: total.conversions };
}

/** @throws {never} */
export function networkConversions(report: FeeReport): ReadonlyArray<NetworkConversions> {
  return report.routes.map((route) => {
    const status = route.status.trim().toLowerCase();
    const totals = report.totals.filter((total) => total.network.trim() === route.network.trim()).map(totalOf);
    return { network: route.network.trim(), name: networkName(route.network.trim()), target: status === "usdc" ? "USDC" : "Not converted", totals, none: totals.length === 0 && status === "usdc" };
  });
}
