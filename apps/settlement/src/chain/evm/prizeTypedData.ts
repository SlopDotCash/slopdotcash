import { encodePacked, hashTypedData, keccak256 } from "viem";
import { type EvmAddress, type Hex, U128_MAX, U32_MAX, U64_MAX, checked, isZero } from "./abi.ts";

export const PRIZE_DOMAIN_NAME = "SlopPrizeVault";
export const PRIZE_DOMAIN_VERSION = "1";
export const PRIZE_CHUNK_MAX = 50;
export const PRIZE_CHUNKS_MAX = 10;

export interface PrizeAward {
  readonly actorId: bigint;
  readonly gross: bigint;
  readonly sourceDigest: Hex;
}

export interface PrizeBinding {
  readonly actorId: bigint;
  readonly destination: EvmAddress;
  readonly expectedVersion: bigint;
  readonly claimDigest: Hex;
  readonly expiresAt: bigint;
}

export interface PrizeSplit {
  readonly root: Hex;
  readonly total: bigint;
  readonly count: number;
  readonly round: number;
}

export interface PrizePicks {
  readonly root: Hex;
  readonly total: bigint;
  readonly count: number;
  readonly batch: number;
}

const BINDING_TYPES = {
  DestinationBinding: [
    { name: "actorId", type: "uint64" },
    { name: "destination", type: "address" },
    { name: "expectedVersion", type: "uint64" },
    { name: "claimDigest", type: "bytes32" },
    { name: "expiresAt", type: "uint64" },
  ],
} as const;

const SPLIT_TYPES = {
  PrizeSplit: [
    { name: "root", type: "bytes32" },
    { name: "total", type: "uint128" },
    { name: "count", type: "uint32" },
    { name: "round", type: "uint32" },
  ],
} as const;

const PICKS_TYPES = {
  PrizePicks: [
    { name: "root", type: "bytes32" },
    { name: "total", type: "uint128" },
    { name: "count", type: "uint32" },
    { name: "batch", type: "uint32" },
  ],
} as const;

/** @throws {RangeError} */
export function prizeDomain(chainId: bigint, vault: EvmAddress) {
  if (chainId === 0n) throw new RangeError("Invalid prize domain");
  checked(chainId, U64_MAX, "Invalid prize domain");
  return { name: PRIZE_DOMAIN_NAME, version: PRIZE_DOMAIN_VERSION, chainId, verifyingContract: vault } as const;
}

/** @throws {RangeError} */
export function prizeBindingTypedData(chainId: bigint, vault: EvmAddress, binding: PrizeBinding) {
  if (binding.actorId === 0n || isZero(binding.destination) || !BYTES32.test(binding.claimDigest) || /^0x0*$/u.test(binding.claimDigest)) throw new RangeError("Invalid binding input");
  for (const value of [binding.actorId, binding.expectedVersion, binding.expiresAt]) checked(value, U64_MAX, "Invalid uint64 input");
  return {
    domain: prizeDomain(chainId, vault),
    types: BINDING_TYPES,
    primaryType: "DestinationBinding",
    message: { actorId: binding.actorId, destination: binding.destination, expectedVersion: binding.expectedVersion, claimDigest: binding.claimDigest, expiresAt: binding.expiresAt },
  } as const;
}

/** @throws {RangeError} */
function awardChecked(entry: PrizeAward): PrizeAward {
  if (entry.actorId === 0n || entry.gross === 0n || !BYTES32.test(entry.sourceDigest) || /^0x0*$/u.test(entry.sourceDigest)) throw new RangeError("Invalid prize award");
  checked(entry.actorId, U64_MAX, "Invalid prize award");
  checked(entry.gross, U128_MAX, "Invalid prize award");
  return entry;
}

const BYTES32 = /^0x[0-9a-fA-F]{64}$/u;

const source = (entry: PrizeAward): string => entry.sourceDigest.toLowerCase();

