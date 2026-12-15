// spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/contracts/evmPrize.md, "Anyone proposes the split signer's attested split once the window has ended, at least 72 hours before the backstop, and only a split that will commit"
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { type Bytes32, type EvmAddress, type Hex, U64_MAX, U128_MAX, bytes32, isZero } from "./abi.ts";
import { type PrizeAward, PRIZE_CHUNK_MAX, PRIZE_CHUNKS_MAX, prizeAwardRoot, prizeChunks, prizePicksDigest, prizeSplitDigest, prizeSplitRoot } from "./prizeTypedData.ts";

const stateAbi = parseAbi([
  "function split() view returns (bytes32 root, uint128 total, uint32 count, uint32 round, uint64 proposedAt, bool objected, bool committed)",
  "function splitChunks() view returns (uint8 chunks, uint16 committedChunks, bool voided)",
  "function picksBatches() view returns (uint32)",
  "function objectionUsed() view returns (bool)",
  "function consumedSources(bytes32 sourceDigest) view returns (bool)",
  "function freeBalance() view returns (uint128)",
  "function totalDeposited() view returns (uint128)",
  "function splitChunkRoot(uint256 index) view returns (bytes32)",
  "function reclaimed(bytes32 id) view returns (bool)",
  "function payableBinding(uint64 actorId) view returns (address destination, uint64 version)",
  "function proposeSplit((uint64 actorId,uint128 gross,bytes32 sourceDigest)[][] chunks, bytes attestation)",
  "function commitSplitChunk(uint256 index, (uint64 actorId,uint128 gross,bytes32 sourceDigest)[] chunk)",
]);

export interface PrizeSplitState {
  readonly round: number;
  readonly proposedAt: bigint;
  readonly chunks: number;
  readonly objected: boolean;
  readonly committed: boolean;
  readonly committedChunks: number;
  readonly voided: boolean;
}

export interface PrizeListPlan {
  readonly chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>;
  readonly total: bigint;
  readonly count: number;
  readonly digest: Hex;
}

export const PRIZE_SPLIT_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "split" });
export const PRIZE_SPLIT_CHUNKS_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "splitChunks" });
export const PRIZE_PICKS_BATCHES_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "picksBatches" });
export const PRIZE_FREE_BALANCE_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "freeBalance" });
export const PRIZE_TOTAL_DEPOSITED_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "totalDeposited" });
export const PRIZE_OBJECTION_USED_CALL: Hex = encodeFunctionData({ abi: stateAbi, functionName: "objectionUsed" });

/** @throws {never} */
export function consumedSourceCall(source: Bytes32): Hex {
  return encodeFunctionData({ abi: stateAbi, functionName: "consumedSources", args: [source] });
}

/** @throws {never} */
export function decodePrizeSplit(split: Hex, chunks: Hex): PrizeSplitState | undefined {
  try {
    const [root, total, awards, round, proposedAt, objected, committed] = decodeFunctionResult({ abi: stateAbi, functionName: "split", data: split });
    const [count, committedChunks, voided] = decodeFunctionResult({ abi: stateAbi, functionName: "splitChunks", data: chunks });
    const fullMask = (1 << count) - 1;
    const wellFormed = round === 0
      ? isZero(root as Bytes32) && total === 0n && awards === 0 && proposedAt === 0n && !objected && !committed && !voided && count === 0 && committedChunks === 0
      : !isZero(root as Bytes32) && total > 0n && awards > 0 && awards <= count * PRIZE_CHUNK_MAX && proposedAt > 0n
        && count >= 1 && count <= PRIZE_CHUNKS_MAX && (committedChunks & ~fullMask) === 0
        && committed === (committedChunks === fullMask)
        && !(objected && voided) && !((objected || voided) && committedChunks !== 0);
    return wellFormed ? { round, proposedAt, chunks: count, objected, committed, committedChunks, voided } : undefined;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function splitChunkRootCall(index: number): Hex {
  return encodeFunctionData({ abi: stateAbi, functionName: "splitChunkRoot", args: [BigInt(index)] });
}

/** @throws {never} */
export function decodeChunkRoot(data: Hex): Hex | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "splitChunkRoot", data }).toLowerCase() as Hex;
  } catch {
    return undefined;
  }
}

export interface PayableBinding {
  readonly destination: EvmAddress;
  readonly version: bigint;
}

/** @throws {never} */
export function payableBindingCall(actorId: bigint): Hex {
  try {
    return encodeFunctionData({ abi: stateAbi, functionName: "payableBinding", args: [actorId] });
  } catch {
    return "0x";
  }
}

/** @throws {never} */
export function decodePayableBinding(data: Hex): PayableBinding | undefined {
  try {
    const [destination, version] = decodeFunctionResult({ abi: stateAbi, functionName: "payableBinding", data });
    return { destination: destination.toLowerCase() as EvmAddress, version };
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function reclaimedCall(id: Bytes32): Hex {
  return encodeFunctionData({ abi: stateAbi, functionName: "reclaimed", args: [id] });
}

/** @throws {never} */
export function decodeReclaimed(data: Hex): boolean | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "reclaimed", data });
  } catch {
    return undefined;
  }
}

const entriesOf = (chunk: ReadonlyArray<PrizeAward>) => chunk.map((entry) => ({ actorId: entry.actorId, gross: entry.gross, sourceDigest: entry.sourceDigest }));

