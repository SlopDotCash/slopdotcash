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
  const bytes: number[] = [];
  for (let rest = value; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  return encBytes(Uint8Array.from(bytes));
}

const to = encBytes(new Uint8Array(20).fill(0x11));
const empty = new Uint8Array(0);
const oneNonzero = Uint8Array.of(0xaa);
const fourZero = new Uint8Array(4);
const mixed = Uint8Array.of(0, 0xaa, 0);

function typedTx(kind: 1 | 2, gas: number, input: Uint8Array): string {
  const fields =
    kind === 1
      ? [intItem(8453), intItem(1), intItem(1), intItem(gas), to, intItem(0), encBytes(input), encList([]), intItem(0), intItem(1), intItem(1)]
      : [intItem(8453), intItem(1), intItem(1), intItem(2), intItem(gas), to, intItem(0), encBytes(input), encList([]), intItem(0), intItem(1), intItem(1)];
  const body = encList(fields);
  const full = new Uint8Array(1 + body.length);
  full[0] = kind;
  full.set(body, 1);
  return bytesHex(full);
}

function legacyTx(gas: number, input: Uint8Array): string {
  return bytesHex(encList([intItem(1), intItem(1), intItem(gas), to, intItem(0), encBytes(input), intItem(37), intItem(1), intItem(1)]));
}

describe("decodeSignedEvm calldata intrinsic gas", () => {
  it("decodes transactions whose gas limit covers 21000 plus 4 per zero and 16 per nonzero calldata byte", () => {
    expect(decodeSignedEvm(typedTx(2, 21000, empty)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(2, 21016, oneNonzero)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(2, 21016, fourZero)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(2, 21024, mixed)).kind).toBe("decoded");
    expect(decodeSignedEvm(typedTx(1, 100000, mixed)).kind).toBe("decoded");
    expect(decodeSignedEvm(legacyTx(21016, oneNonzero)).kind).toBe("decoded");
  });

  it("refuses a gas limit below the calldata intrinsic gas on every transaction shape", () => {
    expect(decodeSignedEvm(typedTx(2, 21015, oneNonzero)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(2, 21000, oneNonzero)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(2, 21015, fourZero)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(2, 21023, mixed)).kind).toBe("malformed");
    expect(decodeSignedEvm(typedTx(1, 21000, oneNonzero)).kind).toBe("malformed");
    expect(decodeSignedEvm(legacyTx(21000, oneNonzero)).kind).toBe("malformed");
  });
});
