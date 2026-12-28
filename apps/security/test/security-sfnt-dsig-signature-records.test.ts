// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a DSIG table at 56. The
// DSIG header is 8 bytes (version 1, signature count, flags) followed by
// 12-byte signature records (format, length, offset from the DSIG start).
// Each format 1 signature block holds two reserved uint16 fields, a
// signature length, and that many signature bytes.
const font = (dsigLength: number, records: ReadonlyArray<readonly [number, number, number]> = [], blocks: ReadonlyArray<readonly [number, number, number, number]> = []): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(dsigLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "DSIG");
  view.setUint32(36, 56);
  view.setUint32(40, dsigLength);
  if (dsigLength >= 4) view.setUint32(56, 1);
  if (dsigLength >= 6) view.setUint16(60, records.length);
  records.forEach(([format, length, offset], index) => {
    view.setUint32(64 + 12 * index, format);
    view.setUint32(68 + 12 * index, length);
    view.setUint32(72 + 12 * index, offset);
  });
  blocks.forEach(([offset, reserved1, reserved2, signatureLength]) => {
    view.setUint16(56 + offset, reserved1);
    view.setUint16(58 + offset, reserved2);
    view.setUint32(60 + offset, signatureLength);
  });
  return bytes;
};

describe('scanner sfnt DSIG signature records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every DSIG signature record resolves to a format 1 block inside the table", () => {
    expect(wellFormedImage("a.ttf", font(8))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 20]], [[20, 0, 0, 4]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(56, [[1, 8, 32], [1, 16, 40]], [[32, 0, 0, 0], [40, 0, 0, 8]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, [[2, 12, 20]], [[20, 0, 0, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 7, 20]], [[20, 0, 0, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 8]], [[8, 0, 0, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 24]], [[24, 0, 0, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 4096]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 20]], [[20, 1, 0, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 20]], [[20, 0, 1, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [[1, 12, 20]], [[20, 0, 0, 5]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(19, [[1, 0, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7))).toBeNull();
  });
});
