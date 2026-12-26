// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [value >> 8, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];

// 48-byte WOFF2 header plus 16 trailing bytes; metaOffset/metaLength sit at
// bytes 28/32 and privOffset/privLength at bytes 40/44 of the header.
const font = (metaOffset: number, metaLength: number, privOffset: number, privLength: number): Uint8Array =>
  new Uint8Array([
    ...u32(0x774f4632), ...u32(0x00010000), ...u32(64), ...u16(1), ...u16(0),
    ...u32(28), ...u32(0), ...u16(1), ...u16(0),
    ...u32(metaOffset), ...u32(metaLength), ...u32(metaLength),
    ...u32(privOffset), ...u32(privLength),
    ...Array.from({ length: 16 }, () => 0),
  ]);

describe('scanner woff2 meta priv bounds (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff2 font as media only when its metadata and private blocks lie inside the file", () => {
    expect(wellFormedImage("a.woff2", font(0, 0, 0, 0))).toBe("woff2");
    expect(wellFormedImage("a.woff2", font(48, 16, 0, 0))).toBe("woff2");
    expect(wellFormedImage("a.woff2", font(0, 0, 48, 16))).toBe("woff2");
    expect(wellFormedImage("a.woff2", font(1000, 16, 0, 0))).toBeNull();
    expect(wellFormedImage("a.woff2", font(56, 16, 0, 0))).toBeNull();
    expect(wellFormedImage("a.woff2", font(0, 0, 1000, 16))).toBeNull();
    expect(wellFormedImage("a.woff2", font(0, 0, 56, 16))).toBeNull();
    expect(wellFormedImage("a.woff2", font(8, 16, 0, 0))).toBeNull();
    expect(wellFormedImage("a.woff2", font(48, 0, 0, 0))).toBeNull();
  });
});
