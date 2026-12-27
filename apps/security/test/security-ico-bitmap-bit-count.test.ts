// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const bitmap = (bits: number, planes = 1): Uint8Array => {
  const bytes = new Uint8Array(48); // header + XOR pixels + AND mask
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, 1, true);
  view.setInt32(8, 2, true);
  view.setUint16(12, planes, true);
  view.setUint16(14, bits, true);
  return bytes;
};

const ico = (bits: number, entries = 1, planes = 1): Uint8Array => {
  const body = bitmap(32);
  const bytes = new Uint8Array(6 + 16 * entries + body.length * entries);
  const view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries, true);
  for (let i = 0; i < entries; i += 1) {
    const entry = 6 + 16 * i;
    const image = bitmap(i === entries - 1 ? bits : 32, i === entries - 1 ? planes : 1);
    bytes[entry] = 1;
    bytes[entry + 1] = 1;
    view.setUint16(entry + 4, 1, true);
    view.setUint16(entry + 6, i === entries - 1 ? bits : 32, true);
    view.setUint32(entry + 8, image.length, true);
    view.setUint32(entry + 12, 6 + 16 * entries + image.length * i, true);
    bytes.set(image, 6 + 16 * entries + image.length * i);
  }
  return bytes;
};

describe('scanner ICO bitmap structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when the bitmap bit count is a supported depth", () => {
    expect(wellFormedImage("a.ico", ico(32))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(16))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(32, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ico", ico(32, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ico", ico(288))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0x8020))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0xff20))).toBeNull();
    expect(wellFormedImage("a.ico", ico(32, 2))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(288, 2))).toBeNull();
  });
});