const leaf = (entry: PrizeAward): Hex => keccak256(encodePacked(["uint8", "uint64", "uint128", "bytes32"], [0, entry.actorId, entry.gross, entry.sourceDigest]));

/** @throws {RangeError} */
export function prizeAwardRoot(entries: ReadonlyArray<PrizeAward>): Hex {
  if (entries.length === 0) throw new RangeError("Invalid prize award list");
  let level: Hex[] = entries.map((entry) => leaf(awardChecked(entry)));
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let index = 0; index < level.length; index += 2) {
      const left = level[index];
      const right = level[index + 1];
      if (left === undefined) throw new RangeError("Invalid prize award list");
      next.push(right === undefined ? left : keccak256(encodePacked(["uint8", "bytes32", "bytes32"], [1, left, right])));
    }
    level = next;
  }
  const [root] = level;
  if (root === undefined) throw new RangeError("Invalid prize award list");
  return root;
}

/** @throws {RangeError} */
export function prizeChunks(entries: ReadonlyArray<PrizeAward>): PrizeAward[][] {
  if (entries.length === 0 || entries.length > PRIZE_CHUNK_MAX * PRIZE_CHUNKS_MAX) throw new RangeError("Invalid prize award list");
  const sorted = entries.map(awardChecked).sort((left, right) => (source(left) < source(right) ? -1 : source(left) > source(right) ? 1 : 0));
  const chunks: PrizeAward[][] = [];
  for (let start = 0; start < sorted.length; start += PRIZE_CHUNK_MAX) chunks.push(sorted.slice(start, start + PRIZE_CHUNK_MAX));
  prizeChunksChecked(chunks);
  return chunks;
}

/** @throws {RangeError} */
function prizeChunksChecked(chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>): void {
  if (chunks.length === 0 || chunks.length > PRIZE_CHUNKS_MAX) throw new RangeError("Invalid prize chunk list");
  let previous = "";
  for (const chunk of chunks) {
    if (chunk.length === 0 || chunk.length > PRIZE_CHUNK_MAX) throw new RangeError("Invalid prize chunk list");
    for (const entry of chunk) {
      awardChecked(entry);
      if (source(entry) <= previous) throw new RangeError("Prize sources must strictly increase");
      previous = source(entry);
    }
  }
}

/** @throws {RangeError} */
export function prizeSplitRoot(chunks: ReadonlyArray<ReadonlyArray<PrizeAward>>): Hex {
  prizeChunksChecked(chunks);
  const roots = chunks.map((chunk) => prizeAwardRoot(chunk));
  return keccak256(encodePacked(roots.map(() => "bytes32" as const), roots));
}

/** @throws {RangeError} */
export function prizeSplitDigest(chainId: bigint, vault: EvmAddress, split: PrizeSplit): Hex {
  if (!BYTES32.test(split.root) || /^0x0*$/u.test(split.root)) throw new RangeError("Invalid prize split");
  checked(split.total, U128_MAX, "Invalid prize split");
  checked(BigInt(split.count), U32_MAX, "Invalid prize split");
  checked(BigInt(split.round), U32_MAX, "Invalid prize split");
  return hashTypedData({ domain: prizeDomain(chainId, vault), types: SPLIT_TYPES, primaryType: "PrizeSplit", message: split });
}

/** @throws {RangeError} */
export function prizePicksDigest(chainId: bigint, vault: EvmAddress, picks: PrizePicks): Hex {
  if (!BYTES32.test(picks.root) || /^0x0*$/u.test(picks.root)) throw new RangeError("Invalid prize picks");
  checked(picks.total, U128_MAX, "Invalid prize picks");
  checked(BigInt(picks.count), U32_MAX, "Invalid prize picks");
  checked(BigInt(picks.batch), U32_MAX, "Invalid prize picks");
  return hashTypedData({ domain: prizeDomain(chainId, vault), types: PICKS_TYPES, primaryType: "PrizePicks", message: picks });
}
