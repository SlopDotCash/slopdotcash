// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'gasp' (grid-fitting and scan-conversion procedure) tells the rasterizer
// at which ppem sizes to grid-fit (hint) the glyphs and carries grayscale /
// symmetric-smoothing recommendations, so CFF-flavored fonts legitimately
// carry it too. Only a font with no outlines at all (no 'glyf', 'CFF ' or
// 'CFF2') prescribes rasterization for glyphs that cannot exist.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] => (tag === "head" ? header() : [0, 0, 0, 0]);
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

const sfnt = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tags.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woff = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 44 + 20 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt gasp without glyf (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose gasp is paired with its glyf outlines", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "gasp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp", "name", "glyf"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "glyf", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF ", "name", "gasp"]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF2", "gasp"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "CFF ", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "name"]))).toBe("sfnt");
  });
  it("rejects a font carrying gasp with no glyf outlines", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gasp"]))).toBeNull();
  });
});
