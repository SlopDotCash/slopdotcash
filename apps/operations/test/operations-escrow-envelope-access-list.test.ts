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
  return encBytes(value === 0 ? new Uint8Array(0) : Uint8Array.of(value));
}

function type2Tx(accessList: Uint8Array): string {
  const body = encList([
    encBytes(Uint8Array.of(0x21, 0x05)),
    intItem(1),
    intItem(1),
    intItem(2),
    encBytes(Uint8Array.of(0x52, 0x08)),
    encBytes(new Uint8Array(20).fill(0x11)),
    intItem(0),
    encBytes(new Uint8Array(0)),
    accessList,
    intItem(0),
    intItem(1),
    intItem(1),
  ]);
  const full = new Uint8Array(1 + body.length);
  full[0] = 2;
  full.set(body, 1);
  return bytesHex(full);
}

describe("decodeSignedEvm access list shape", () => {
  it("decodes an empty access list and a well-formed entry", () => {
    expect(decodeSignedEvm(type2Tx(encList([]))).kind).toBe("decoded");
    const entry = encList([encList([encBytes(new Uint8Array(20).fill(0x22)), encList([encBytes(new Uint8Array(32).fill(0x33))])])]);
    expect(decodeSignedEvm(type2Tx(entry)).kind).toBe("decoded");
  });

  it("refuses an access list that is not a list of address and storage-key entries", () => {
    expect(decodeSignedEvm(type2Tx(encBytes(Uint8Array.of(0x01)))).kind).toBe("malformed");
    const shortAddress = encList([encList([encBytes(new Uint8Array(19).fill(0x22)), encList([])])]);
    expect(decodeSignedEvm(type2Tx(shortAddress)).kind).toBe("malformed");
    const shortKey = encList([encList([encBytes(new Uint8Array(20).fill(0x22)), encList([encBytes(new Uint8Array(31).fill(0x33))])])]);
    expect(decodeSignedEvm(type2Tx(shortKey)).kind).toBe("malformed");
    const keysNotList = encList([encList([encBytes(new Uint8Array(20).fill(0x22)), encBytes(new Uint8Array(32).fill(0x33))])]);
    expect(decodeSignedEvm(type2Tx(keysNotList)).kind).toBe("malformed");
  });
});
