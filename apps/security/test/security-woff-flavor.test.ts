// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const woff = (flavor: number): Uint8Array => {
  const bytes = new Uint8Array(68);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(4, flavor);
  view.setUint32(8, bytes.length);
  view.setUint16(12, 1);
  view.setUint32(16, bytes.length);
  bytes.set(new TextEncoder().encode("head"), 44);
  view.setUint32(48, 64);
  view.setUint32(52, 4);
  view.setUint32(56, 4);
  return bytes;
};

describe('scanner WOFF flavor (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF as media only when its flavor names a real sfnt font", () => {
    expect(wellFormedImage("a.woff", woff(0x00010000))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0x4f54544f))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0x74727565))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0))).toBeNull();
    expect(wellFormedImage("a.woff", woff(0x774f4646))).toBeNull();
    expect(wellFormedImage("a.woff", woff(0x58585858))).toBeNull();
  });
});
