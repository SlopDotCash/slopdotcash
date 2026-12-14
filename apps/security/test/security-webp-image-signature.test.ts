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

describe('WebP still-image signature (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires a nonempty VP8 or VP8L chunk, with the VP8L signature byte", () => {
    expect(wellFormedImage("image.webp", webp([vp8l()]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8l(0x2f, 3)]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([chunk("VP8 ", Uint8Array.of(0x9d, 0x01))]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8x(), vp8l()]))).toBe("webp");
    expect(wellFormedImage("image.webp", webp([vp8l(0x00)]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([vp8l(0x2e)]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([chunk("VP8L", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([chunk("VP8 ", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("image.webp", webp([vp8x(), chunk("VP8L", new Uint8Array(0))]))).toBeNull();
  });
});
