// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cvarLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cvarLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "cvar");
  view.setUint32(36, 100);
  view.setUint32(40, cvarLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (cvarLength >= 2) view.setUint16(100, major);
  if (cvarLength >= 4) view.setUint16(102, minor);
  return bytes;
};

const duplicateFont = (tagName: string, first: readonly [number, number, number], second: readonly [number, number, number]): Uint8Array => {
  const bytes = new Uint8Array(240);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 100);
  view.setUint32(24, 54);
  tag(28, tagName);
  view.setUint32(36, 160);
  view.setUint32(40, first[0]);
  tag(44, tagName);
  view.setUint32(52, 200);
  view.setUint32(56, second[0]);
  view.setUint32(100, 0x00010000);
  view.setUint32(112, 0x5f0f3cf5);
  view.setUint16(118, 1000);
  view.setUint16(160, first[1]);
  view.setUint16(162, first[2]);
  view.setUint16(200, second[1]);
  view.setUint16(202, second[2]);
  return bytes;
};

describe('scanner sfnt cvar table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its cvar table names the defined 1.0 version at full 8-byte header length", () => {
    expect(wellFormedImage("a.ttf", font(8, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateFont("cvar", [8, 1, 0], [4, 1, 0]))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateFont("cvar", [8, 1, 0], [8, 1, 0]))).toBeNull();
  });
});
