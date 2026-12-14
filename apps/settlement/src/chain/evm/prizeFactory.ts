// spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"
import { type ReviewedPrizeFactory, REVIEWED_PRIZE_FACTORIES, reviewedPrizeFactory } from "@repo/platform/chain/reviewed";
import { encodeFunctionData, parseAbi, toEventSelector } from "viem";
import { type Bytes32, type EvmAddress, type Hex, wordAddress } from "./abi.ts";

export { REVIEWED_PRIZE_FACTORIES, reviewedPrizeFactory, type ReviewedPrizeFactory };

export const prizeFactoryAbi = parseAbi([
  "function deployer() view returns (address)",
  "function registrar() view returns (address)",
  "function feeRecipient() view returns (address)",
  "function bindingDelay() view returns (uint64)",
  "function identityAuthority() view returns (address)",
  "function splitSigner() view returns (address)",
  "function frozen() view returns (bool)",
  "function vaults(address owner, bytes32 prizeId) view returns (address)",
  "function createPrize(bytes32 prizeId, address token, uint64 windowStart, uint64 windowEnd, uint64 payoutDeadline, uint8 rule, uint128 statedAmount) returns (address)",
  "function freeze()",
  "function unfreeze()",
  "event PrizeCreated(bytes32 indexed prizeId, address indexed vault, address indexed owner, address token, uint64 windowEnd, uint8 rule)",
]);

export const prizeVaultAbi = parseAbi([
  "function factory() view returns (address)",
  "function prizeId() view returns (bytes32)",
  "function token() view returns (address)",
  "function owner() view returns (address)",
  "function feeRecipient() view returns (address)",
  "function bindingDelay() view returns (uint64)",
  "function windowStart() view returns (uint64)",
  "function windowEnd() view returns (uint64)",
  "function payoutDeadline() view returns (uint64)",
  "function rule() view returns (uint8)",
  "function statedAmount() view returns (uint128)",
  "function identityAuthority() view returns (address)",
  "function splitSigner() view returns (address)",
  "function withdrawableNow() view returns (bool)",
  "function deposit(uint128 amount) payable",
  "struct PrizeAward { uint64 actorId; uint128 gross; bytes32 sourceDigest; }",
  "function commitPicks(PrizeAward[] entries, uint32 batch, bytes attestation)",
  "function objectSplit()",
  "function withdrawUnused(uint128 gross)",
]);

export interface PrizeAwardEntry {
  readonly actorId: bigint;
  readonly gross: bigint;
  readonly sourceDigest: Hex;
}

export type PrizeFactoryGetter = "deployer" | "registrar" | "feeRecipient" | "bindingDelay" | "identityAuthority" | "splitSigner" | "frozen";

export type PrizeVaultGetter = "factory" | "prizeId" | "token" | "owner" | "feeRecipient" | "bindingDelay" | "windowStart" | "windowEnd" | "payoutDeadline" | "rule" | "statedAmount" | "identityAuthority" | "splitSigner" | "withdrawableNow";

/** @throws {never} */
export function prizeFactoryGetter(name: PrizeFactoryGetter): Hex {
  return encodeFunctionData({ abi: prizeFactoryAbi, functionName: name });
}

/** @throws {never} */
export function prizeVaultGetter(name: PrizeVaultGetter): Hex {
  return encodeFunctionData({ abi: prizeVaultAbi, functionName: name });
}

/** @throws {never} */
export function prizeVaultsCall(owner: EvmAddress, prizeId: Bytes32): Hex {
  return encodeFunctionData({ abi: prizeFactoryAbi, functionName: "vaults", args: [owner, prizeId] });
}

/** @throws {never} */
export function createPrizeCalldata(prize: { readonly prizeId: Bytes32; readonly token: EvmAddress; readonly windowStart: bigint; readonly windowEnd: bigint; readonly payoutDeadline: bigint; readonly rule: 0 | 1; readonly statedAmount: bigint }): Hex {
  return encodeFunctionData({ abi: prizeFactoryAbi, functionName: "createPrize", args: [prize.prizeId, prize.token, prize.windowStart, prize.windowEnd, prize.payoutDeadline, prize.rule, prize.statedAmount] });
}

/** @throws {RangeError} */
export function depositCalldata(amount: bigint): Hex {
  return encodeFunctionData({ abi: prizeVaultAbi, functionName: "deposit", args: [amount] });
}

/** @throws {RangeError} */
export function commitPicksCalldata(batch: number, entries: ReadonlyArray<PrizeAwardEntry>, attestation: Hex): Hex {
  return encodeFunctionData({ abi: prizeVaultAbi, functionName: "commitPicks", args: [entries.map(({ actorId, gross, sourceDigest }) => ({ actorId, gross, sourceDigest })), batch, attestation] });
}

/** @throws {never} */
export function objectSplitCalldata(): Hex {
  return encodeFunctionData({ abi: prizeVaultAbi, functionName: "objectSplit" });
}

/** @throws {RangeError} */
export function withdrawUnusedCalldata(gross: bigint): Hex {
  return encodeFunctionData({ abi: prizeVaultAbi, functionName: "withdrawUnused", args: [gross] });
}

/** @throws {never} */
export function freezeCalldata(): Hex {
  return encodeFunctionData({ abi: prizeFactoryAbi, functionName: "freeze" });
}

/** @throws {never} */
export function unfreezeCalldata(): Hex {
  return encodeFunctionData({ abi: prizeFactoryAbi, functionName: "unfreeze" });
}

/** @throws {never} */
export function maskedCode(code: string, regions: ReadonlyArray<{ readonly start: number; readonly length: number }>): string | undefined {
  const hex = code.toLowerCase();
  if (!/^0x(?:[0-9a-f]{2})*$/u.test(hex)) return undefined;
  let masked = hex;
  for (const { start, length } of regions) {
    if (!Number.isInteger(start) || !Number.isInteger(length) || start < 0 || length <= 0 || 2 + (start + length) * 2 > hex.length) return undefined;
    masked = `${masked.slice(0, 2 + start * 2)}${"0".repeat(length * 2)}${masked.slice(2 + (start + length) * 2)}`;
  }
  return masked;
}

export const PRIZE_CREATED_TOPIC: Hex = toEventSelector("PrizeCreated(bytes32,address,address,address,uint64,uint8)");

export interface PrizeLog {
  readonly address: string;
  readonly topics: ReadonlyArray<string>;
}

/** @throws {never} */
export function prizeCreatedIn(logs: ReadonlyArray<PrizeLog>, factory: EvmAddress, prizeId: Bytes32): { readonly vault: EvmAddress; readonly owner: EvmAddress } | undefined {
  const created = logs.filter((log) => log.address.toLowerCase() === factory.toLowerCase() && log.topics[0]?.toLowerCase() === PRIZE_CREATED_TOPIC && log.topics[1]?.toLowerCase() === prizeId.toLowerCase());
  const [log] = created;
  if (created.length !== 1 || log === undefined) return undefined;
  const vault = wordAddress((log.topics[2] ?? "").slice(2).toLowerCase());
  const owner = wordAddress((log.topics[3] ?? "").slice(2).toLowerCase());
  return vault === undefined || owner === undefined ? undefined : { vault, owner };
}
