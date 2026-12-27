// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { bytesHex, decodeSignedEvm } from "../src/qualification/escrow/envelope.ts";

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

function intItem(value: bigint): Uint8Array {
  const out: number[] = [];
  for (let rest = value; rest > 0n; rest /= 256n) out.unshift(Number(rest % 256n));
  return encBytes(Uint8Array.from(out));
}

const recipient = encBytes(new Uint8Array(20).fill(0x11));
const empty = encBytes(new Uint8Array(0));

function legacyTx(chainId: bigint, parity = 0n): string {
  return bytesHex(
    encList([
      intItem(1n),
      intItem(1n),
      intItem(21000n),
      recipient,
      intItem(0n),
      empty,
      intItem(chainId * 2n + 35n + parity),
      intItem(1n),
      intItem(1n),
    ]),
  );
}

function type2Tx(chainId: bigint): string {
  const body = encList([
    intItem(chainId),
    intItem(1n),
    intItem(1n),
    intItem(2n),
    intItem(21000n),
    recipient,
    intItem(0n),
    empty,
    encList([]),
    intItem(0n),
    intItem(1n),
    intItem(1n),
  ]);
  const full = new Uint8Array(1 + body.length);
  full[0] = 2;
  full.set(body, 1);
  return bytesHex(full);
}

const MAX_CHAIN_ID = (1n << 64n) - 1n;

describe("decodeSignedEvm legacy chain id bound", () => {
  it("accepts a legacy transaction naming an ordinary chain", () => {
    expect(decodeSignedEvm(legacyTx(8453n)).kind).toBe("decoded");
  });

  it("accepts a legacy transaction at the largest 64-bit chain id, either parity", () => {
    expect(decodeSignedEvm(legacyTx(MAX_CHAIN_ID)).kind).toBe("decoded");
    expect(decodeSignedEvm(legacyTx(MAX_CHAIN_ID, 1n)).kind).toBe("decoded");
  });

  it("rejects a legacy transaction whose EIP-155 chain id exceeds 64 bits, either parity", () => {
    expect(decodeSignedEvm(legacyTx(MAX_CHAIN_ID + 1n)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(MAX_CHAIN_ID + 1n, 1n)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(1n << 128n)).kind).toBe("malformed");
  });

  it("bounds the typed chain id the same way", () => {
    expect(decodeSignedEvm(type2Tx(MAX_CHAIN_ID)).kind).toBe("decoded");
    expect(decodeSignedEvm(type2Tx(MAX_CHAIN_ID + 1n)).kind).toBe("malformed");
  });
});
