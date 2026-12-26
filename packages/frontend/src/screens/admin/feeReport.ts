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
  return route.network !== "" && ((route.status === "usdc" && route.targetToken !== null && route.targetToken !== "") || (route.status === "not_converted" && route.targetToken === null));
}

/** @throws {never} */
function totalHolds(total: FeeConversionTotal): boolean {
  return total.network !== "" && total.token !== "" && total.targetToken !== "" && Number.isSafeInteger(total.conversions) && total.conversions > 0 && canonicalUint.test(total.amountIn) && canonicalUint.test(total.amountOut);
}

/** @throws {never} */
function sameTarget(left: string, right: string): boolean {
  const hex = /^0x[0-9a-f]+$/iu;
  return left === right || (hex.test(left) && hex.test(right) && left.toLowerCase() === right.toLowerCase());
}

/** @throws {never} */
export function wellFormedReport(report: FeeReport): boolean {
  return (
    report.routes.every(routeHolds) &&
    report.totals.every(
      (total) =>
        totalHolds(total) &&
        report.routes.some(
          (route) => route.network === total.network && route.status === "usdc" && route.targetToken !== null && sameTarget(route.targetToken, total.targetToken),
        ),
    )
  );
}

/** @throws {never} */
function tokenLabel(address: string): string {
  return `token ${address}`;
}

/** @throws {never} */
export function convertedAmount(network: string, targetToken: string, amount: string): string {
  const chain = chainOf(network);
  const stablecoin = chain === undefined ? undefined : rewardNetwork(chain)?.stablecoin;
  const reviewed = stablecoin !== undefined && (chain === "solana" ? stablecoin.address === targetToken : stablecoin.address.toLowerCase() === targetToken.toLowerCase());
  return reviewed ? `${formatBaseUnits({ value: BigInt(amount), decimals: stablecoin.decimals })} ${stablecoin.symbol}` : `${amount} base units of ${tokenLabel(targetToken)}`;
}

/** @throws {never} */
export function shortAddress(address: string): string {
  return address.length > 13 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

/** @throws {never} */
function totalOf(total: FeeConversionTotal): ConversionTotal {
  return { token: total.token, tokenPreview: shortAddress(total.token), amountIn: total.amountIn, converted: convertedAmount(total.network, total.targetToken, total.amountOut), conversions: total.conversions };
}

/** @throws {never} */
export function networkConversions(report: FeeReport): ReadonlyArray<NetworkConversions> {
  return report.routes.map((route) => {
    const totals = report.totals.filter((total) => total.network === route.network).map(totalOf);
    return { network: route.network, name: networkName(route.network), target: route.status === "usdc" ? "USDC" : "Not converted", totals, none: totals.length === 0 && route.status === "usdc" };
  });
}
