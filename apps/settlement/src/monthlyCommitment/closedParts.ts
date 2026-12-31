// spec/settlement/payoutHoldGate.md, "A signed month is published with a held account's part closed"
import { type Bytes32, bytes32 } from "../chain/evm/abi.ts";
import { monthlyLeaf } from "../chain/evm/monthlyRoot.ts";
import { leafNode } from "../chain/solana/allocationRoot.ts";
import { type Digest, digest, u64 } from "../chain/solana/bytes.ts";
import { parseBaseUnits } from "../kernels/amounts.ts";

type Fields = Readonly<Record<string, unknown>>;

/** @throws {never} */
function fieldsOf(value: unknown): Fields | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : undefined;
}

/** @throws {RangeError} */
export function partPrint(family: string, githubUserId: string, grossMicro: string, source: string): Bytes32 | Digest {
  const actor = parseBaseUnits(githubUserId);
  const gross = parseBaseUnits(grossMicro);
  if (actor === undefined || gross === undefined) throw new RangeError("Invalid monthly part");
  if (family === "evm") {
    const sourceDigest = bytes32(source);
    if (sourceDigest === undefined) throw new RangeError("Invalid monthly part");
    return monthlyLeaf({ actor, gross, sourceDigest });
  }
  const [account, amount, origin] = [u64(actor), u64(gross), digest(source.replace(/^0x/u, "").toLowerCase())];
  if (family !== "solana" || account === undefined || amount === undefined || origin === undefined) throw new RangeError("Invalid monthly part");
  return leafNode({ actor: account, gross: amount, source: origin }).hash;
}

export type PublishedPart = { readonly githubUserId: string; readonly grossMicro: string; readonly sourceDigest: string } | { readonly closed: string; readonly grossMicro: string };

/** @throws {RangeError} */
export function partsOf(family: string, entries: ReadonlyArray<PublishedPart>): ReadonlyArray<string> {
  return entries.map((entry) => `${("closed" in entry ? entry.closed : partPrint(family, entry.githubUserId, entry.grossMicro, entry.sourceDigest)).toLowerCase()}:${entry.grossMicro}`);
}

/** @throws {never} */
export function partsWithin(asked: ReadonlyArray<string>, kept: ReadonlyArray<string>): boolean {
  const counts = new Map<string, number>();
  for (const part of kept) counts.set(part, (counts.get(part) ?? 0) + 1);
  for (const part of asked) {
    const left = counts.get(part) ?? 0;
    if (left === 0) return false;
    counts.set(part, left - 1);
  }
  return true;
}

/** @throws {RangeError} */
function closedPlan(value: unknown, closes: (githubUserId: string, sourceDigest: string) => boolean): unknown {
  const plan = fieldsOf(value);
  if (plan === undefined || !Array.isArray(plan.entries)) throw new RangeError("Invalid monthly plan");
  const entries = plan.entries.map((item: unknown) => {
    const entry = fieldsOf(item);
    if (entry !== undefined && typeof entry.closed === "string" && typeof entry.grossMicro === "string") return { closed: entry.closed.toLowerCase(), grossMicro: entry.grossMicro };
    if (entry === undefined || typeof entry.githubUserId !== "string" || typeof entry.grossMicro !== "string" || typeof entry.sourceDigest !== "string") throw new RangeError("Invalid monthly part");
    if (!closes(entry.githubUserId, entry.sourceDigest.replace(/^0x/u, "").toLowerCase())) return entry;
    return { closed: partPrint(String(plan.family), entry.githubUserId, entry.grossMicro, entry.sourceDigest), grossMicro: entry.grossMicro };
  });
  return { ...plan, entries };
}

/** @throws {RangeError} */
export function withClosedParts(value: unknown, closes: (githubUserId: string, sourceDigest: string) => boolean): unknown {
  const authorization = fieldsOf(value);
  if (authorization === undefined) throw new RangeError("Invalid monthly authorization");
  const legacy = fieldsOf(authorization.legacyAuthorization);
  return {
    ...authorization,
    plan: closedPlan(authorization.plan, closes),
    ...(legacy === undefined ? {} : { legacyAuthorization: { ...legacy, plan: closedPlan(legacy.plan, closes) } }),
  };
}

/** @throws {RangeError} */
export function everyPartClosed(value: unknown): unknown {
  return withClosedParts(value, () => true);
}
