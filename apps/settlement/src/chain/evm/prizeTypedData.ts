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
  if (binding.actorId === 0n || isZero(binding.destination) || /^0x0*$/u.test(binding.claimDigest)) throw new RangeError("Invalid binding input");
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
  if (entry.actorId === 0n || entry.gross === 0n || /^0x0*$/u.test(entry.sourceDigest)) throw new RangeError("Invalid prize award");
  checked(entry.actorId, U64_MAX, "Invalid prize award");
  checked(entry.gross, U128_MAX, "Invalid prize award");
  return entry;
}

const leaf = (entry: PrizeAward): Hex => keccak256(encodePacked(["uint8", "uint64", "uint128", "bytes32"], [0, entry.actorId, entry.gross, entry.sourceDigest]));

/** @throws {RangeError} */
export function prizeAwardRoot(entries: ReadonlyArray<PrizeAward>): Hex {
  if (entries.length === 0) throw new RangeError("Invalid prize award list");
  let level: Hex[] = entries.map((entry) => leaf(awardChecked(entry)));
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let index = 0; index < level.length; index += 2) {
      const left = level[index] as Hex;
      const right = level[index + 1];
      next.push(right === undefined ? left : keccak256(encodePacked(["uint8", "bytes32", "bytes32"], [1, left, right])));
    }
    level = next;
  }
  return level[0] as Hex;
}

/** @throws {RangeError} */
export function prizeChunks(entries: ReadonlyArray<PrizeAward>): PrizeAward[][] {
  if (entries.length === 0 || entries.length > PRIZE_CHUNK_MAX * PRIZE_CHUNKS_MAX) throw new RangeError("Invalid prize award list");
  const sorted = entries.map(awardChecked).sort((left, right) => (left.sourceDigest.toLowerCase() < right.sourceDigest.toLowerCase() ? -1 : left.sourceDigest.toLowerCase() > right.sourceDigest.toLowerCase() ? 1 : 0));
  for (let index = 1; index < sorted.length; index++) {
    if ((sorted[index] as PrizeAward).sourceDigest.toLowerCase() === (sorted[index - 1] as PrizeAward).sourceDigest.toLowerCase()) throw new RangeError("Repeated prize source");
  }
  const chunks: PrizeAward[][] = [];
  for (let start = 0; start < sorted.length; start += PRIZE_CHUNK_MAX) chunks.push(sorted.slice(start, start + PRIZE_CHUNK_MAX));
  return chunks;
}

/** @throws {RangeError} */
export function prizeSplitRoot(chunks: PrizeAward[][]): Hex {
  if (chunks.length === 0 || chunks.length > PRIZE_CHUNKS_MAX) throw new RangeError("Invalid prize chunk list");
  const roots = chunks.map((chunk) => {
    if (chunk.length > PRIZE_CHUNK_MAX) throw new RangeError("Invalid prize chunk list");
    return prizeAwardRoot(chunk);
  });
  return keccak256(encodePacked(roots.map(() => "bytes32" as const), roots));
}

/** @throws {RangeError} */
export function prizeSplitDigest(chainId: bigint, vault: EvmAddress, split: PrizeSplit): Hex {
  checked(split.total, U128_MAX, "Invalid prize split");
  checked(BigInt(split.count), U32_MAX, "Invalid prize split");
  checked(BigInt(split.round), U32_MAX, "Invalid prize split");
  return hashTypedData({ domain: prizeDomain(chainId, vault), types: SPLIT_TYPES, primaryType: "PrizeSplit", message: split });
}

/** @throws {RangeError} */
export function prizePicksDigest(chainId: bigint, vault: EvmAddress, picks: PrizePicks): Hex {
  checked(picks.total, U128_MAX, "Invalid prize picks");
  checked(BigInt(picks.count), U32_MAX, "Invalid prize picks");
  checked(BigInt(picks.batch), U32_MAX, "Invalid prize picks");
  return hashTypedData({ domain: prizeDomain(chainId, vault), types: PICKS_TYPES, primaryType: "PrizePicks", message: picks });
}
