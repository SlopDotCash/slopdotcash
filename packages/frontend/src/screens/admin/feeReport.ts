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

const canonicalText = (value: string): boolean => value.trim() !== "" && value === value.trim();

/** @throws {never} */
function routeHolds(route: FeeConversionRoute): boolean {
  return canonicalText(route.network) && ((route.status === "usdc" && route.targetToken !== null && canonicalText(route.targetToken)) || (route.status === "not_converted" && route.targetToken === null));
}

/** @throws {never} */
function totalHolds(total: FeeConversionTotal): boolean {
  return canonicalText(total.network) && canonicalText(total.token) && canonicalText(total.targetToken) && Number.isSafeInteger(total.conversions) && total.conversions > 0 && canonicalUint.test(total.amountIn) && canonicalUint.test(total.amountOut);
}

/** @throws {never} */
export function wellFormedReport(report: FeeReport): boolean {
  return report.routes.every(routeHolds) && report.totals.every(totalHolds);
}

/** @throws {never} */
function tokenLabel(address: string): string {
  return `token ${address.trim() || "—"}`;
}

/** @throws {never} */
export function convertedAmount(network: string, targetToken: string, amount: string): string {
  const chain = chainOf(network.trim());
  const token = targetToken.trim();
  const trimmed = amount.trim();
  const stablecoin = chain === undefined ? undefined : rewardNetwork(chain)?.stablecoin;
  const reviewed = stablecoin !== undefined && canonicalUint.test(trimmed) && (chain === "solana" ? stablecoin.address === token : stablecoin.address.toLowerCase() === token.toLowerCase());
  return reviewed ? `${formatBaseUnits({ value: BigInt(trimmed), decimals: stablecoin.decimals })} ${stablecoin.symbol}` : `${trimmed || "—"} base units of ${tokenLabel(token)}`;
}

/** @throws {never} */
export function shortAddress(address: string): string {
  const trimmed = address.trim();
  return trimmed === "" ? "—" : trimmed.length > 13 ? `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}` : trimmed;
}

/** @throws {never} */
function totalOf(total: FeeConversionTotal): ConversionTotal {
  return { token: total.token.trim(), tokenPreview: shortAddress(total.token), amountIn: total.amountIn.trim(), converted: convertedAmount(total.network, total.targetToken, total.amountOut), conversions: total.conversions };
}

/** @throws {never} */
export function networkConversions(report: FeeReport): ReadonlyArray<NetworkConversions> {
  const seen = new Set<string>();
  return report.routes.flatMap((route) => {
    const network = route.network.trim();
    if (seen.has(network)) return [];
    seen.add(network);
    const totals = network === "" ? [] : report.totals.filter((total) => total.network.trim() === network).map(totalOf);
    return [{ network, name: network === "" ? "Unknown network" : networkName(network), target: route.status === "usdc" ? "USDC" : "Not converted", totals, none: totals.length === 0 && route.status === "usdc" } as NetworkConversions];
  });
}
