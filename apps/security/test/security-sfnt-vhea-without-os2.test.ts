// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
// 'OS/2' is a required table in every sfnt font (TrueType- and
// CFF-flavoured alike), beside the 'vhea' vertical header a font
// uses for vertical layout: even the shortest 'OS/2', version 0, is a fixed 68-byte
// record carrying the weight/width classes, fsType embedding
// permissions and first/last character indexes. A directory carrying
// 'vhea' with no 'OS/2' declares vertical metrics with no OS/2
// metrics at all, and an 'OS/2' shorter than 68 bytes is truncated
// before the end of even the version-0 record.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "vhea" ? [0, 1, 0, 0, ...new Array<number>(32).fill(0)] : tag === "OS/2" ? new Array<number>(68).fill(0) : [0, 0, 0, 0];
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
describe('scanner sfnt vhea without OS/2 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose vhea is beside its required OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea", "OS/2"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["OS/2", "vhea", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["vhea", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying vhea with no OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea", "vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea"]))).toBeNull();
  });
  it("rejects vhea beside a truncated OS/2 shorter than its fixed 68-byte version-0 record", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["vhea", body("vhea")], ["OS/2", new Array<number>(67).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["vhea", body("vhea")], ["OS/2", []]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["vhea", body("vhea")], ["OS/2", [0, 0, 0], 67]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["vhea", body("vhea")], ["OS/2", [0, 0, 0], 68]]))).toBe("woff");
  });
});
