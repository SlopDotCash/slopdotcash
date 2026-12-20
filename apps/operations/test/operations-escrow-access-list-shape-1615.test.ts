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
  out.set(head, 0); out.set(bytes, head.length);
  return out;
}
function encList(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const head = encHeader(0xc0, total);
  const out = new Uint8Array(head.length + total);
  out.set(head, 0);
  let at = head.length;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
function intBytes(value: bigint): Uint8Array {
  const out: number[] = [];
  for (let rest = value; rest > 0n; rest /= 256n) out.unshift(Number(rest % 256n));
  return Uint8Array.from(out);
}
function type2Tx(accessList: Uint8Array): string {
  const body = encList([
    encBytes(intBytes(8453n)), encBytes(intBytes(1n)), encBytes(intBytes(1n)), encBytes(intBytes(2n)),
    encBytes(intBytes(21000n)), encBytes(new Uint8Array(20).fill(0x11)), encBytes(intBytes(0n)),
    encBytes(new Uint8Array(0)), accessList, encBytes(intBytes(0n)), encBytes(intBytes(1n)), encBytes(intBytes(1n)),
  ]);
  const full = new Uint8Array(1 + body.length);
  full[0] = 2; full.set(body, 1);
  return bytesHex(full);
}
const entry = (addressBytes: number, keyBytes: number) =>
  encList([encBytes(new Uint8Array(addressBytes).fill(0x22)), encList([encBytes(new Uint8Array(keyBytes).fill(0x33))])]);

describe("decodeSignedEvm access list shape", () => {
  it("decodes an empty access list as empty", () => {
    const decoded = decodeSignedEvm(type2Tx(encList([])));
    expect(decoded.kind).toBe("decoded");
    if (decoded.kind === "decoded") expect(decoded.value.accessListEmpty).toBe(true);
  });
  it("decodes a well-formed access list entry as non-empty", () => {
    const decoded = decodeSignedEvm(type2Tx(encList([entry(20, 32)])));
    expect(decoded.kind).toBe("decoded");
    if (decoded.kind === "decoded") expect(decoded.value.accessListEmpty).toBe(false);
  });
  it("refuses an access list that is a byte string, not a list", () => {
    expect(decodeSignedEvm(type2Tx(encBytes(new Uint8Array(20).fill(0x22)))).kind).toBe("malformed");
  });
  it("refuses an entry whose address is not 20 bytes", () => {
    expect(decodeSignedEvm(type2Tx(encList([entry(19, 32)]))).kind).toBe("malformed");
  });
  it("refuses an entry whose storage key is not 32 bytes", () => {
    expect(decodeSignedEvm(type2Tx(encList([entry(20, 31)]))).kind).toBe("malformed");
  });
  it("refuses an entry without exactly an address and a key list", () => {
    const short = encList([encList([encBytes(new Uint8Array(20).fill(0x22))])]);
    expect(decodeSignedEvm(type2Tx(short)).kind).toBe("malformed");
  });
});
