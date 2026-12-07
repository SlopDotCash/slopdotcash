// spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"
import { type ReviewedPrizeFactory, REVIEWED_PRIZE_FACTORIES, reviewedPrizeFactory } from "@repo/platform/chain/reviewed";
import { encodeFunctionData, parseAbi } from "viem";
import type { Bytes32, EvmAddress, Hex } from "./abi.ts";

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
]);

export type PrizeFactoryGetter = "deployer" | "registrar" | "feeRecipient" | "bindingDelay" | "identityAuthority" | "splitSigner" | "frozen";

export type PrizeVaultGetter = "factory" | "prizeId" | "token" | "owner" | "feeRecipient" | "bindingDelay" | "windowStart" | "windowEnd" | "payoutDeadline" | "rule" | "statedAmount" | "identityAuthority" | "splitSigner";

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
  let masked = hex;
  for (const { start, length } of regions) {
    if (!Number.isInteger(start) || !Number.isInteger(length) || start < 0 || length <= 0 || 2 + (start + length) * 2 > hex.length) return undefined;
    masked = `${masked.slice(0, 2 + start * 2)}${"0".repeat(length * 2)}${masked.slice(2 + (start + length) * 2)}`;
  }
  return masked;
}
