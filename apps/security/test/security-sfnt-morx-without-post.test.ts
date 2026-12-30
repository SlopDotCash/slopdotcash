// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'post' — PostScript table; 'morx' — Extended Metamorphosis table):
// 'post' is a required table in every sfnt font; its header is version
// (Fixed), italicAngle (Fixed), underlinePosition (int16),
// underlineThickness (int16), isFixedPitch (uint32), minMemType42,
// maxMemType42, minMemType1 and maxMemType1 (uint32 each), so it is at
// least 32 bytes. A directory carrying 'morx' metamorphosis data with no
// 'post' has no PostScript glyph-name information, and a 'post' shorter
// than 32 bytes is truncated inside its header, so neither shape is a
// complete font. For WOFF the original length bounds the table. A
// bitmap-only 'bhed' font with no 'morx' is unchanged.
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
  tag === "head" || tag === "bhed" ? header() : tag === "post" ? [0, 3, 0, 0, ...new Array<number>(28).fill(0)] : [0, 0, 0, 0];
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
describe("scanner sfnt morx without post (OpenType post spec: required, 32-byte header through maxMemType1) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose morx is beside its required post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "morx", "post"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["morx", "post", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["morx", "post"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying morx with no post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "morx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["morx"]))).toBeNull();
  });
  it("rejects morx beside a truncated post shorter than 32 bytes, inside its header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["morx", body("morx")], ["post", new Array<number>(31).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["morx", body("morx")], ["post", new Array<number>(28).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["morx", body("morx")], ["post", [0, 0, 0], 31]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["morx", body("morx")], ["post", [0, 0, 0], 32]]))).toBe("woff");
  });
  it("rejects duplicate tags beside morx in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "morx", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["post", "post", "morx", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "morx", "morx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["morx", "morx", "post", "head"]))).toBeNull();
  });
});
