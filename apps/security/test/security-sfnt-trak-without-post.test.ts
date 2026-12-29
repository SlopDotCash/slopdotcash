// Spec: OpenType spec, 'post' table (https://learn.microsoft.com/en-us/typography/opentype/spec/post)
// — post is a required table in every sfnt font and its fixed header is 32 bytes
// (version, italicAngle, underline position/thickness, isFixedPitch, and the
// Type 42 / Type 1 memory bounds); trak tracking data without that naming
// table beside it does not make a complete font.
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
describe("scanner sfnt trak without post (OpenType post table spec: required, 32-byte fixed header)", () => {
  it("admits a font whose trak is beside its required post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hhea", "maxp", "name", "OS/2", "trak", "post"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["post", "trak", "OS/2", "name", "maxp", "hhea", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "trak", "post"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying trak with no post table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hhea", "maxp", "name", "OS/2", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hhea", "maxp", "name", "OS/2", "trak"]))).toBeNull();
  });
  it("rejects trak beside a truncated post shorter than its 32-byte fixed header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["trak", [0, 0, 0, 0]], ["post", body("post").slice(0, 31)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["trak", [0, 0, 0, 0]], ["post", [0, 0, 0], 31]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["trak", [0, 0, 0, 0]], ["post", [0, 0, 0], 32]]))).toBe("woff");
  });
  it("rejects duplicate post tables beside trak in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak", "post", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["trak", [0, 0, 0, 0]], ["post", body("post").slice(0, 31)], ["post", body("post")]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["trak", [0, 0, 0, 0]], ["post", body("post")], ["post", body("post").slice(0, 31)]]))).toBeNull();
  });
});
