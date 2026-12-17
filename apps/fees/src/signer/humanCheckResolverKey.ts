// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import type { Address, Hex } from "viem";
import type { Type2 } from "../evm/abi.ts";
import { type ResolutionTransaction, resolveCalldata } from "../humanChecks/abi.ts";
import { evmKey } from "./evmKey.ts";

export interface HumanCheckResolverKey {
  readonly address: Address;
  /** @throws {never} */
  sign(transaction: ResolutionTransaction): Promise<Hex | undefined>;
}

/** @throws {never} */
export function humanCheckResolverKey(secret: string): HumanCheckResolverKey | undefined {
  const key = evmKey(secret);
  if (key === undefined) return undefined;
  return {
    address: key.address,
    sign: async (transaction) => {
      if (!Number.isSafeInteger(transaction.nonce) || transaction.nonce < 0 || transaction.gas <= 0n || transaction.maxFeePerGas < 0n || transaction.maxPriorityFeePerGas < 0n || transaction.maxPriorityFeePerGas > transaction.maxFeePerGas || transaction.intent.chainId <= 0) return undefined;
      const data = resolveCalldata(transaction.intent);
      if (data === undefined) return undefined;
      const signed: Type2 = {
        chainId: transaction.intent.chainId,
        nonce: transaction.nonce,
        to: transaction.intent.contract as Address,
        data,
        value: 0n,
        gas: transaction.gas,
        maxFeePerGas: transaction.maxFeePerGas,
        maxPriorityFeePerGas: transaction.maxPriorityFeePerGas,
      };
      return key.sign(signed);
    },
  };
}
