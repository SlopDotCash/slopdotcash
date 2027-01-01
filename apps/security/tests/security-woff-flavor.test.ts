// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format, header flavor field): Per the WOFF spec, the header flavor field carries the sfnt version of the input font (0x00010000 for TrueType-flavored, 'OTTO' for CFF-flavored, 'true' for Apple TrueType), the same versions a bare sfnt font may start with. A WOFF header naming any other flavor does not wrap a font this scanner would admit unwrapped.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const woff = (flavor: number[]): Uint8Array => {
  const entry = [...ascii("head"), ...u32(64), ...u32(4), ...u32(4), ...u32(0)];
  const head = [...ascii("wOFF"), ...flavor, ...u32(68), ...u16(1), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entry, 0, 0, 0, 0]);
};

describe("scanner WOFF flavor (WOFF header flavor is the sfnt version of the wrapped font) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font with a TrueType, CFF, or Apple sfnt flavor", () => {
    expect(wellFormedImage("a.woff", woff(u32(0x00010000)))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(ascii("OTTO")))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(ascii("true")))).toBe("woff");
  });
  it("rejects a WOFF header naming any other flavor", () => {
    expect(wellFormedImage("a.woff", woff(ascii("XXXX")))).toBeNull();
    expect(wellFormedImage("a.woff", woff(u32(0)))).toBeNull();
    expect(wellFormedImage("a.woff", woff(u32(0x00020000)))).toBeNull();
    expect(wellFormedImage("a.woff", woff(ascii("wOFF")))).toBeNull();
  });
});
