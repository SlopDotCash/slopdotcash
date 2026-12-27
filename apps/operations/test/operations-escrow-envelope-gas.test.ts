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
  const head = total <= 55 ? Uint8Array.of(0xc0 + total) : Uint8Array.of(0xf8, total);
  const out = new Uint8Array(head.length + total);
  out.set(head, 0);
  let at = head.length;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function intItem(value: number): Uint8Array {
  return encBytes(value === 0 ? new Uint8Array(0) : value < 256 ? Uint8Array.of(value) : Uint8Array.of(value >> 8, value & 255));
}

const to = encBytes(new Uint8Array(20).fill(0x11));

function typedTx(kind: 1 | 2, gas: number): string {
  const fields =
    kind === 1
      ? [intItem(8453), intItem(1), intItem(1), intItem(gas), to, intItem(0), encBytes(new Uint8Array(0)), encList([]), intItem(0), intItem(1), intItem(1)]
      : [intItem(8453), intItem(1), intItem(1), intItem(2), intItem(gas), to, intItem(0), encBytes(new Uint8Array(0)), encList([]), intItem(0), intItem(1), intItem(1)];
  const body = encList(fields);
  const full = new Uint8Array(1 + body.length);
  full[0] = kind;
  full.set(body, 1);
  return bytesHex(full);
}

function legacyTx(gas: number): string {
  return bytesHex(encList([intItem(1), intItem(1), intItem(gas), to, intItem(0), encBytes(new Uint8Array(0)), intItem(37), intItem(1), intItem(1)]));
}

describe("decodeSignedEvm gas limit", () => {
  it("decodes typed and legacy transactions at or above the intrinsic gas", () => {
    expect(decodeSignedEvm(typedTx(2, 21000)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(2, 100000)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(1, 21000)).kind).toBe("decoded");
    expect(decodeSignedEvm(legacyTx(21000)).kind).toBe("decoded");
  });

  it("refuses a gas limit below the 21000 intrinsic gas on every transaction shape", () => {
    expect(decodeSignedEvm(typedTx(2, 20999)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(2, 0)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(1, 0)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(20999)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(0)).kind).toBe("malformed");
  });
});
