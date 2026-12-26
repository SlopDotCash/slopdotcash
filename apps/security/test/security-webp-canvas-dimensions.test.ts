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

function vp8x(width: number, height: number): Uint8Array {
  const data = new Uint8Array(10);
  const put = (at: number, value: number) => { data[at] = value & 0xff; data[at + 1] = (value >> 8) & 0xff; data[at + 2] = (value >> 16) & 0xff; };
  put(4, width - 1);
  put(7, height - 1);
  return chunk("VP8X", data);
}

function vp8l(width: number, height: number): Uint8Array {
  const data = new Uint8Array(5);
  data[0] = 0x2f;
  new DataView(data.buffer).setUint32(1, (width - 1) | ((height - 1) << 14), true);
  return chunk("VP8L", data);
}

function vp8(width: number, height: number): Uint8Array {
  const data = new Uint8Array(10);
  data.set([0x9d, 0x01, 0x2a], 3);
  new DataView(data.buffer).setUint16(6, width, true);
  new DataView(data.buffer).setUint16(8, height, true);
  return chunk("VP8 ", data);
}

function anmf(x: number, y: number, width: number, height: number, sub: ReadonlyArray<Uint8Array>): Uint8Array {
  const head = new Uint8Array(16);
  const put = (at: number, value: number) => { head[at] = value & 0xff; head[at + 1] = (value >> 8) & 0xff; head[at + 2] = (value >> 16) & 0xff; };
  put(0, x / 2); put(3, y / 2); put(6, width - 1); put(9, height - 1);
  const data = new Uint8Array(16 + sub.reduce((sum, part) => sum + part.length, 0));
  data.set(head, 0);
  let offset = 16;
  for (const part of sub) { data.set(part, offset); offset += part.length; }
  return chunk("ANMF", data);
}

function webp(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const body = new Uint8Array(4 + parts.reduce((sum, part) => sum + part.length, 0));
  body.set(new TextEncoder().encode("WEBP"), 0);
  let offset = 4;
  for (const part of parts) { body.set(part, offset); offset += part.length; }
  const bytes = new Uint8Array(8 + body.length);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, body.length, true);
  bytes.set(body, 8);
  return bytes;
}

describe('scanner WebP canvas dimensions (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its still image matches the VP8X canvas", () => {
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8l(640, 360)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8(640, 360)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8l(640, 360)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8l(320, 360)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8l(640, 180)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), vp8(320, 180)]))).toBeNull();
    // An unreadable still-image header under a canvas refuses, not passes.
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), chunk("VP8L", new Uint8Array(4))]))).toBeNull();
    const badSignature = vp8l(640, 360); badSignature[8] = 0x2e;
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), badSignature]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), chunk("VP8 ", new Uint8Array(9))]))).toBeNull();
    // Animated frames must fit the canvas and carry a matching image.
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), anmf(0, 0, 640, 360, [vp8l(640, 360)])]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), chunk("ANMF", new Uint8Array(16))]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), anmf(0, 0, 641, 360, [vp8l(641, 360)])]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), anmf(2, 0, 640, 360, [vp8l(640, 360)])]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), anmf(0, 0, 640, 360, [vp8l(320, 360)])]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(640, 360), anmf(0, 0, 640, 360, [])]))).toBeNull();
  });
});
