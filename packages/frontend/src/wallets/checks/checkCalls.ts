// spec/slopbot/humanChecks.md, "A payout the token refuses is credited inside the contract and shown as credited, never as paid, until its withdrawal is finalized"; spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"; spec/contracts/humanCheckDeposits.md, "Before delivery the requester assigns a checker and may revoke at once for the whole fee"; spec/contracts/humanCheckDeposits.md, "After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split"
import { encodeFunctionData, parseAbi } from "viem";
import type { Call } from "../owner/evmCalls.ts";

export type CheckAction =
  | { readonly kind: "assign"; readonly checker: string }
  | { readonly kind: "revoke" }
  | { readonly kind: "reopen" }
  | { readonly kind: "deliver"; readonly reportDigest: string }
  | { readonly kind: "release" }
  | { readonly kind: "dispute"; readonly reasonDigest: string }
  | { readonly kind: "collect" }
  | { readonly kind: "withdrawCredit"; readonly payee: string };

const depositsAbi = parseAbi([
  "function deposit(bytes32 checkId, uint128 amount, uint16 shareBps) returns (bytes32)",
  "function assignChecker(bytes32 id, address checker)",
  "function reopen(bytes32 id)",
  "function revoke(bytes32 id)",
  "function deliver(bytes32 id, bytes32 reportDigest)",
  "function release(bytes32 id)",
  "function dispute(bytes32 id, bytes32 reasonDigest)",
  "function collect(bytes32 id)",
  "function withdrawCredit(address payee)",
  "function depositsPaused() view returns (bool)",
]);

const word = /^0x[0-9a-f]{64}$/u;
const address = /^0x[0-9a-f]{40}$/u;
const zeroAddress = `0x${"0".repeat(40)}`;
const uint128Max = (1n << 128n) - 1n;

type Hex = `0x${string}`;

/** @throws {never} */
export function isWord(value: string): value is Hex {
  return word.test(value);
}

/** @throws {never} */
export function isAddress(value: string): value is Hex {
  return address.test(value);
}

function isPartyAddress(value: string): value is Hex {
  return isAddress(value) && value !== zeroAddress;
}

/** @throws {never} */
export function pausedData(): string {
  return encodeFunctionData({ abi: depositsAbi, functionName: "depositsPaused" });
}

/** @throws {never} */
export function depositCall(contract: string, checkId: string, amount: bigint, shareBps: number): Call | undefined {
  if (!isPartyAddress(contract) || !isWord(checkId) || amount <= 0n || amount > uint128Max || !Number.isInteger(shareBps) || shareBps <= 0 || shareBps > 10_000) return undefined;
  return { to: contract, data: encodeFunctionData({ abi: depositsAbi, functionName: "deposit", args: [checkId, amount, shareBps] }), value: "0x0" };
}

/** @throws {never} */
function dataOf(depositId: Hex, action: CheckAction): string | undefined {
  switch (action.kind) {
    case "assign":
      return isPartyAddress(action.checker) ? encodeFunctionData({ abi: depositsAbi, functionName: "assignChecker", args: [depositId, action.checker] }) : undefined;
    case "deliver":
      return isWord(action.reportDigest) ? encodeFunctionData({ abi: depositsAbi, functionName: "deliver", args: [depositId, action.reportDigest] }) : undefined;
    case "dispute":
      return isWord(action.reasonDigest) ? encodeFunctionData({ abi: depositsAbi, functionName: "dispute", args: [depositId, action.reasonDigest] }) : undefined;
    case "withdrawCredit":
      return isPartyAddress(action.payee) ? encodeFunctionData({ abi: depositsAbi, functionName: "withdrawCredit", args: [action.payee] }) : undefined;
    case "revoke":
    case "reopen":
    case "release":
    case "collect":
      return encodeFunctionData({ abi: depositsAbi, functionName: action.kind, args: [depositId] });
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function actionCall(contract: string, depositId: string, action: CheckAction): Call | undefined {
  if (!isPartyAddress(contract) || !isWord(depositId)) return undefined;
  const data = dataOf(depositId, action);
  return data === undefined ? undefined : { to: contract, data, value: "0x0" };
}
