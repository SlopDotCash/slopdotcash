// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an EBSC table at 56. The
// EBSC header is version (Fixed 2.0) and numSizes (uint32), followed by
// numSizes 28-byte BitmapScale records: horizontal and vertical line
// metrics (12 bytes each), then ppemX, ppemY, substitutePpemX, and
// substitutePpemY (uint8 each) naming the strike sizes being scaled.
const font = (ebsc?: { records: ReadonlyArray<ReadonlyArray<number>>; version?: number; length?: number }): Uint8Array => {
  const count = ebsc === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const ebscOffset = headOffset + 12;
  const ebscLength = ebsc === undefined ? 0 : (ebsc.length ?? 8 + 28 * ebsc.records.length);
  const total = ebsc === undefined ? headOffset + 12 : ebscOffset + Math.ceil(ebscLength / 4) * 4;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, headOffset);
  view.setUint32(24, 12);
  if (ebsc !== undefined) {
    tag(28, "EBSC");
    view.setUint32(36, ebscOffset);
    view.setUint32(40, ebscLength);
    if (ebscLength >= 4) view.setUint32(ebscOffset, ebsc.version ?? 0x00020000);
    if (ebscLength >= 8) view.setUint32(ebscOffset + 4, ebsc.records.length);
    ebsc.records.forEach((ppem, i) => {
      ppem.forEach((value, j) => {
        if (8 + 28 * i + 24 + j < ebscLength) bytes[ebscOffset + 8 + 28 * i + 24 + j] = value;
      });
    });
  }
  return bytes;
};

describe('scanner sfnt EBSC table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every EBSC scale record names real strike sizes", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    // An EBSC naming no strike sizes at all is refused, not vacuous.
    expect(wellFormedImage("a.ttf", font({ records: [] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12], [255, 1, 1, 255]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ records: [[0, 16, 12, 12]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 0, 12, 12]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 0, 12]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12], [24, 24, 0, 24]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12]], version: 0x00010000 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12]], length: 32 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ records: [[16, 16, 12, 12]], length: 40 }))).toBeNull();
  });
});
