// spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import type { BurnLedger, BurnLedgerLine, BuybackTotal, FinalizedFeeWalletBalance } from "@repo/fees/client";
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import type { Chain } from "@repo/settlement/kernels/networks";
import { CHAIN_NAMES, formatAssetAmount, listedAsset, MAINNETS, SLOP_TOKEN } from "./assetText.ts";
import { transactionUrl } from "./explorers.ts";

export type LedgerResult =
  | { readonly kind: "Received"; readonly amount: string }
  | { readonly kind: "InTransit" }
  | { readonly kind: "Refunded" }
  | { readonly kind: "None" };

export interface LedgerEntry {
  readonly id: string;
  readonly kind: BurnLedgerLine["kind"];
  readonly network: string;
  readonly finalizedAt: string;
  readonly amount: string;
  readonly result: LedgerResult;
  readonly order: string | undefined;
  readonly transaction: { readonly id: string; readonly url: string | undefined } | undefined;
}

export interface LedgerBridgeLeg {
  readonly network: string;
  readonly unarrived: string;
}

export interface LedgerView {
  readonly bought: string;
  readonly burned: string;
  readonly bridgeLegs: ReadonlyArray<LedgerBridgeLeg>;
  readonly entries: ReadonlyArray<LedgerEntry>;
  readonly next: string | null;
  readonly balance: { readonly amount: string; readonly block: string; readonly time: string } | undefined;
}

function recordedWord(value: string): string {
  return value.trim().toLowerCase();
}

function chainOf(network: string): Chain | undefined {
  const recorded = recordedWord(network);
  return Object.hasOwn(MAINNETS, recorded) ? (recorded as Chain) : undefined;
}

/** @throws {RangeError} */
function tokenText(chain: Chain, token: string, units: bigint): string {
  const recordedToken = token.trim();
  const asset = listedAsset(MAINNETS[chain], recordedToken);
  return asset === undefined ? `${units.toString()} base units of ${recordedToken}` : formatAssetAmount(units, asset);
}

/** @throws {RangeError} */
function slopText(units: bigint): string {
  return tokenText("robinhood", SLOP_TOKEN, units);
}

/** @throws {RangeError} */
function resultOf(line: BurnLedgerLine, output: bigint): LedgerResult {
  switch (recordedWord(line.kind)) {
    case "burn":
      return { kind: "None" };
    case "buyback":
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    case "bridge":
      if (line.outcome !== null && recordedWord(line.outcome) === "refunded") return { kind: "Refunded" };
      if (line.outcome === null) return { kind: "InTransit" };
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    default:
      return { kind: "None" };
  }
}

function presentId(id: string | null): string | undefined {
  return id === null || id.trim() === "" ? undefined : id.trim();
}

/** @throws {RangeError} */
function entryOf(line: BurnLedgerLine): LedgerEntry | undefined {
  const chain = chainOf(line.network);
  const input = parseBaseUnits(line.amountIn.trim());
  const output = parseBaseUnits(line.amountOut.trim());
  if (chain === undefined || input === undefined || output === undefined) return undefined;
  const id = presentId(line.landedTxId) ?? presentId(line.txId);
  return {
    id: line.id.trim(),
    kind: recordedWord(line.kind) as LedgerEntry["kind"],
    network: CHAIN_NAMES[chain],
    finalizedAt: line.finalizedAt.trim(),
    amount: tokenText(chain, line.token, input),
    result: resultOf(line, output),
    order: recordedWord(line.kind) === "bridge" ? presentId(line.orderId) : undefined,
    transaction: id === undefined ? undefined : { id, url: transactionUrl(MAINNETS[chain], id) },
  };
}

/** @throws {RangeError} */
function bridgeLegOf(leg: BuybackTotal): LedgerBridgeLeg | undefined {
  const chain = chainOf(leg.network);
  const inTransit = parseBaseUnits(leg.inTransit.trim());
  const refunded = parseBaseUnits(leg.refunded.trim());
  if (chain === undefined || inTransit === undefined || refunded === undefined) return undefined;
  const parts = [
    ...(inTransit === 0n ? [] : [`${tokenText(chain, leg.token, inTransit)} in transit`]),
    ...(refunded === 0n ? [] : [`${tokenText(chain, leg.token, refunded)} refunded`]),
  ];
  return { network: CHAIN_NAMES[chain], unarrived: parts.join(" · ") };
}

function complete<T>(items: ReadonlyArray<T | undefined>): ReadonlyArray<T> | undefined {
  const present = items.filter((item): item is T => item !== undefined);
  return present.length === items.length ? present : undefined;
}

/** @throws {RangeError} */
function viewedBalance(balance: FinalizedFeeWalletBalance | null): LedgerView["balance"] {
  if (balance === null) return undefined;
  const amount = parseBaseUnits(balance.amount.trim());
  const block = balance.block.trim();
  const blockHash = balance.blockHash.trim();
  const blockTime = balance.blockTime.trim();
  if (amount === undefined || !/^\d+$/u.test(block) || !/^0x[\da-f]{64}$/iu.test(blockHash) || !Number.isFinite(Date.parse(blockTime))) return undefined;
  return { amount: slopText(amount), block, time: blockTime };
}

/** @throws {RangeError} */
export function ledgerView(ledger: BurnLedger): LedgerView | undefined {
  const bought = parseBaseUnits(ledger.bought.trim());
  const burned = parseBaseUnits(ledger.burned.trim());
  const entries = complete(ledger.lines.map(entryOf));
  const legs = complete(ledger.legs.filter((leg) => recordedWord(leg.kind) === "bridge").map(bridgeLegOf));
  if (bought === undefined || burned === undefined || entries === undefined || legs === undefined) return undefined;
  return {
    bought: slopText(bought),
    burned: slopText(burned),
    bridgeLegs: legs.filter((leg) => leg.unarrived !== ""),
    entries,
    next: ledger.next === null || ledger.next.trim() === "" ? null : ledger.next.trim(),
    balance: viewedBalance(ledger.balance),
  };
}
