// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType specification, fvar and cmap tables): cmap is a
// required table in every OpenType font, mapping character codes to the glyphs
// a font provides, while fvar declares the variation axes and named instances
// of a variable font. A font carrying fvar but no cmap declares variations
// for glyphs no character code can reach, so it is not a well-formed font.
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
const fvar = ["fvar", 4] as const;
const cmap = ["cmap", 4] as const;
const glyf = ["glyf", 4] as const;

describe("scanner sfnt fvar table requires its cmap character map (OpenType spec: cmap is required in every OpenType font and maps character codes to glyphs) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an sfnt whose fvar table has its cmap companion, in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, fvar, cmap]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([head, cmap, fvar]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt([head, glyf]))).toBe("sfnt");
  });

  it("rejects an sfnt whose fvar table has no cmap companion", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, fvar]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([fvar, head]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([head, glyf, fvar]))).toBeNull();
  });

  it("rejects duplicate fvar or cmap tables before the companion guard", () => {
    expect(wellFormedImage("a.ttf", sfnt([head, fvar, fvar, cmap]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([head, fvar, cmap, cmap]))).toBeNull();
  });
});
