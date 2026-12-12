// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { bytesHex, decodeSignedEvm } from "../src/qualification/escrow/envelope.ts";

const SECP256K1_ORDER = BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141");

function encHeader(base: number, length: number): Uint8Array {
  if (length <= 55) return Uint8Array.of(base + length);
  const size: number[] = [];
  for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) size.unshift(rest % 256);
  return Uint8Array.of(base + 55 + size.length, ...size);
}

function encBytes(bytes: Uint8Array): Uint8Array {
  if (bytes.length === 1 && (bytes[0] ?? 0) < 0x80) return bytes;
  const head = encHeader(0x80, bytes.length);
  const out = new Uint8Array(head.length + bytes.length);
  out.set(head, 0);
  out.set(bytes, head.length);
  return out;
}

function encList(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const head = encHeader(0xc0, total);
  const out = new Uint8Array(head.length + total);
  out.set(head, 0);
  let at = head.length;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function intBytes(value: bigint): Uint8Array {
  const out: number[] = [];
  for (let rest = value; rest > 0n; rest /= 256n) out.unshift(Number(rest % 256n));
  return Uint8Array.from(out);
}

function type2Tx({
  priorityFee,
  maxFee,
  r,
  s = 1n,
  rawPriorityItem,
  accessList = encList([]),
}: {
  priorityFee: bigint;
  maxFee: bigint;
  r: bigint;
  s?: bigint;
  rawPriorityItem?: Uint8Array;
  accessList?: Uint8Array;
}): string {
  const body = encList([
    encBytes(intBytes(8453n)),
    encBytes(intBytes(1n)),
    rawPriorityItem ?? encBytes(intBytes(priorityFee)),
    encBytes(intBytes(maxFee)),
    encBytes(intBytes(21000n)),
    encBytes(new Uint8Array(20).fill(0x11)),
    encBytes(intBytes(0n)),
    encBytes(new Uint8Array(0)),
    accessList,
    encBytes(intBytes(0n)),
    encBytes(intBytes(r)),
    encBytes(intBytes(s)),
  ]);
  const full = new Uint8Array(1 + body.length);
  full[0] = 2;
  full.set(body, 1);
  return bytesHex(full);
}

describe("decodeSignedEvm secp256k1 and EIP-1559 bounds", () => {
  it("accepts a canonical EIP-1559 transaction with r < N and priorityFee <= maxFee", () => {
    const decoded = decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: SECP256K1_ORDER - 1n }));
    expect(decoded.kind).toBe("decoded");
  });

  it("rejects secp256k1 signatures with r >= curve order N", () => {
    const atOrder = decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: SECP256K1_ORDER }));
    expect(atOrder.kind).toBe("malformed");
    const maxUint256 = decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: (1n << 256n) - 1n }));
    expect(maxUint256.kind).toBe("malformed");
  });

  it("rejects EIP-1559 transactions where maxPriorityFeePerGas exceeds maxFeePerGas", () => {
    const res = decodeSignedEvm(type2Tx({ priorityFee: 10n, maxFee: 2n, r: 1n }));
    expect(res.kind).toBe("malformed");
  });

  it("refuses a deeply nested RLP access list as malformed instead of overflowing the stack", () => {
    let nested = encList([]);
    for (let depth = 0; depth < 100; depth += 1) nested = encList([nested]);
    expect(decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n, accessList: nested })).kind).toBe("malformed");
    const entry = encList([encList([encBytes(new Uint8Array(20).fill(0x22)), encList([encBytes(new Uint8Array(32).fill(0x33))])])]);
    expect(decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n, accessList: entry })).kind).toBe("decoded");
  });

  it("rejects EIP-1559 transactions with a non-canonical maxPriorityFeePerGas item", () => {
    const leadingZero = encBytes(Uint8Array.of(0x00, 0x01));
    const res = decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n, rawPriorityItem: leadingZero }));
    expect(res.kind).toBe("malformed");
  });
});

describe("decodeSignedEvm access list shape", () => {
  it("refuses a typed transaction whose access list is not [address, storage keys] entries", () => {
    const malformed = [
      encBytes(new Uint8Array(3)),
      encList([encBytes(new Uint8Array(20))]),
      encList([encList([encBytes(new Uint8Array(19)), encList([])])]),
      encList([encList([encBytes(new Uint8Array(20)), encList([encBytes(new Uint8Array(31))])])]),
      encList([encList([encBytes(new Uint8Array(20)), encBytes(new Uint8Array(32))])]),
    ];
    for (const accessList of malformed) {
      expect(decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n, accessList })).kind).toBe("malformed");
    }
    const valid = encList([encList([encBytes(new Uint8Array(20).fill(0x22)), encList([encBytes(new Uint8Array(32).fill(0x33))])])]);
    expect(decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n, accessList: valid })).kind).toBe("decoded");
    expect(decodeSignedEvm(type2Tx({ priorityFee: 1n, maxFee: 2n, r: 1n })).kind).toBe("decoded");
  });
});
