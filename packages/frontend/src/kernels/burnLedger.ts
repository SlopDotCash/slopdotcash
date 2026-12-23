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

const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]/gu, "-");
const recordedText = (text: string): string => text.trim();

function chainOf(network: string): Chain | undefined {
  const recorded = recordedName(network);
  return Object.hasOwn(MAINNETS, recorded) ? (recorded as Chain) : undefined;
}

/** @throws {RangeError} */
function tokenText(chain: Chain, rawToken: string, units: bigint): string {
  const token = recordedText(rawToken);
  const asset = listedAsset(MAINNETS[chain], token);
  return asset === undefined ? `${units.toString()} base units of ${token}` : formatAssetAmount(units, asset);
}

/** @throws {RangeError} */
function slopText(units: bigint): string {
  return tokenText("robinhood", SLOP_TOKEN, units);
}

/** @throws {RangeError} */
function resultOf(line: BurnLedgerLine, output: bigint): LedgerResult {
  const kind = recordedName(line.kind) as BurnLedgerLine["kind"];
  switch (kind) {
    case "burn":
      return { kind: "None" };
    case "buyback":
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    case "bridge":
      if (line.outcome !== null && recordedName(line.outcome) === "refunded") return { kind: "Refunded" };
      if (line.outcome === null) return { kind: "InTransit" };
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function presentId(id: string | null): string | undefined {
  return id === null || id.trim() === "" ? undefined : id.trim();
}

/** @throws {RangeError} */
function entryOf(line: BurnLedgerLine): LedgerEntry | undefined {
  const chain = chainOf(line.network);
  const input = parseBaseUnits(recordedText(line.amountIn));
  const output = parseBaseUnits(recordedText(line.amountOut));
  if (chain === undefined || input === undefined || output === undefined) return undefined;
  const id = presentId(line.landedTxId) ?? presentId(line.txId);
  const kind = recordedName(line.kind) as BurnLedgerLine["kind"];
  return {
    id: recordedText(line.id),
    kind,
    network: CHAIN_NAMES[chain],
    finalizedAt: recordedText(line.finalizedAt),
    amount: tokenText(chain, line.token, input),
    result: resultOf(line, output),
    order: kind === "bridge" ? presentId(line.orderId) : undefined,
    transaction: id === undefined ? undefined : { id, url: transactionUrl(MAINNETS[chain], id) },
  };
}

/** @throws {RangeError} */
function bridgeLegOf(leg: BuybackTotal): LedgerBridgeLeg | undefined {
  const chain = chainOf(leg.network);
  const inTransit = parseBaseUnits(recordedText(leg.inTransit));
  const refunded = parseBaseUnits(recordedText(leg.refunded));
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
  const amount = parseBaseUnits(recordedText(balance.amount));
  const block = recordedText(balance.block);
  const blockHash = recordedText(balance.blockHash);
  const blockTime = recordedText(balance.blockTime);
  if (amount === undefined || !/^\d+$/u.test(block) || !/^0x[\da-f]{64}$/iu.test(blockHash) || !Number.isFinite(Date.parse(blockTime))) return undefined;
  return { amount: slopText(amount), block, time: blockTime };
}

/** @throws {RangeError} */
export function ledgerView(ledger: BurnLedger): LedgerView | undefined {
  const bought = parseBaseUnits(recordedText(ledger.bought));
  const burned = parseBaseUnits(recordedText(ledger.burned));
  const entries = complete(ledger.lines.map(entryOf));
  const legs = complete(ledger.legs.filter((leg) => recordedName(leg.kind) === "bridge").map(bridgeLegOf));
  if (bought === undefined || burned === undefined || entries === undefined || legs === undefined) return undefined;
  const next = ledger.next === null ? null : recordedText(ledger.next);
  return {
    bought: slopText(bought),
    burned: slopText(burned),
    bridgeLegs: legs.filter((leg) => leg.unarrived !== ""),
    entries,
    next: next === "" ? null : next,
    balance: viewedBalance(ledger.balance),
  };
}
