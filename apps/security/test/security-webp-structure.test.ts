// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + data.length + (data.length % 2));
  bytes.set(new TextEncoder().encode(type), 0);
  new DataView(bytes.buffer).setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}

function webp(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(12 + parts.reduce((sum, part) => sum + part.length, 0));
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  let offset = 12;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function vp8(width: number, height: number): Uint8Array {
  const data = new Uint8Array(10);
  data.set([0, 0, 0, 0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8]);
  return chunk("VP8 ", data);
}

function vp8l(width: number, height: number): Uint8Array {
  const data = new Uint8Array(5);
  data[0] = 0x2f;
  new DataView(data.buffer).setUint32(1, (width - 1) | ((height - 1) << 14), true);
  return chunk("VP8L", data);
}

function vp8x(width: number, height: number, flags = 0): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = flags;
  const put = (at: number, value: number) => {
    data[at] = value & 0xff;
    data[at + 1] = (value >> 8) & 0xff;
    data[at + 2] = (value >> 16) & 0xff;
  };
  put(4, width - 1);
  put(7, height - 1);
  return chunk("VP8X", data);
}

function anmf(frame: Uint8Array): Uint8Array {
  return chunk("ANMF", new Uint8Array([...new Uint8Array(16), ...frame]));
}

describe('scanner WebP structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its image chunk names a real image on its canvas", () => {
    expect(wellFormedImage("a.webp", webp([vp8(1, 1)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8l(1, 1)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8l(640, 360)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(1, 1, 2), chunk("ANIM", new Uint8Array(6)), anmf(vp8l(1, 1))]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([chunk("VP8 ", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([chunk("VP8L", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([chunk("VP8L", new Uint8Array([0, 0, 0, 0, 0]))]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8(0, 1)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8l(320, 180)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8l(1, 1), vp8l(1, 1)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(1, 1, 2), chunk("ANIM", new Uint8Array(6)), chunk("ANMF", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(1, 1, 2), chunk("ANIM", new Uint8Array(6)), chunk("ANMF", new Uint8Array(16))]))).toBeNull();
  });
});
