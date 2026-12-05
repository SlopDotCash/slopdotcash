// spec/fees/feeReport.md, "The ledger lists the 100 newest sends and totals every one: SLOP bought, burned and held, and each leg"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import type { BurnLedger, BurnLedgerLine } from "@repo/fees/client";
import { formatBaseUnits, parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { NETWORKS, type NetworkKey } from "@repo/settlement/kernels/networks";
import { CHAIN_NAMES } from "./assetText.ts";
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
  readonly finalizedAt: string | null;
  readonly amount: string;
  readonly result: LedgerResult;
  readonly transaction: { readonly id: string; readonly url: string | undefined } | undefined;
}

export interface LedgerView {
  readonly bought: string;
  readonly burned: string;
  readonly held: string;
  readonly entries: ReadonlyArray<LedgerEntry>;
}

const NETWORK_KEYS = Object.freeze({
  base: "base-mainnet",
  ethereum: "ethereum",
  robinhood: "robinhood-mainnet",
  solana: "solana-mainnet",
} as const satisfies Record<keyof typeof CHAIN_NAMES, NetworkKey>);

const SLOP_TOKEN = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae";
const SLOP_DECIMALS = 18;

function chainOf(network: string): keyof typeof CHAIN_NAMES | undefined {
  return Object.hasOwn(NETWORK_KEYS, network) ? (network as keyof typeof CHAIN_NAMES) : undefined;
}

/** @throws {RangeError} */
export function slopText(units: bigint): string {
  return `${formatBaseUnits({ value: units, decimals: SLOP_DECIMALS })} SLOP`;
}

function tokenText(chain: keyof typeof CHAIN_NAMES, token: string, units: bigint): string {
  const key = NETWORK_KEYS[chain];
  const evm = NETWORKS[key].family === "evm";
  const same = (address: string) => (evm ? address.toLowerCase() === token.toLowerCase() : address === token);
  if (same(SLOP_TOKEN)) return slopText(units);
  const reviewed = NETWORKS[key].assets.find((asset) => same(asset.address));
  return reviewed === undefined ? `${units.toString()} base units of ${token}` : `${formatBaseUnits({ value: units, decimals: reviewed.decimals })} ${reviewed.symbol}`;
}

function resultOf(line: BurnLedgerLine, output: bigint | undefined): LedgerResult | undefined {
  switch (line.kind) {
    case "burn":
      return { kind: "None" };
    case "buyback":
      return output === undefined ? undefined : { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    case "bridge":
      if (line.outcome === "refunded") return { kind: "Refunded" };
      if (line.outcome === null) return { kind: "InTransit" };
      return output === undefined ? undefined : { kind: "Received", amount: tokenText("robinhood", line.targetToken, output) };
    default: {
      const _exhaustive: never = line.kind;
      return _exhaustive;
    }
  }
}

function entryOf(line: BurnLedgerLine): LedgerEntry | undefined {
  const chain = chainOf(line.network);
  const input = parseBaseUnits(line.amountIn);
  const output = line.amountOut === null ? undefined : parseBaseUnits(line.amountOut);
  if (chain === undefined || input === undefined) return undefined;
  const result = resultOf(line, output);
  if (result === undefined) return undefined;
  const id = line.landedTxId ?? line.txId;
  return {
    id: line.id,
    kind: line.kind,
    network: CHAIN_NAMES[chain],
    finalizedAt: line.finalizedAt,
    amount: tokenText(chain, line.token, input),
    result,
    transaction: id === null ? undefined : { id, url: transactionUrl(NETWORK_KEYS[chain], id) },
  };
}

/** @throws {RangeError} */
export function ledgerView(ledger: BurnLedger): LedgerView | undefined {
  const bought = parseBaseUnits(ledger.bought);
  const burned = parseBaseUnits(ledger.burned);
  const held = parseBaseUnits(ledger.held);
  const entries = ledger.lines.map(entryOf);
  if (bought === undefined || burned === undefined || held === undefined) return undefined;
  const valid = entries.filter((entry): entry is LedgerEntry => entry !== undefined);
  if (valid.length !== entries.length) return undefined;
  return { bought: slopText(bought), burned: slopText(burned), held: slopText(held), entries: valid };
}
