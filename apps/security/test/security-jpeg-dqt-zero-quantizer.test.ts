// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, body: number[]): number[] => [0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff, ...body];
const dqt = (tables: number[][]): number[] => segment(0xdb, tables.flat());
const table8 = (zeroAt: number): number[] => [0x00, ...Array.from({ length: 64 }, (_, i) => (i === zeroAt ? 0 : 16))];
const table16 = (zeroAt: number): number[] => [0x10, ...Array.from({ length: 64 }, (_, i) => (i === zeroAt ? [0, 0] : [0, 16])).flat()];
const sof = segment(0xc0, [8, 0, 2, 0, 2, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0]);
const jpeg = (quant: number[]): Uint8Array => new Uint8Array([0xff, 0xd8, ...quant, ...sof, ...sos, 0x2a, 0xff, 0xd9]);

describe('scanner JPEG DQT zero quantizer (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when every quantization table element is nonzero", () => {
    expect(wellFormedImage("a.jpg", jpeg(dqt([table8(-1)])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dqt([table16(-1)])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dqt([table8(-1), table16(-1)])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dqt([table8(0)])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dqt([table8(63)])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dqt([table16(32)])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dqt([table8(-1), table8(10)])))).toBeNull();
  });
});
