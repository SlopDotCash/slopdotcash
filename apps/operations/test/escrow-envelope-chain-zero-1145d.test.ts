// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { bytesHex, decodeSignedEvm } from "../src/qualification/escrow/envelope.ts";

function encBytes(bytes: Uint8Array): Uint8Array {
  if (bytes.length === 1 && (bytes[0] ?? 0) < 0x80) return bytes;
  const out = new Uint8Array(1 + bytes.length);
  out[0] = 0x80 + bytes.length;
  out.set(bytes, 1);
  return out;
}

function encList(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(1 + total);
  out[0] = 0xc0 + total;
  let at = 1;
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

function legacyTx(v: bigint): string {
  return bytesHex(encList([intItem(0n), intItem(1n), intItem(21000n), recipient, intItem(0n), encBytes(new Uint8Array(0)), intItem(v), intItem(1n), intItem(1n)]));
}

function type2Tx(chainId: bigint): string {
  const body = encList([
    intItem(chainId),
    intItem(0n),
    intItem(1n),
    intItem(2n),
    intItem(21000n),
    recipient,
    intItem(0n),
    encBytes(new Uint8Array(0)),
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

describe("decodeSignedEvm chain id", () => {
  it("refuses a legacy EIP-155 transaction whose v names chain zero", () => {
    expect(decodeSignedEvm(legacyTx(35n)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(36n)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(37n)).kind).toBe("decoded");
  });

  it("refuses a typed transaction whose chain id is zero", () => {
    expect(decodeSignedEvm(type2Tx(0n)).kind).toBe("malformed");
    expect(decodeSignedEvm(type2Tx(1n)).kind).toBe("decoded");
  });
});
