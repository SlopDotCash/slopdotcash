// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const align4 = (value: number) => Math.ceil(value / 4) * 4;

const sfnt = (flavor: number, tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  const lengths = tags.map((tag) => (tag === "head" || tag === "bhed" ? 54 : 4));
  const offsets: number[] = [];
  let end = directoryEnd;
  for (const length of lengths) {
    offsets.push(end);
    end += align4(length);
  }
  const bytes = new Uint8Array(end);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, flavor);
  view.setUint16(4, tags.length);
  tags.forEach((tag, index) => {
    const at = 12 + 16 * index;
    bytes.set(new TextEncoder().encode(tag), at);
    view.setUint32(at + 8, offsets[index] ?? 0);
    view.setUint32(at + 12, lengths[index] ?? 0);
  });
  return bytes;
};

const core = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post"];

describe('scanner sfnt required tables (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when the tables every OpenType font carries are present", () => {
    expect(wellFormedImage("a.ttf", sfnt(0x00010000, [...core, "glyf", "loca"]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt(0x4f54544f, [...core, "CFF "]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(0x00010000, ["head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0x00010000, core.filter((tag) => tag !== "maxp").concat("glyf", "loca")))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0x00010000, core.filter((tag) => tag !== "cmap").concat("glyf", "loca")))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0x00010000, [...core, "glyf"]))).toBeNull();
    expect(wellFormedImage("a.otf", sfnt(0x4f54544f, [...core, "glyf", "loca"]))).toBeNull();
  });
});
