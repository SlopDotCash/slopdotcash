// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType specification, fvar table): every font variation
// table begins with a 16-byte header (major/minor version, axes array offset,
// reserved, axis count, axis size, instance count and instance size, each a
// uint16). An fvar shorter than 16 bytes does not contain the axis and
// instance counts it is required to declare, so it is not a well-formed font.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

// Offset table + directory, then each table body in directory order.
const sfnt = (tables: ReadonlyArray<readonly [string, number]>): Uint8Array => {
  const directoryEnd = 12 + 16 * tables.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const bodies: number[] = [];
  for (const [tag, length] of tables) {
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(length));
    bodies.push(...new Array<number>(length).fill(0));
    offset += length;
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tables.length), ...u16(16), ...u16(0), ...u16(0), ...entries, ...bodies]);
};

const head = ["head", 12] as const;
const fvar16 = ["fvar", 16] as const;
const fvar36 = ["fvar", 36] as const;

describe("scanner sfnt fvar table must contain its full 16-byte header (OpenType spec: the fvar header declares axis and instance counts and sizes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an sfnt whose fvar table has a complete header, and one with no fvar", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, fvar16]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([fvar36, head]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([head]))).toBe("sfnt");
  });

  it("rejects an sfnt whose fvar table is truncated below its header", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, ["fvar", 15]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["fvar", 8], head]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([head, ["fvar", 0]]))).toBeNull();
  });

  it("rejects duplicate fvar tables before the length guard", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, fvar16, fvar16]))).toBeNull();
  });
});
