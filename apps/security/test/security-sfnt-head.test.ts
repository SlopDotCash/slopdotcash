// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sfnt = (magic: number, headLength = 54): Uint8Array => {
  const tables = [
    ["head", headLength],
    ["name", 8],
  ] as const;
  const directory = new Uint8Array(12 + 16 * tables.length);
  const view = new DataView(directory.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let offset = directory.length;
  tables.forEach(([tag, length], index) => {
    directory.set(new TextEncoder().encode(tag), 12 + 16 * index);
    view.setUint32(12 + 16 * index + 8, offset);
    view.setUint32(12 + 16 * index + 12, length);
    offset += Math.ceil(length / 4) * 4;
  });
  const bytes = new Uint8Array(offset);
  bytes.set(directory);
  if (headLength >= 16) new DataView(bytes.buffer).setUint32(directory.length + 12, magic);
  return bytes;
};

describe('scanner sfnt head structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its head table is complete and carries the head magic number", () => {
    expect(wellFormedImage("a.ttf", sfnt(0x5f0f3cf5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0x5f0f3cf5, 12))).toBeNull();
  });
});
