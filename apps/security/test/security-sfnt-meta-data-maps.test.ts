// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (metaLength: number, dataMapsCount: number, maps?: ReadonlyArray<readonly [number, number]>, version = 1): Uint8Array => {
  const bytes = new Uint8Array(100 + metaLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "meta");
  view.setUint32(36, 100);
  view.setUint32(40, metaLength);
  if (metaLength >= 4) view.setUint32(100, version);
  if (metaLength >= 16) view.setUint32(112, dataMapsCount);
  // Each DataMap record is tag, dataOffset, dataLength (offsets from the
  // start of the meta table); by default the data sits right after the
  // records and fills the rest of the table.
  for (let i = 0; i < dataMapsCount && 16 + 12 * i + 12 <= metaLength; i += 1) {
    const [dataOffset, dataLength] = maps?.[i] ?? [16 + 12 * dataMapsCount, Math.max(0, metaLength - 16 - 12 * dataMapsCount)];
    view.setUint32(100 + 16 + 12 * i + 4, dataOffset);
    view.setUint32(100 + 16 + 12 * i + 8, dataLength);
  }
  return bytes;
};

describe('scanner sfnt meta data maps (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its meta table holds every data map it declares", () => {
    expect(wellFormedImage("a.ttf", font(16, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(40, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(27, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0))).toBeNull();
    // Every declared map's data must lie inside the table, after the header
    // and records, and the version word must be 1.
    expect(wellFormedImage("a.ttf", font(28, 1, [[1000000, 999]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 1, [[0, 4]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 1, [[28, 1]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, undefined, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, undefined, 0))).toBeNull();
  });
});
