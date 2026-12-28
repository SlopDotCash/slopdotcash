// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a trak (tracking) table at
// 56. The trak header is version (Fixed), format, horizOffset, vertOffset,
// and a reserved word; each non-zero data offset points at a TrackData block
// (nTracks, nSizes, sizeTableOffset, then 8-byte track entries whose value
// offset names nSizes int16 values), and sizeTableOffset names nSizes Fixed
// sizes. All of those offsets are from the start of the trak table and must
// land inside it.
const font = (mutate: ((view: DataView, trak: number) => void) | null, trakLength = 40): Uint8Array => {
  const bytes = new Uint8Array(mutate === null ? 56 : 56 + Math.ceil(trakLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, mutate === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (mutate === null) return bytes;
  tag(28, "trak");
  view.setUint32(36, 56);
  view.setUint32(40, trakLength);
  const trak = 56;
  if (trakLength >= 4) view.setUint32(trak, 0x00010000);
  if (trakLength >= 12) view.setUint16(trak + 6, 12);
  if (trakLength >= 20) {
    view.setUint16(trak + 12, 1);
    view.setUint16(trak + 14, 2);
    view.setUint32(trak + 16, 28);
  }
  if (trakLength >= 28) view.setUint16(trak + 26, 36);
  if (trakLength >= 36) view.setUint32(trak + 28, 0x000a0000);
  if (trakLength >= 40) view.setUint32(trak + 32, 0x00140000);
  mutate(view, trak);
  return bytes;
};

describe('scanner sfnt trak track data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its trak track data fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font((view, trak) => {
          view.setUint16(trak + 6, 0);
          view.setUint16(trak + 8, 12);
        }),
      ),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 8, 12)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 4, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 10, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 6, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 6, 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 6, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 6, 34)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 12, 5)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint32(trak + 16, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint32(trak + 16, 36)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 26, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint16(trak + 26, 38)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, trak) => view.setUint32(trak, 0x00020000)))).toBeNull();
  });
});
