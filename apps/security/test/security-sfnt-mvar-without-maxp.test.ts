// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType specification, MVAR and maxp tables): MVAR carries
// variation data for font-wide metrics of a variable font, while maxp is the
// required maximum-profile table stating the memory and glyph limits those
// metrics are measured against. A font carrying MVAR but no maxp declares
// metric variations without the required profile, so it is not a well-formed
// font.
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
const mvar = ["MVAR", 4] as const;
const maxp = ["maxp", 4] as const;
const glyf = ["glyf", 4] as const;

describe("scanner sfnt MVAR table requires its maxp maximum profile (OpenType spec: MVAR varies font-wide metrics measured against the required maxp profile) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an sfnt whose MVAR table has its maxp companion, in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, mvar, maxp]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([head, maxp, mvar]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([head, glyf]))).toBe("sfnt");
  });

  it("rejects an sfnt whose MVAR table has no maxp companion", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, mvar]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([mvar, head]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([head, glyf, mvar]))).toBeNull();
  });

  it("rejects duplicate MVAR or maxp tables before the companion guard", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, mvar, mvar, maxp]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([head, mvar, maxp, maxp]))).toBeNull();
  });
});
