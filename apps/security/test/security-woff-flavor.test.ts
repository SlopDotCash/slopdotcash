// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const woff = (flavor: number): Uint8Array => {
  const bytes = new Uint8Array(80);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("wOFF"), 0);
  view.setUint32(4, flavor);
  view.setUint32(8, 80);
  view.setUint16(12, 1);
  view.setUint16(14, 0);
  view.setUint32(16, 76);
  bytes.set(new TextEncoder().encode("head"), 44);
  view.setUint32(48, 64);
  view.setUint32(52, 16);
  view.setUint32(56, 16);
  return bytes;
};

describe('scanner WOFF flavor (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF as media only when its flavor names an sfnt version a decoder knows", () => {
    expect(wellFormedImage("a.woff", woff(0x00010000))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0x4f54544f))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0x74727565))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0xdeadbeef))).toBeNull();
  });
});
