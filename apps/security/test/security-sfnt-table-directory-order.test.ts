// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt fonts with a cmap and a head table. The OpenType
// specification requires the table records in the table directory to be
// sorted in ascending order by tag, so "cmap" must precede "head"; a
// directory listing "head" first is not a well-formed sfnt font.
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const record = (tag: string, offset: number, length: number): number[] => [
  ...[...tag].map((c) => c.charCodeAt(0)),
  ...u32(0),
  ...u32(offset),
  ...u32(length),
];
const sfnt = (tags: string[]): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  const bodies: Record<string, number[]> = { cmap: [0, 0, 0, 0], head: new Array<number>(12).fill(0), name: [0, 0, 0, 0] };
  let offset = directoryEnd;
  const records: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const body = bodies[tag] ?? [];
    records.push(...record(tag, offset, body.length));
    data.push(...body);
    offset += body.length;
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tags.length), ...u16(32), ...u16(1), ...u16(0), ...records, ...data]);
};

describe('scanner sfnt table directory order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its table records are sorted by tag", () => {
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "head", "name"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "name", "head"]))).toBeNull();
  });
});
