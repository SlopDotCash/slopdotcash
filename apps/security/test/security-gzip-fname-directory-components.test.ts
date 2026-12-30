// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (RFC 1952, gzip file format, section 2.3.1): when the FNAME
// flag is set, the header carries "the original name of the file being
// compressed, with any directory components removed", zero-terminated and in
// ISO 8859-1. A member whose FNAME still contains a "/" separator therefore
// declares directory components the format says were removed, so it is not a
// well-formed gzip member and must not be expanded as a complete archive.
// The FCOMMENT field has no such restriction and may contain "/".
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

const member = (options: { filename?: string; comment?: string } = {}): Uint8Array => {
  const payload = new TextEncoder().encode("export const ok = 1;\n");
  const flags = (options.filename === undefined ? 0 : 8) | (options.comment === undefined ? 0 : 16);
  const header = [0x1f, 0x8b, 8, flags, 0, 0, 0, 0, 0, 255];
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

describe("scanner gzip FNAME directory components (RFC 1952 section 2.3.1: original name with any directory components removed) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("expands a member whose original name carries no directory components", () => {
    expect(admitted(member())).toBe(true);
    expect(admitted(member({ filename: "app.js" }))).toBe(true);
    expect(admitted(member({ filename: "a..b.js" }))).toBe(true);
    expect(admitted(member({ filename: "back\\slash.js" }))).toBe(true);
    expect(admitted(member({ filename: "app.js", comment: "built from src/app.js" }))).toBe(true);
    expect(admitted(member({ comment: "src/app.js" }))).toBe(true);
  });
  it("refuses a member whose original name still carries directory components", () => {
    expect(refused(member({ filename: "src/app.js" }))).toBe(true);
    expect(refused(member({ filename: "/app.js" }))).toBe(true);
    expect(refused(member({ filename: "src/" }))).toBe(true);
    expect(refused(member({ filename: "../app.js" }))).toBe(true);
    expect(refused(member({ filename: "a/b/c.js", comment: "note" }))).toBe(true);
  });
  it("refuses a multi-member stream when a later member carries directory components", () => {
    const joined = new Uint8Array([...member({ filename: "app.js" }), ...member({ filename: "src/app.js" })]);
    expect(refused(joined)).toBe(true);
    const clean = new Uint8Array([...member({ filename: "app.js" }), ...member({ filename: "lib.js" })]);
    expect(admitted(clean)).toBe(true);
  });
});
