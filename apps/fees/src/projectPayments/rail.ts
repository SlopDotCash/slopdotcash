// spec/fees/projectPayments.md, "The switch is off, record or live, and only live signs"; spec/fees/projectPayments.md, "A deposit is due its part once, and never when the contract already paid the project"
import { cardLedgers } from "../../gen/fees__cardDeposits.ts";
import { paysOn } from "../../gen/fees__projectPayments.ts";
import type { Network } from "../../gen/fees__runtime.ts";
import { circleUsdc, robinhoodUsdg, slopToken } from "../runtime/pins.ts";

export type PaymentKind = "stable" | "slop" | "burn";

export const slopMicroUnit = 10n ** 12n;

export interface PaymentRail {
  readonly network: "Base" | "Robinhood";
  readonly rail: "base" | "robinhood";
  readonly chain: "base-mainnet" | "robinhood-mainnet";
  readonly token: string;
  readonly feeWallet: string;
  readonly ledgers: readonly string[];
}

/** @throws {never} */
export function paymentRail(network: Network, feeWallet: string): PaymentRail | undefined {
  if (!paysOn(network) || (network !== "Base" && network !== "Robinhood")) return undefined;
  const chain = network === "Base" ? "base-mainnet" : "robinhood-mainnet";
  return {
    network,
    rail: network === "Base" ? "base" : "robinhood",
    chain,
    token: network === "Base" ? circleUsdc.base : robinhoodUsdg,
    feeWallet: feeWallet.toLowerCase(),
    ledgers: cardLedgers.filter((each) => each.chain === chain).map((each) => each.ledger),
  };
}

/** @throws {never} */
export function paymentKinds(rail: PaymentRail): readonly PaymentKind[] {
  return rail.network === "Robinhood" ? ["stable", "slop", "burn"] : ["stable"];
}

/** @throws {never} */
export function paymentToken(rail: PaymentRail, kind: PaymentKind): string {
  return kind === "stable" ? rail.token : slopToken;
}

/** @throws {never} */
export function paymentUnit(kind: PaymentKind): bigint {
  return kind === "stable" ? 1n : slopMicroUnit;
}

/** @throws {never} */
export function paymentBase(kind: PaymentKind, amount: number): bigint {
  return BigInt(Math.trunc(amount)) * paymentUnit(kind);
}
