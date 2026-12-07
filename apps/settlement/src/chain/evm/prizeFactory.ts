// spec/contracts/evmPrize.md, "Story: Create a prize vault"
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

export const PRIZE_VAULT_IMMUTABLES = ["factory", "prizeId", "token", "owner", "feeRecipient", "bindingDelay", "windowStart", "windowEnd", "payoutDeadline", "rule", "statedAmount"] as const satisfies ReadonlyArray<PrizeVaultGetter>;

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
export function maskedCode(code: string, immutableWords: ReadonlyArray<string>): string {
  let masked = code.toLowerCase();
  for (const word of new Set(immutableWords.map((value) => value.toLowerCase().replace(/^0x/u, "")))) {
    if (!/^[0-9a-f]{64}$/u.test(word) || /^0+$/u.test(word)) continue;
    const zeros = "0".repeat(64);
    let from = 2;
    for (let at = masked.indexOf(word, from); at !== -1; at = masked.indexOf(word, from)) {
      if (at % 2 === 0) {
        masked = masked.slice(0, at) + zeros + masked.slice(at + 64);
        from = at + 64;
      } else from = at + 1;
    }
  }
  return masked;
}
