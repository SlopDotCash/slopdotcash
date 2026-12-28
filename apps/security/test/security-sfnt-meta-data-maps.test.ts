// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (metaLength: number, dataMapsCount: number): Uint8Array => {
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
  if (metaLength >= 4) view.setUint32(100, 1);
  if (metaLength >= 16) view.setUint32(112, dataMapsCount);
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
  });
});
