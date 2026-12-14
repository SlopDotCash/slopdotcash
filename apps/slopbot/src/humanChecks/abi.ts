// spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"; spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import type { Abi } from "@repo/platform/chain/evm";

const id = { type: "bytes32", name: "id", indexed: true } as const;

export const humanCheckDepositsAbi = [
  {
    type: "event",
    name: "Deposited",
    inputs: [
      id,
      { type: "bytes32", name: "checkId", indexed: true },
      { type: "address", name: "requester", indexed: true },
      { type: "uint128", name: "amount", indexed: false },
      { type: "uint16", name: "shareBps", indexed: false },
    ],
  },
  { type: "event", name: "CheckerAssigned", inputs: [id, { type: "address", name: "checker", indexed: true }] },
  { type: "event", name: "Reopened", inputs: [id] },
  { type: "event", name: "Revoked", inputs: [id, { type: "uint128", name: "amount", indexed: false }] },
  { type: "event", name: "Expired", inputs: [id, { type: "uint128", name: "amount", indexed: false }] },
  { type: "event", name: "Delivered", inputs: [id, { type: "bytes32", name: "reportDigest", indexed: false }] },
  {
    type: "event",
    name: "Released",
    inputs: [id, { type: "uint256", name: "checkerAmount", indexed: false }, { type: "uint256", name: "platformAmount", indexed: false }],
  },
  { type: "event", name: "Disputed", inputs: [id, { type: "bytes32", name: "reasonDigest", indexed: false }] },
  {
    type: "event",
    name: "Collected",
    inputs: [id, { type: "uint256", name: "checkerAmount", indexed: false }, { type: "uint256", name: "platformAmount", indexed: false }],
  },
  {
    type: "event",
    name: "Resolved",
    inputs: [
      id,
      { type: "bool", name: "refund", indexed: false },
      { type: "uint256", name: "checkerAmount", indexed: false },
      { type: "uint256", name: "platformAmount", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Credited",
    inputs: [id, { type: "address", name: "payee", indexed: true }, { type: "uint256", name: "amount", indexed: false }],
  },
  { type: "event", name: "FeeOwed", inputs: [id, { type: "uint256", name: "amount", indexed: false }] },
  {
    type: "event",
    name: "CreditWithdrawn",
    inputs: [
      { type: "address", name: "from", indexed: true },
      { type: "address", name: "payee", indexed: true },
      { type: "uint256", name: "amount", indexed: false },
    ],
  },
  { type: "event", name: "FeesSwept", inputs: [{ type: "uint256", name: "amount", indexed: false }] },
] as const satisfies Abi;

export const contractReads = {
  token: "0xfc0c546a",
  feeWallet: "0xf25f4b56",
  resolver: "0x04f3bcec",
  depositsPaused: "0x60da3e83",
} as const;

/** @throws {never} */
export function addressWord(answer: string): string | undefined {
  const text = answer.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/u.test(text) || !text.startsWith("0x000000000000000000000000")) return undefined;
  return `0x${text.slice(26)}`;
}

/** @throws {never} */
export function boolWord(answer: string): boolean | undefined {
  const text = answer.toLowerCase();
  if (text === `0x${"0".repeat(64)}`) return false;
  if (text === `0x${"0".repeat(63)}1`) return true;
  return undefined;
}

export type CheckEventName =
  | "Deposited"
  | "CheckerAssigned"
  | "Reopened"
  | "Revoked"
  | "Expired"
  | "Delivered"
  | "Released"
  | "Disputed"
  | "Collected"
  | "Resolved"
  | "Credited"
  | "FeeOwed"
  | "CreditWithdrawn"
  | "FeesSwept";

export interface CheckEventFields {
  readonly checkId?: string;
  readonly requester?: string;
  readonly amount?: string;
  readonly shareBps?: number;
  readonly checker?: string;
  readonly digest?: string;
  readonly refund?: boolean;
  readonly payee?: string;
  readonly from?: string;
}

const word = /^0x[0-9a-f]{64}$/u;
const address = /^0x[0-9a-f]{40}$/u;

function lower(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === "string" && pattern.test(value.toLowerCase()) ? value.toLowerCase() : undefined;
}

/** @throws {never} */
export function depositIdOf(requester: string, checkId: string, keccak: (data: `0x${string}`) => string): string | undefined {
  const wallet = lower(requester, address);
  const check = lower(checkId, word);
  if (wallet === undefined || check === undefined) return undefined;
  return keccak(`0x${"0".repeat(24)}${wallet.slice(2)}${check.slice(2)}`).toLowerCase();
}

/** @throws {never} */
export function fieldsOf(name: string, args: unknown): { readonly name: CheckEventName; readonly depositId: string; readonly fields: CheckEventFields } | undefined {
  if (typeof args !== "object" || args === null) return undefined;
  const raw = args as Readonly<Record<string, unknown>>;
  const amountText = typeof raw.amount === "bigint" && raw.amount >= 0n ? raw.amount.toString() : undefined;
  if (name === "CreditWithdrawn") {
    const from = lower(raw.from, address);
    return from === undefined || amountText === undefined ? undefined : { name, depositId: "", fields: { from, amount: amountText } };
  }
  if (name === "FeesSwept") return amountText === undefined ? undefined : { name, depositId: "", fields: { amount: amountText } };
  const depositId = lower(raw.id, word);
  if (depositId === undefined) return undefined;
  switch (name) {
    case "Deposited": {
      const checkId = lower(raw.checkId, word);
      const requester = lower(raw.requester, address);
      const amount = typeof raw.amount === "bigint" && raw.amount >= 0n ? raw.amount : undefined;
      const shareBps = typeof raw.shareBps === "number" && Number.isSafeInteger(raw.shareBps) && raw.shareBps >= 0 && raw.shareBps <= 10_000 ? raw.shareBps : undefined;
      if (checkId === undefined || requester === undefined || amount === undefined || shareBps === undefined) return undefined;
      return { name, depositId, fields: { checkId, requester, amount: amount.toString(), shareBps } };
    }
    case "CheckerAssigned": {
      const checker = lower(raw.checker, address);
      return checker === undefined ? undefined : { name, depositId, fields: { checker } };
    }
    case "Delivered": {
      const digest = lower(raw.reportDigest, word);
      return digest === undefined ? undefined : { name, depositId, fields: { digest } };
    }
    case "Disputed": {
      const digest = lower(raw.reasonDigest, word);
      return digest === undefined ? undefined : { name, depositId, fields: { digest } };
    }
    case "Resolved":
      return typeof raw.refund === "boolean" ? { name, depositId, fields: { refund: raw.refund } } : undefined;
    case "Credited": {
      const payee = lower(raw.payee, address);
      return payee === undefined || amountText === undefined ? undefined : { name, depositId, fields: { payee, amount: amountText } };
    }
    case "FeeOwed":
      return amountText === undefined ? undefined : { name, depositId, fields: { amount: amountText } };
    case "Reopened":
    case "Revoked":
    case "Expired":
    case "Released":
    case "Collected":
      return { name, depositId, fields: {} };
    default:
      return undefined;
  }
}

const eventNames: ReadonlyArray<CheckEventName> = [
  "Deposited",
  "CheckerAssigned",
  "Reopened",
  "Revoked",
  "Expired",
  "Delivered",
  "Released",
  "Disputed",
  "Collected",
  "Resolved",
  "Credited",
  "FeeOwed",
  "CreditWithdrawn",
  "FeesSwept",
];

/** @throws {never} */
export function eventNameOf(text: string): CheckEventName | undefined {
  return eventNames.find((name) => name === text);
}

/** @throws {never} */
export function storedFields(text: string): CheckEventFields | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
    // Persisted text is untrusted shape: validate every known field the way fieldsOf does, and
    // refuse unknown keys, instead of casting any JSON object to CheckEventFields.
    const raw = parsed as Readonly<Record<string, unknown>>;
    const fields: { -readonly [K in keyof CheckEventFields]: CheckEventFields[K] } = {};
    for (const [key, value] of Object.entries(raw)) {
      switch (key) {
        case "checkId":
        case "digest": {
          const checked = lower(value, word);
          if (checked === undefined) return undefined;
          fields[key] = checked;
          break;
        }
        case "requester":
        case "checker":
        case "payee":
        case "from": {
          const checked = lower(value, address);
          if (checked === undefined) return undefined;
          fields[key] = checked;
          break;
        }
        case "amount":
          if (typeof value !== "string" || !/^[0-9]+$/u.test(value)) return undefined;
          fields.amount = value;
          break;
        case "shareBps":
          if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 10_000) return undefined;
          fields.shareBps = value;
          break;
        case "refund":
          if (typeof value !== "boolean") return undefined;
          fields.refund = value;
          break;
        default:
          return undefined;
      }
    }
    return fields;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function blockOf(value: number): bigint {
  return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : 0n;
}

/** @throws {never} */
export function modelAmount(text: string | undefined): number {
  if (text === undefined || !/^[0-9]{1,15}$/u.test(text)) return -1;
  return Number(text);
}
