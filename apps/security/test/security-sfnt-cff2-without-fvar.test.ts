// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'CFF2' is the outline table of an OpenType variable font: unlike the
// static 'CFF ' table, its glyphs vary along the variation axes that
// only the 'fvar' table declares. A directory carrying 'CFF2' with no
// 'fvar' at all declares no axes for those outlines to vary along, so
// it does not name a complete variable font. The 'fvar' header is a
// fixed 16 bytes (version, axesArrayOffset, reserved, axisCount,
// axisSize, instanceCount, instanceSize), so a shorter 'fvar' is no
// variation header either.
const fvarTable = (): number[] => [0, 1, 0, 0, 0, 16, 0, 2, 0, 1, 0, 20, 0, 0, 0, 0]; // version 1.0, 16-byte header
const cff2Table = (): number[] => [2, 0, 5, 0, 0, 0, 0, 0]; // major 2, headerSize 5
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "fvar" ? fvarTable() : tag === "CFF2" ? cff2Table() : tag === "maxp" ? [0, 1, 0, 0, 0, 1] : [0, 0, 0, 0];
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

describe('scanner sfnt CFF2 without fvar (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a variable font whose CFF2 outlines sit beside their fvar axes", () => {
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF2", "fvar"]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt(["fvar", "head", "CFF2", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "CFF2", "fvar"]))).toBe("woff");
    // A static CFF font declares no variation axes and is unchanged.
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF "]))).toBe("sfnt");
    // A bitmap-only font names 'bhed', not 'CFF2', and is unchanged.
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying CFF2 with no fvar table", () => {
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF2"]))).toBeNull();
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF2", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "CFF2"]))).toBeNull();
  });
  it("rejects CFF2 beside a truncated fvar shorter than its 16-byte header", () => {
    expect(wellFormedImage("a.otf", sfntSized([["head", header()], ["CFF2", cff2Table()], ["fvar", fvarTable().slice(0, 8)]]))).toBeNull();
    expect(wellFormedImage("a.otf", sfntSized([["head", header()], ["CFF2", cff2Table()], ["fvar", []]]))).toBeNull();
    expect(wellFormedImage("a.otf", sfntSized([["head", header()], ["CFF2", cff2Table()], ["fvar", fvarTable()]]))).toBe("sfnt");
    // WOFF: the original length is the fvar size, not compressed length.
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["CFF2", cff2Table()], ["fvar", fvarTable().slice(0, 8), 8]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["CFF2", cff2Table()], ["fvar", fvarTable().slice(0, 8), 16]]))).toBe("woff");
  });
});
