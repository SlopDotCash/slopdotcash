// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function woff(flavor: string | number): Uint8Array {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("wOFF"), 0);
  if (typeof flavor === "string") bytes.set(new TextEncoder().encode(flavor), 4);
  else view.setUint32(4, flavor);
  view.setUint32(8, bytes.length);
  view.setUint16(12, 1);
  bytes.set(new TextEncoder().encode("head"), 44);
  view.setUint32(48, 64);
  return bytes;
}

function woff2(flavor: string | number): Uint8Array {
  const bytes = new Uint8Array(48);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("wOF2"), 0);
  if (typeof flavor === "string") bytes.set(new TextEncoder().encode(flavor), 4);
  else view.setUint32(4, flavor);
  view.setUint32(8, bytes.length);
  view.setUint16(12, 1);
  return bytes;
}

describe('scanner WOFF flavor (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF/WOFF2 as media only when its flavor is an sfnt flavor", () => {
    expect(wellFormedImage("a.woff", woff("OTTO"))).toBe("woff");
    expect(wellFormedImage("a.woff", woff("true"))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(0x00010000))).toBe("woff");
    expect(wellFormedImage("a.woff", woff("XXXX"))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2("OTTO"))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2("true"))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2(0x00010000))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2("XXXX"))).toBeNull();
  });
});
