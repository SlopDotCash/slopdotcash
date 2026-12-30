// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType specification, Table Directory): each directory
// entry's checkSum is the sum of the table's uint32 words, the table padded
// with zero bytes to a multiple of four; for the 'head' table the
// checkSumAdjustment field is treated as zero. An sfnt whose declared table
// checksum disagrees with its table bytes is not a well-formed font.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
// One head table after a 28-byte offset table + directory.
const sfnt = (checksum: number, body: number[], trailing: number[] = []): Uint8Array =>
  new Uint8Array([
    ...u32(0x00010000),
    ...u16(1),
    ...u16(16),
    ...u16(0),
    ...u16(0),
    ...ascii("head"),
    ...u32(checksum),
    ...u32(28),
    ...u32(body.length),
    ...body,
    ...trailing,
  ]);

describe("scanner sfnt table directory checkSum matches table bytes (OpenType spec: Table Directory checkSum, head checkSumAdjustment zeroed) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an sfnt whose declared checksum matches its table", () => {
    expect(wellFormedImage("a.ttf", sfnt(0, new Array<number>(12).fill(0)))).toBe("sfnt");
    // First word 1 plus a nonzero checkSumAdjustment (zeroed for the sum).
    expect(wellFormedImage("a.ttf", sfnt(1, [...u32(1), ...u32(0), ...u32(0x12345678)]))).toBe("sfnt");
    // A 13-byte table is zero-padded: last byte 0x80 is the word 0x80000000,
    // whatever padding bytes follow it in the file.
    expect(
      wellFormedImage("a.ttf", sfnt(0x80000000, [...new Array<number>(12).fill(0), 0x80], [0xff, 0xff, 0xff])),
    ).toBe("sfnt");
  });

  it("rejects an sfnt whose declared checksum disagrees with its table", () => {
    expect(wellFormedImage("a.ttf", sfnt(1, new Array<number>(12).fill(0)))).toBeNull();
    // Checksum that wrongly includes checkSumAdjustment.
    expect(wellFormedImage("a.ttf", sfnt(1 + 0x12345678, [...u32(1), ...u32(0), ...u32(0x12345678)]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0, [...new Array<number>(12).fill(0), 0x80]))).toBeNull();
  });
});
