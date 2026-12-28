// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (version: number, fftmLength: number): Uint8Array => {
  const bytes = new Uint8Array(100 + fftmLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "FFTM");
  view.setUint32(36, 100);
  view.setUint32(40, fftmLength);
  if (fftmLength >= 4) view.setUint32(100, version);
  return bytes;
};

// Two FFTM entries: a valid 28-byte version 1 record first, then a second
// FFTM with the given version/length. Every FFTM entry must be validated,
// not just the first.
const fontDupFftm = (secondVersion: number, secondLength: number): Uint8Array => {
  const bytes = new Uint8Array(100 + secondLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 12);
  tag(28, "FFTM");
  view.setUint32(36, 72);
  view.setUint32(40, 28);
  tag(44, "FFTM");
  view.setUint32(52, 100);
  view.setUint32(56, secondLength);
  view.setUint32(72, 1);
  if (secondLength >= 4) view.setUint32(100, secondVersion);
  return bytes;
};

describe('scanner sfnt FFTM table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its FFTM table is the fixed 28-byte version 1 record", () => {
    expect(wellFormedImage("a.ttf", font(1, 28))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 28))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 28))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 28))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 27))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 29))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFftm(0, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFftm(1, 28))).toBeNull();
  });
});
