// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (hdmxLength: number, version: number, numRecords: number, sizeDeviceRecord: number): Uint8Array => {
  const bytes = new Uint8Array(100 + hdmxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "hdmx");
  view.setUint32(36, 100);
  view.setUint32(40, hdmxLength);
  if (hdmxLength >= 2) view.setUint16(100, version);
  if (hdmxLength >= 4) view.setUint16(102, numRecords);
  if (hdmxLength >= 8) view.setUint32(104, sizeDeviceRecord);
  return bytes;
};

describe('scanner sfnt hdmx table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its hdmx table is version 0 with room for every device record", () => {
    expect(wellFormedImage("a.ttf", font(16, 0, 2, 4))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0, 1, 4))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 1, 2, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15, 0, 2, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 0, 2, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0, 0, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, 1, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 1, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(131078, 0, 0xffff, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(65544, 0, 0x8000, 2))).toBeNull();
  });
});
