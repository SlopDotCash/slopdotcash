// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u32 = (value: number): Array<number> => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const u16 = (value: number): Array<number> => [(value >> 8) & 0xff, value & 0xff];
// One "head" table at offset 64; compressedLength < originalLength marks a
// zlib-compressed table, equality marks a stored table.
const woff = (data: ReadonlyArray<number>, originalLength: number): Uint8Array =>
  new Uint8Array([
    0x77, 0x4f, 0x46, 0x46, ...u32(0x00010000), ...u32(64 + data.length), ...u16(1), ...u16(0),
    ...u32(44), ...u16(1), ...u16(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0),
    0x68, 0x65, 0x61, 0x64, ...u32(64), ...u32(data.length), ...u32(originalLength), ...u32(0),
    ...data,
  ]);

describe('scanner WOFF compressed-table zlib header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF as media only when a compressed table carries a valid zlib header", () => {
    expect(wellFormedImage("a.woff", woff([1, 2, 3, 4], 4))).toBe("woff");
    expect(wellFormedImage("a.woff", woff([0x78, 0x9c, 0, 0, 0, 0, 0, 0], 16))).toBe("woff");
    // Wrong compression method, oversized window, bad check bits, preset
    // dictionary flag, and a stream too short to hold a header.
    expect(wellFormedImage("a.woff", woff([0x77, 0x09, 0, 0, 0, 0, 0, 0], 16))).toBeNull();
    expect(wellFormedImage("a.woff", woff([0x88, 0x1c, 0, 0, 0, 0, 0, 0], 16))).toBeNull();
    expect(wellFormedImage("a.woff", woff([0x78, 0x9d, 0, 0, 0, 0, 0, 0], 16))).toBeNull();
    expect(wellFormedImage("a.woff", woff([0x78, 0xbb, 0, 0, 0, 0, 0, 0], 16))).toBeNull();
    expect(wellFormedImage("a.woff", woff([0x78], 16))).toBeNull();
  });
});
