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

function chainOf(network: string): Chain | undefined {
  return Object.hasOwn(MAINNETS, network) ? (network as Chain) : undefined;
}

/** @throws {RangeError} */
function tokenText(chain: Chain, token: string, units: bigint): string {
  const asset = listedAsset(MAINNETS[chain], token);
  return asset === undefined ? `${units.toString()} base units of ${token}` : formatAssetAmount(units, asset);
}

/** @throws {RangeError} */
function slopText(units: bigint): string {
  return tokenText("robinhood", SLOP_TOKEN, units);
}

/** @throws {RangeError} */
function resultOf(line: BurnLedgerLine, output: bigint): LedgerResult {
  switch (line.kind) {
    case "burn":
      return { kind: "None" };
    case "buyback":
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    case "bridge":
      if (line.outcome === "refunded") return { kind: "Refunded" };
      if (line.outcome === null) return { kind: "InTransit" };
      return { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    default: {
      const _exhaustive: never = line.kind;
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
  const input = parseBaseUnits(line.amountIn);
  const output = parseBaseUnits(line.amountOut);
  if (chain === undefined || input === undefined || output === undefined) return undefined;
  const id = presentId(line.landedTxId) ?? presentId(line.txId);
  return {
    id: line.id,
    kind: line.kind,
    network: CHAIN_NAMES[chain],
    finalizedAt: line.finalizedAt,
    amount: tokenText(chain, line.token, input),
    result: resultOf(line, output),
    order: line.kind === "bridge" ? presentId(line.orderId) : undefined,
    transaction: id === undefined ? undefined : { id, url: transactionUrl(MAINNETS[chain], id) },
  };
}

/** @throws {RangeError} */
function bridgeLegOf(leg: BuybackTotal): LedgerBridgeLeg | undefined {
  const chain = chainOf(leg.network);
  const inTransit = parseBaseUnits(leg.inTransit);
  const refunded = parseBaseUnits(leg.refunded);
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
  const amount = parseBaseUnits(balance.amount);
  if (amount === undefined || !/^\d+$/u.test(balance.block) || !/^0x[\da-f]{64}$/iu.test(balance.blockHash) || !Number.isFinite(Date.parse(balance.blockTime))) return undefined;
  return { amount: slopText(amount), block: balance.block, time: balance.blockTime };
}

/** @throws {RangeError} */
export function pageValid(ledger: BurnLedger): boolean {
  if (ledger.lines.length > 100) return false;
  const ids = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  let previousId = "";
  for (const line of ledger.lines) {
    const at = Date.parse(line.finalizedAt);
    if (ids.has(line.id) || !Number.isFinite(at) || at <= 0 || new Date(at).toISOString() !== line.finalizedAt || at > previous) return false;
    if (at === previous && /^\d+$/u.test(line.id) && /^\d+$/u.test(previousId) && BigInt(line.id) >= BigInt(previousId)) return false;
    ids.add(line.id);
    previous = at;
    previousId = line.id;
  }
  if (ledger.next === null) return true;
  const last = ledger.lines[ledger.lines.length - 1];
  if (ledger.lines.length !== 100 || last === undefined) return false;
  const parts = ledger.next.split(".");
  return parts.length === 3
    && parts.every((part) => part !== "" && [...part].every((ch) => ch >= "0" && ch <= "9"))
    && Number.isSafeInteger(Number(parts[0]))
    && Number(parts[0]) > 0
    && Number.isSafeInteger(Number(parts[1]))
    && Number(parts[0]) >= Number(parts[1])
    && Number(parts[1]) === Date.parse(last.finalizedAt)
    && parts[2] === last.id;
}

export function ledgerView(ledger: BurnLedger): LedgerView | undefined {
  if (!pageValid(ledger)) return undefined;
  const bought = parseBaseUnits(ledger.bought);
  const burned = parseBaseUnits(ledger.burned);
  const entries = complete(ledger.lines.map(entryOf));
  const legs = complete(ledger.legs.filter((leg) => leg.kind === "bridge").map(bridgeLegOf));
  if (bought === undefined || burned === undefined || entries === undefined || legs === undefined) return undefined;
  return {
    bought: slopText(bought),
    burned: slopText(burned),
    bridgeLegs: legs.filter((leg) => leg.unarrived !== ""),
    entries,
    next: ledger.next,
    balance: viewedBalance(ledger.balance),
  };
}