/** @throws {RangeError} */
export function proposeSplitCalldata(chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>, attestation: Hex): Hex {
  prizeSplitRoot(chunks);
  return encodeFunctionData({ abi: stateAbi, functionName: "proposeSplit", args: [chunks.map(entriesOf), attestation] });
}

/** @throws {RangeError} */
export function commitSplitChunkCalldata(index: number, chunk: ReadonlyArray<PrizeAward>): Hex {
  prizeAwardRoot(chunk);
  return encodeFunctionData({ abi: stateAbi, functionName: "commitSplitChunk", args: [BigInt(index), entriesOf(chunk)] });
}

/** @throws {never} */
export function decodeObjectionUsed(data: Hex): boolean | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "objectionUsed", data });
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function decodePicksBatches(data: Hex): number | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "picksBatches", data });
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function decodeConsumed(data: Hex): boolean | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "consumedSources", data });
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function decodeFreeBalance(data: Hex): bigint | undefined {
  try {
    return decodeFunctionResult({ abi: stateAbi, functionName: "freeBalance", data });
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function prizeListPlan(chainId: bigint, vault: EvmAddress, kind: "split" | "picks", sequence: number, entries: ReadonlyArray<PrizeAward>): PrizeListPlan | undefined {
  try {
    const chunks = prizeChunks(entries.map((entry) => ({ ...entry, sourceDigest: entry.sourceDigest.toLowerCase() as Hex })));
    const total = entries.reduce((sum, entry) => sum + entry.gross, 0n);
    const count = entries.length;
    if (kind === "split") return { chunks, total, count, digest: prizeSplitDigest(chainId, vault, { root: prizeSplitRoot(chunks), total, count, round: sequence }) };
    const [chunk] = chunks;
    if (chunk === undefined || chunks.length !== 1 || chunk.length > PRIZE_CHUNK_MAX) return undefined;
    return { chunks, total, count, digest: prizePicksDigest(chainId, vault, { root: prizeAwardRoot(chunk), total, count, batch: sequence }) };
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function wholeAmount(value: unknown, maximum: bigint): bigint | undefined {
  const text = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : typeof value === "string" ? value : "";
  if (!/^[1-9][0-9]{0,38}$/u.test(text)) return undefined;
  const parsed = BigInt(text);
  return parsed <= maximum ? parsed : undefined;
}

/** @throws {never} */
export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface ParsedEntries {
  readonly awards: ReadonlyArray<PrizeAward>;
  readonly reasons: ReadonlyArray<string | undefined>;
}

/** @throws {never} */
export function parsedAwards(text: string): ParsedEntries | undefined {
  const entries = parsedJson(text);
  if (!Array.isArray(entries) || entries.length === 0) return undefined;
  const awards: PrizeAward[] = [];
  const reasons: (string | undefined)[] = [];
  for (const entry of entries) {
    if (!isRecord(entry)) return undefined;
    const actorId = wholeAmount(entry.actorId, U64_MAX);
    const gross = wholeAmount(entry.gross, U128_MAX);
    const source = typeof entry.sourceDigest === "string" ? bytes32(entry.sourceDigest) : undefined;
    if (actorId === undefined || gross === undefined || source === undefined || /^0x0*$/u.test(source)) return undefined;
    if (entry.reason !== undefined && typeof entry.reason !== "string") return undefined;
    awards.push({ actorId, gross, sourceDigest: source });
    reasons.push(entry.reason);
  }
  return { awards, reasons };
}



export interface PublishedAward {
  readonly actorId: string;
  readonly gross: string;
  readonly sourceDigest: string;
  readonly reason?: string;
}

/** @throws {never} */
export function publishedChunks(text: string): ReadonlyArray<ReadonlyArray<PublishedAward>> | undefined {
  const parsed = parsedAwards(text);
  if (parsed === undefined) return undefined;
  const reasons = new Map(parsed.awards.map((award, index) => [award.sourceDigest.toLowerCase(), parsed.reasons[index]]));
  try {
    return prizeChunks(parsed.awards).map((chunk) =>
      chunk.map((award) => {
        const base = { actorId: award.actorId.toString(), gross: award.gross.toString(), sourceDigest: award.sourceDigest.toLowerCase() };
        const reason = reasons.get(base.sourceDigest);
        return reason === undefined ? base : { ...base, reason };
      }),
    );
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function attestedEntries(chunks: ReadonlyArray<ReadonlyArray<{ readonly actorId: unknown; readonly gross: unknown; readonly sourceDigest: unknown }>>): ReadonlyArray<PrizeAward> | undefined {
  const awards: PrizeAward[] = [];
  for (const chunk of chunks) {
    for (const entry of chunk) {
      const actorId = wholeAmount(entry.actorId, U64_MAX);
      const gross = wholeAmount(entry.gross, U128_MAX);
      const source = typeof entry.sourceDigest === "string" ? bytes32(entry.sourceDigest) : undefined;
      if (actorId === undefined || gross === undefined || source === undefined || /^0x0*$/u.test(source)) return undefined;
      awards.push({ actorId, gross, sourceDigest: source.toLowerCase() as Hex });
    }
  }
  return awards.length === 0 ? undefined : awards;
}

/** @throws {never} */
export function chunkRootOf(chunk: ReadonlyArray<PrizeAward>): Hex | undefined {
  try {
    return prizeAwardRoot(chunk).toLowerCase() as Hex;
  } catch {
    return undefined;
  }
}
