// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const align4 = (value: number) => Math.ceil(value / 4) * 4;

const sfnt = (headTag: string, headLength: number): Uint8Array => {
  const tables = [
    [headTag, headLength],
    ["name", 8],
  ] as const;
  const directoryEnd = 12 + 16 * tables.length;
  const offsets: number[] = [];
  let end = directoryEnd;
  for (const [, length] of tables) {
    offsets.push(end);
    end += align4(length);
  }
  const bytes = new Uint8Array(end);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  tables.forEach(([tag, length], index) => {
    const at = 12 + 16 * index;
    bytes.set(new TextEncoder().encode(tag), at);
    view.setUint32(at + 8, offsets[index] ?? 0);
    view.setUint32(at + 12, length);
  });
  return bytes;
};

describe('scanner sfnt head table length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head table is complete", () => {
    expect(wellFormedImage("a.ttf", sfnt("head", 54))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt("bhed", 54))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt("head", 12))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 16))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 53))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("bhed", 20))).toBeNull();
  });
});
