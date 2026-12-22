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

const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();

/** @throws {never} */
function routeHolds(route: FeeConversionRoute): boolean {
  const status = recordedWord(route.status);
  const target = route.targetToken === null ? "" : recordedText(route.targetToken);
  return recordedText(route.network) !== "" && ((status === "usdc" && target !== "") || (status === "not_converted" && target === ""));
}

/** @throws {never} */
function totalHolds(total: FeeConversionTotal): boolean {
  return recordedText(total.network) !== "" && recordedText(total.token) !== "" && recordedText(total.targetToken) !== "" && Number.isSafeInteger(total.conversions) && total.conversions > 0 && canonicalUint.test(recordedText(total.amountIn)) && canonicalUint.test(recordedText(total.amountOut));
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
  const chain = chainOf(recordedWord(network));
  const target = recordedText(targetToken);
  const recordedAmount = recordedText(amount);
  const stablecoin = chain === undefined ? undefined : rewardNetwork(chain)?.stablecoin;
  const reviewed = stablecoin !== undefined && (chain === "solana" ? stablecoin.address === target : stablecoin.address.toLowerCase() === target.toLowerCase());
  return reviewed ? `${formatBaseUnits({ value: BigInt(recordedAmount), decimals: stablecoin.decimals })} ${stablecoin.symbol}` : `${recordedAmount} base units of ${tokenLabel(target)}`;
}

/** @throws {never} */
export function shortAddress(address: string): string {
  const recorded = recordedText(address);
  return recorded.length > 13 ? `${recorded.slice(0, 6)}…${recorded.slice(-4)}` : recorded;
}

/** @throws {never} */
function totalOf(total: FeeConversionTotal): ConversionTotal {
  return { token: recordedText(total.token), tokenPreview: shortAddress(total.token), amountIn: recordedText(total.amountIn), converted: convertedAmount(total.network, total.targetToken, total.amountOut), conversions: total.conversions };
}

/** @throws {never} */
export function networkConversions(report: FeeReport): ReadonlyArray<NetworkConversions> {
  return report.routes.map((route) => {
    const network = recordedWord(route.network);
    const status = recordedWord(route.status);
    const totals = report.totals.filter((total) => recordedWord(total.network) === network).map(totalOf);
    return { network, name: networkName(network), target: status === "usdc" ? "USDC" : "Not converted", totals, none: totals.length === 0 && status === "usdc" };
  });
}
