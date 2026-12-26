// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import type { DepositRecord, ResolutionIntent } from "../../gen/fees__humanCheckResolutions.ts";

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
// Mirror of enum State in packages/contracts/evm/src/HumanCheckDeposits.sol;
// the bound and the disputed index derive from the list, not hand-copied.
const depositStates = [
  "None", "Open", "Assigned", "Delivered", "Disputed", "Released",
  "Collected", "Revoked", "Expired", "Refunded", "Split",
] as const;
const disputedState = depositStates.indexOf("Disputed");
const lastState = depositStates.length - 1;

/** @throws {never} */
export function depositsCalldata(depositId: string): Hex | undefined {
  if (!word.test(depositId)) return undefined;
  return encodeFunctionData({ abi: humanCheckResolverAbi, functionName: "deposits", args: [depositId as Hex] });
}

/** @throws {never} */
export function depositRecordOf(data: Hex): DepositRecord | undefined {
  try {
    const record = decodeFunctionResult({ abi: humanCheckResolverAbi, functionName: "deposits", data });
    if (record.state > lastState) return undefined;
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


export interface ResolutionTransaction {
  readonly intent: ResolutionIntent;
  readonly nonce: number;
  readonly gas: bigint;
  readonly maxFeePerGas: bigint;
  readonly maxPriorityFeePerGas: bigint;
}
