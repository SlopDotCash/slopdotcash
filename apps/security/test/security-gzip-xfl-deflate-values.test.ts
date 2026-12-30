// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (RFC 1952, gzip file format, section 2.3.1): the XFL byte
// carries extra flags for the compression method; for the deflate method
// (CM=8) it is set to 2 when the compressor used maximum compression and to
// 4 when it used the fastest algorithm, with 0 when neither applies. Any
// other XFL value is undefined for a deflate member, so such a member is not
// a well-formed gzip member and must not be expanded as a complete archive.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { expandGzipInputs } from "../src/scanner/inspect/gzip.ts";

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let value = 0xffffffff;
  for (const byte of bytes) value = (crcTable[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};
const latin1 = (text: string): number[] => [...text].map((char) => char.charCodeAt(0) & 0xff);
const u32le = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];

const member = (options: { xfl?: number; filename?: string; comment?: string } = {}): Uint8Array => {
  const payload = new TextEncoder().encode("export const ok = 1;\n");
  const flags = (options.filename === undefined ? 0 : 8) | (options.comment === undefined ? 0 : 16);
  const header = [0x1f, 0x8b, 8, flags, 0, 0, 0, 0, options.xfl ?? 0, 255];
  if (options.filename !== undefined) header.push(...latin1(options.filename), 0);
  if (options.comment !== undefined) header.push(...latin1(options.comment), 0);
  return new Uint8Array([...header, ...deflateRawSync(payload), ...u32le(crc32(payload)), ...u32le(payload.length)]);
};
const expand = (bytes: Uint8Array) => expandGzipInputs([{ path: "fixture/app.js.gz", bytes }], () => true);
const admitted = (bytes: Uint8Array): boolean => {
  const result = expand(bytes);
  return result.derivedFiles.length === 1 && result.gaps.length === 0;
};
const refused = (bytes: Uint8Array): boolean => {
  const result = expand(bytes);
  return result.derivedFiles.length === 0 && result.gaps.length === 1;
};

describe("scanner gzip XFL deflate values (RFC 1952 section 2.3.1: XFL is 0, 2 for maximum compression, or 4 for the fastest algorithm) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("expands a deflate member whose XFL is a defined value", () => {
    expect(admitted(member({ xfl: 0 }))).toBe(true);
    expect(admitted(member({ xfl: 2 }))).toBe(true);
    expect(admitted(member({ xfl: 4 }))).toBe(true);
    expect(admitted(member({ xfl: 2, filename: "app.js" }))).toBe(true);
    expect(admitted(member({ xfl: 4, comment: "note" }))).toBe(true);
  });
  it("refuses a deflate member whose XFL is undefined", () => {
    expect(refused(member({ xfl: 1 }))).toBe(true);
    expect(refused(member({ xfl: 3 }))).toBe(true);
    expect(refused(member({ xfl: 5 }))).toBe(true);
    expect(refused(member({ xfl: 6, filename: "app.js" }))).toBe(true);
    expect(refused(member({ xfl: 255 }))).toBe(true);
  });
  it("refuses a multi-member stream when a later member has an undefined XFL", () => {
    const joined = new Uint8Array([...member({ xfl: 2 }), ...member({ xfl: 1 })]);
    expect(refused(joined)).toBe(true);
    const clean = new Uint8Array([...member({ xfl: 2 }), ...member({ xfl: 4 })]);
    expect(admitted(clean)).toBe(true);
  });
});
