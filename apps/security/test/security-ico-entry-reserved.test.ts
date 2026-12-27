// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const bitmap = (): Uint8Array => {
  const bytes = new Uint8Array(44);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, 1, true);
  view.setInt32(8, 2, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, 32, true);
  return bytes;
};

const ico = (reserved: number, entries = 1, planes = 1): Uint8Array => {
  const body = bitmap();
  const bytes = new Uint8Array(6 + 16 * entries + body.length * entries);
  const view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries, true);
  for (let i = 0; i < entries; i += 1) {
    const entry = 6 + 16 * i;
    bytes[entry] = 1;
    bytes[entry + 1] = 1;
    bytes[entry + 3] = i === entries - 1 ? reserved : 0;
    view.setUint16(entry + 4, i === entries - 1 ? planes : 1, true);
    view.setUint16(entry + 6, 32, true);
    view.setUint32(entry + 8, body.length, true);
    view.setUint32(entry + 12, 6 + 16 * entries + body.length * i, true);
    bytes.set(body, 6 + 16 * entries + body.length * i);
  }
  return bytes;
};

describe('scanner ICO entry structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when every entry's reserved byte is zero", () => {
    expect(wellFormedImage("a.ico", ico(0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0, 1, 0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ico", ico(1))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0x80))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0xff))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0, 2))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(1, 2))).toBeNull();
  });
});
