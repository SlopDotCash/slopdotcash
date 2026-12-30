import type { Bytes32 } from "../../src/chain/evm/abi.ts";
import type { MonthlyEntry, MonthlyPart } from "../../src/chain/evm/monthlyRoot.ts";
import { type MonthlyPart as SolanaPart, solanaAllocationRoot } from "../../src/chain/solana/allocationRoot.ts";
import { type Digest, type U64, u64 } from "../../src/chain/solana/bytes.ts";
import { withClosedParts } from "../../src/monthlyCommitment/closedParts.ts";

export function monthSource(index: number): Bytes32 {
  return `0x${index.toString(16).padStart(64, "c")}` as Bytes32;
}

export const holdMonth: ReadonlyArray<MonthlyEntry> = [11n, 12n, 13n, 14n].map((actor, index) => ({ actor, gross: 1_000_000n + BigInt(index), sourceDigest: monthSource(index) }));

export const holdMonthTotal = holdMonth.reduce((sum, entry) => sum + entry.gross, 0n);

export function abiWords(...values: ReadonlyArray<bigint | string>): `0x${string}` {
  return `0x${values.map((value) => (typeof value === "string" ? value.replace(/^0x/u, "") : value.toString(16).padStart(64, "0"))).join("")}`;
}

export function publishedParts(entries: ReadonlyArray<{ readonly closed?: string; readonly grossMicro: string }>): MonthlyPart[] {
  return entries.map((entry, index) => {
    const open = holdMonth[index];
    if (entry.closed !== undefined) return { closed: entry.closed as Bytes32, gross: BigInt(entry.grossMicro) };
    if (open === undefined) throw new Error("the month has no such part");
    return open;
  });
}

function amount(value: bigint): U64 {
  const found = u64(value);
  if (found === undefined) throw new Error("not a u64");
  return found;
}

function solanaRoot(parts: ReadonlyArray<SolanaPart>): string {
  const built = solanaAllocationRoot(parts);
  if (built.kind !== "built") throw new Error(built.kind);
  return JSON.stringify(built.tree.root, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value));
}

export function solanaRoots(closes: (account: string) => boolean): { readonly open: string; readonly closed: string } {
  const open = holdMonth.map((entry) => ({ actor: amount(entry.actor), gross: amount(entry.gross), source: entry.sourceDigest.slice(2) as Digest }));
  const entries = holdMonth.map((entry) => ({ githubUserId: entry.actor.toString(), grossMicro: entry.gross.toString(), sourceDigest: entry.sourceDigest.slice(2) }));
  const shut = withClosedParts({ plan: { family: "solana", entries } }, closes) as { readonly plan: { readonly entries: ReadonlyArray<{ readonly closed?: string; readonly grossMicro: string }> } };
  const parts = shut.plan.entries.map((entry, index) => {
    const kept = open[index];
    if (entry.closed !== undefined) return { closed: entry.closed as Digest, gross: amount(BigInt(entry.grossMicro)) };
    if (kept === undefined) throw new Error("the month has no such part");
    return kept;
  });
  return { open: solanaRoot(open), closed: solanaRoot(parts) };
}
