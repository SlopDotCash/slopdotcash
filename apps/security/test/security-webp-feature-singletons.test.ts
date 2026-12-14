// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + data.length + (data.length % 2));
  bytes.set(new TextEncoder().encode(type), 0);
  new DataView(bytes.buffer).setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}

function webp(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const body = joined([new TextEncoder().encode("WEBP"), ...parts]);
  const bytes = new Uint8Array(8 + body.length);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, body.length, true);
  bytes.set(body, 8);
  return bytes;
}

function vp8l(signature = 0x2f, size = 64): Uint8Array {
  const data = new Uint8Array(size);
  if (size > 0) data[0] = signature;
  return chunk("VP8L", data);
}

function vp8x(flag = 0): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = flag;
  return chunk("VP8X", data);
}

describe('WebP feature chunk singletons (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("allows at most one ICCP, one EXIF and one XMP chunk", () => {
    expect(wellFormedImage("image.webp", webp([vp8x(0x20), chunk("ICCP", new Uint8Array(8)), vp8l()]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8x(0x08), vp8l(), chunk("EXIF", new Uint8Array(8))]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8x(0x04), vp8l(), chunk("XMP ", new Uint8Array(8))]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8x(0x2c), chunk("ICCP", new Uint8Array(8)), vp8l(), chunk("EXIF", new Uint8Array(8)), chunk("XMP ", new Uint8Array(8))]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8x(0x20), chunk("ICCP", new Uint8Array(8)), chunk("ICCP", new Uint8Array(8)), vp8l()]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([vp8x(0x08), vp8l(), chunk("EXIF", new Uint8Array(8)), chunk("EXIF", new Uint8Array(8))]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([vp8x(0x04), vp8l(), chunk("XMP ", new Uint8Array(8)), chunk("XMP ", new Uint8Array(8))]))).toBeNull();
  });
});
