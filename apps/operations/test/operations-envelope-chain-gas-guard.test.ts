// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { bytesHex, decodeSignedEvm } from "../src/qualification/escrow/envelope.ts";

const head = (base: number, length: number): Uint8Array => (length <= 55 ? Uint8Array.of(base + length) : Uint8Array.of(base + 56, length));
const item = (bytes: Uint8Array): Uint8Array => {
  if (bytes.length === 1 && (bytes[0] ?? 0) < 0x80) return bytes;
  const prefix = head(0x80, bytes.length);
  const out = new Uint8Array(prefix.length + bytes.length);
  out.set(prefix, 0);
  out.set(bytes, prefix.length);
  return out;
};
const list = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const prefix = head(0xc0, total);
  const out = new Uint8Array(prefix.length + total);
  out.set(prefix, 0);
  let at = prefix.length;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const quantity = (value: bigint): Uint8Array => {
  const bytes: number[] = [];
  for (let rest = value; rest > 0n; rest /= 256n) bytes.unshift(Number(rest % 256n));
  return item(Uint8Array.from(bytes));
};
const type2 = (chainId: bigint, gas: bigint): string => {
  const body = list([
    quantity(chainId),
    quantity(1n),
    quantity(1n),
    quantity(2n),
    quantity(gas),
    item(new Uint8Array(20).fill(0x11)),
    quantity(0n),
    item(new Uint8Array(0)),
    list([]),
    quantity(0n),
    quantity(1n),
    quantity(1n),
  ]);
  const full = new Uint8Array(1 + body.length);
  full[0] = 2;
  full.set(body, 1);
  return bytesHex(full);
};

describe("signed EVM envelope chain and gas", () => {
  it("refuses a transaction with no chain id or no gas limit", () => {
    expect(decodeSignedEvm(type2(0n, 21_000n)).kind).toBe("malformed");
    expect(decodeSignedEvm(type2(8_453n, 0n)).kind).toBe("malformed");
    expect(decodeSignedEvm(type2(8_453n, 21_000n)).kind).toBe("decoded");
  });
});
