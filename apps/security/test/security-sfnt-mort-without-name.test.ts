// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'name' — Naming table; 'mort' — Glyph Metamorphosis table):
// 'name' is a required table in every sfnt font; its header is format
// (uint16), count (uint16) and stringOffset (uint16), so it is at least
// 6 bytes. A directory carrying 'mort' glyph-metamorphosis data with no 'name' has no
// naming records identifying the font, and a 'name' shorter than 6 bytes
// is truncated before stringOffset, so neither shape is a complete font.
// For WOFF the original length bounds the table. A bitmap-only 'bhed'
// font with no 'mort' is unchanged.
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
  tag === "head" || tag === "bhed" ? header() : tag === "name" ? [0, 0, 0, 0, 0, 6] : [0, 0, 0, 0];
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
describe("scanner sfnt mort without name (OpenType name spec: required, format/count/stringOffset uint16 header, at least 6 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose mort is beside its required name table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "mort", "name"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["mort", "name", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["mort", "name"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying mort with no name table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "mort"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "mort"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["mort"]))).toBeNull();
  });
  it("rejects mort beside a truncated name shorter than 6 bytes, before stringOffset", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["mort", body("mort")], ["name", [0, 0, 0, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["mort", body("mort")], ["name", [0, 0, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["mort", body("mort")], ["name", [0, 0, 0], 5]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["mort", body("mort")], ["name", [0, 0, 0], 6]]))).toBe("woff");
  });
  it("rejects duplicate tags beside mort in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "name", "mort", "name"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["name", "name", "mort", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "name", "mort", "mort"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["mort", "mort", "name", "head"]))).toBeNull();
  });
});
