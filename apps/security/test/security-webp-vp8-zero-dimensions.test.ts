// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function webp(widthField: number, heightField: number): Uint8Array {
  const data = new Uint8Array(10);
  data.set([0x9d, 0x01, 0x2a], 3);
  new DataView(data.buffer).setUint16(6, widthField, true);
  new DataView(data.buffer).setUint16(8, heightField, true);
  const bytes = new Uint8Array(12 + 8 + data.length);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  bytes.set(new TextEncoder().encode("VP8 "), 12);
  new DataView(bytes.buffer).setUint32(16, data.length, true);
  bytes.set(data, 20);
  return bytes;
}

describe("security webp vp8 zero dimensions", () => {
  it("accepts a VP8 still image with nonzero dimensions", () => {
    expect(wellFormedImage("a.webp", webp(1, 1))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(640 | (1 << 14), 480 | (2 << 14)))).toBe("webp");
  });

  it("rejects a VP8 still image whose width or height is zero", () => {
    expect(wellFormedImage("a.webp", webp(0, 1))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1, 0))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0, 0))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1 << 14, 1))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1, 3 << 14))).toBeNull();
  });
});
