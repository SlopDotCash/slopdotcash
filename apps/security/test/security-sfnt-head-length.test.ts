// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const encoder = new TextEncoder();

function sfnt(tables: ReadonlyArray<readonly [string, number]>): Uint8Array {
  const directory = new Uint8Array(12 + 16 * tables.length);
  const view = new DataView(directory.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  let offset = directory.length;
  tables.forEach(([tag, length], index) => {
    directory.set(encoder.encode(tag), 12 + 16 * index);
    view.setUint32(12 + 16 * index + 8, offset);
    view.setUint32(12 + 16 * index + 12, length);
    offset += Math.ceil(length / 4) * 4;
  });
  return Uint8Array.from([...directory, ...new Uint8Array(offset - directory.length)]);
}

describe('sfnt head table length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires the head table to be exactly 54 bytes", () => {
    expect(wellFormedImage("font.ttf", sfnt([["head", 54], ["name", 8]]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt([["head", 12], ["name", 8]]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt([["head", 53], ["name", 8]]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt([["head", 55], ["name", 8]]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt([["head", 100], ["name", 8]]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt([["name", 8]]))).toBeNull();
  });
});
