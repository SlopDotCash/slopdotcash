// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'post' — PostScript table; 'gasp' — Grid-fitting and
// Scan-conversion Procedure table): 'post' is a required table in every
// OpenType font, and its header is 32 bytes (version, italicAngle,
// underlinePosition, underlineThickness, isFixedPitch, min/maxMemType42,
// min/maxMemType1), so a 'post' shorter than 32 bytes is truncated inside
// its header. A directory carrying 'gasp' grid-fitting data with no 'post'
// declares scan-conversion behaviour for a font with no PostScript table, so
// neither shape is a complete font. For WOFF the original length bounds the
// table. A bitmap-only 'bhed' font with no 'gasp' is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "post" ? new Array<number>(32).fill(0) : [0, 0, 0, 0];
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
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

const sfntSized = (pairs: ReadonlyArray<readonly [string, number[]]>): Uint8Array => {
  const directoryEnd = 12 + 16 * pairs.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table] of pairs) {
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(pairs.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woffSized = (pairs: ReadonlyArray<readonly [string, number[], number?]>): Uint8Array => {
  const directoryEnd = 44 + 20 * pairs.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table, orig] of pairs) {
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(orig ?? table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(pairs.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};
describe("scanner sfnt gasp without post (OpenType post spec: required, 32-byte header) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose gasp is beside its required post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp", "post"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["gasp", "post", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["gasp", "post"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying gasp with no post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp"]))).toBeNull();
  });
  it("rejects gasp beside a truncated post shorter than its 32-byte header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["gasp", body("gasp")], ["post", new Array<number>(31).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["gasp", body("gasp")], ["post", new Array<number>(8).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["gasp", body("gasp")], ["post", [0, 0], 31]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["gasp", body("gasp")], ["post", [0, 0], 32]]))).toBe("woff");
  });
  it("rejects duplicate tags beside gasp in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "gasp", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["post", "post", "gasp", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "gasp", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["gasp", "gasp", "post", "head"]))).toBeNull();
  });
});
