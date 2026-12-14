// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"; spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { sha256 } from "@noble/hashes/sha2.js";
import { base58 } from "@scure/base";

const wholeDecimal = /^(0|[1-9][0-9]*)$/u;
const maxU64 = (1n << 64n) - 1n;

/** @throws {never} */
export function sha256Hex(bytes: Uint8Array): string {
  return Array.from(sha256(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @throws {never} */
export function digest58(bytes: Uint8Array): string {
  return base58.encode(sha256(bytes));
}

/** @throws {never} */
export function u64At(bytes: Uint8Array, at: number): bigint | undefined {
  if (!Number.isInteger(at) || at < 0 || at + 8 > bytes.length) return undefined;
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(at, true);
}

/** @throws {never} */
export function u32At(bytes: Uint8Array, at: number): number | undefined {
  if (!Number.isInteger(at) || at < 0 || at + 4 > bytes.length) return undefined;
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at, true);
}

/** @throws {never} */
export function u64Bytes(value: bigint): Uint8Array | undefined {
  if (value < 0n || value > maxU64) return undefined;
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, value, true);
  return bytes;
}

/** @throws {never} */
export function shortVec(value: number): Uint8Array {
  const bytes: number[] = [];
  let rest = value;
  do {
    const low = rest & 127;
    rest >>>= 7;
    bytes.push(rest === 0 ? low : low | 128);
  } while (rest !== 0);
  return Uint8Array.from(bytes);
}

/** @throws {never} */
export function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** @throws {never} */
export function withBytes(raw: Uint8Array, bytes: Uint8Array, at: number): Uint8Array {
  const copy = raw.slice();
  copy.set(bytes, at);
  return copy;
}

/** @throws {never} */
export function wholeText(text: string): bigint | undefined {
  return wholeDecimal.test(text) ? BigInt(text) : undefined;
}

/** @throws {never} */
export function wideOf(value: number): bigint {
  return Number.isSafeInteger(value) ? BigInt(value) : -1n;
}

/** @throws {never} */
export function jsonText(value: unknown): string {
  return JSON.stringify(value) ?? "null";
}

export function repeatedJsonKey(text: string): boolean {
  const stack: Array<Set<string> | null> = []
  let index = 0
  const readString = (): string | undefined => {
    let value = ""
    index += 1
    while (index < text.length) {
      const char = text[index] ?? ""
      if (char === '"') {
        index += 1
        return value
      }
      if (char === "\\") {
        const next = text[index + 1] ?? ""
        if (next === "u") {
          const code = Number.parseInt(text.slice(index + 2, index + 6), 16)
          if (!Number.isFinite(code)) return undefined
          value += String.fromCharCode(code)
          index += 6
        } else {
          value += next === "b" ? "\b" : next === "f" ? "\f" : next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next
          index += 2
        }
      } else {
        value += char
        index += 1
      }
    }
    return undefined
  }
  while (index < text.length) {
    const char = text[index] ?? ""
    if (char === "{") {
      stack.push(new Set<string>())
      index += 1
    } else if (char === "[") {
      stack.push(null)
      index += 1
    } else if (char === "}" || char === "]") {
      stack.pop()
      index += 1
    } else if (char === '"') {
      const value = readString()
      if (value === undefined) return false
      let next = index
      while (next < text.length && " \t\n\r".includes(text[next] ?? "")) next += 1
      const top = stack.at(-1)
      if (text[next] === ":" && top instanceof Set) {
        if (top.has(value)) return true
        top.add(value)
      }
    } else {
      index += 1
    }
  }
  return false
}

/** @throws {never} */
export function jsonValue(text: string): unknown {
  if (repeatedJsonKey(text)) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function sameList(left: ReadonlyArray<string | number>, right: ReadonlyArray<string | number>): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** @throws {never} */
export function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** @throws {never} */
export function decimalBps(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e-(\d+))?$/u.exec(String(value));
  if (match === null) return undefined;
  if (match[1] === "-") return 0;
  const fraction = match[3] ?? "";
  const digits = (match[2] ?? "") + fraction;
  const exponent = match[4] === undefined ? 0 : Number(match[4]);
  const shift = fraction.length + exponent - 4;
  let bps: bigint;
  if (!/[1-9]/u.test(digits)) bps = 0n;
  else if (shift <= 0) bps = BigInt(digits) * 10n ** BigInt(-shift);
  else if (shift >= digits.length) bps = 1n;
  else {
    const divisor = 10n ** BigInt(shift);
    bps = (BigInt(digits) + divisor - 1n) / divisor;
  }
  return bps > BigInt(Number.MAX_SAFE_INTEGER) ? undefined : Number(bps);
}

/** @throws {never} */
export function venuesOf(routePlan: unknown): string[] {
  if (!Array.isArray(routePlan)) return [];
  return routePlan
    .map((step: unknown) => (typeof step === "object" && step !== null && "swapInfo" in step ? (step as { swapInfo?: { label?: unknown } }).swapInfo?.label : undefined))
    .filter((label): label is string => typeof label === "string")
    .slice(0, 8);
}
