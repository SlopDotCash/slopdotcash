// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import { type Address, decodeFunctionData, decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import type { DepositRecord, ResolutionIntent } from "../../gen/fees__humanCheckResolutions.ts";
import type { Type2 } from "../evm/abi.ts";
import { evmKey } from "../signer/evmKey.ts";

export const humanCheckResolverAbi = [
  {
    type: "function",
    name: "resolve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id", type: "bytes32" },
      { name: "refundRequester", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "deposits",
    stateMutability: "view",
    inputs: [{ name: "id", type: "bytes32" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "requester", type: "address" },
          { name: "openedAt", type: "uint64" },
          { name: "shareBps", type: "uint16" },
          { name: "state", type: "uint8" },
          { name: "checker", type: "address" },
          { name: "assignedAt", type: "uint64" },
          { name: "deliveredAt", type: "uint64" },
          { name: "amount", type: "uint128" },
          { name: "checkId", type: "bytes32" },
          { name: "reportDigest", type: "bytes32" },
          { name: "reasonDigest", type: "bytes32" },
        ],
      },
    ],
  },
] as const;

const word = /^0x[0-9a-f]{64}$/u;
const disputedState = 4;

/** @throws {never} */
export function depositsCalldata(depositId: string): Hex | undefined {
  if (!word.test(depositId)) return undefined;
  return encodeFunctionData({ abi: humanCheckResolverAbi, functionName: "deposits", args: [depositId as Hex] });
}

/** @throws {never} */
export function depositRecordOf(data: Hex): DepositRecord | undefined {
  try {
    const record = decodeFunctionResult({ abi: humanCheckResolverAbi, functionName: "deposits", data });
    if (record.state === 0) return "NotHeld";
    if (record.state === disputedState) return "HeldDisputed";
    return record.state < disputedState ? "HeldOpen" : "HeldSettled";
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function resolveCalldata(intent: ResolutionIntent): Hex | undefined {
  if (!word.test(intent.depositId)) return undefined;
  return encodeFunctionData({ abi: humanCheckResolverAbi, functionName: "resolve", args: [intent.depositId as Hex, intent.refund] });
}

/** @throws {never} */
export function resolveOf(data: Hex): { readonly depositId: string; readonly refund: boolean } | undefined {
  try {
    const call = decodeFunctionData({ abi: humanCheckResolverAbi, data });
    if (call.functionName !== "resolve") return undefined;
    const [id, refund] = call.args;
    return { depositId: id.toLowerCase(), refund };
  } catch {
    return undefined;
  }
}

export interface ResolutionTransaction {
  readonly intent: ResolutionIntent;
  readonly nonce: number;
  readonly gas: bigint;
  readonly maxFeePerGas: bigint;
  readonly maxPriorityFeePerGas: bigint;
}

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
