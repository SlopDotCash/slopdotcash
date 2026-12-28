
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// ltag: version (uint32, 1), flags (uint32), numTags (uint32); each tag record
// is an offset/length pair (uint16 each) naming a UTF-16BE string inside the table.
const font = (ltagLength: number, setup?: (view: DataView, offset: number) => void): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(ltagLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "ltag");
  view.setUint32(36, 56);
  view.setUint32(40, ltagLength);
  setup?.(view, 56);
  return bytes;
};

const ltag = (
  ltagLength: number,
  numTags: number,
  records: ReadonlyArray<readonly [number, number]>,
  version = 1,
): Uint8Array =>
  font(ltagLength, (view, offset) => {
    view.setUint32(offset, version);
    view.setUint32(offset + 8, numTags);
    records.forEach(([stringOffset, stringLength], index) => {
      view.setUint16(offset + 12 + 4 * index, stringOffset);
      view.setUint16(offset + 14 + 4 * index, stringLength);
    });
  });

describe('scanner sfnt ltag tag strings (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every ltag tag string it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", ltag(12, 0, []))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", ltag(20, 1, [[16, 4]]))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        ltag(28, 2, [
          [20, 4],
          [24, 4],
        ]),
      ),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(12, 0, [], 2))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(16, 2, [[16, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(18, 1, [[12, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(18, 1, [[16, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(20, 1, [[16, 3]]))).toBeNull();
    expect(wellFormedImage("a.ttf", ltag(20, 1, [[18, 4]]))).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        ltag(28, 2, [
          [20, 4],
          [26, 4],
        ]),
      ),
    ).toBeNull();
  });
});
