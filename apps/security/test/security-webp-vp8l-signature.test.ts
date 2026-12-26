// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const webp = (payload: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(20 + payload.length + (payload.length % 2));
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set(new TextEncoder().encode("WEBPVP8L"), 8);
  new DataView(bytes.buffer).setUint32(16, payload.length, true);
  bytes.set(payload, 20);
  return bytes;
};

describe('scanner WebP VP8L signature (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossless WebP as media only with the VP8L signature and version zero", () => {
    expect(wellFormedImage("a.webp", webp(new Uint8Array([0x2f, 0, 0, 0, 0])))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(new Uint8Array([0x00, 0, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(new Uint8Array([0x2f, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(new Uint8Array([0x2f, 0, 0, 0, 0x20])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(new Uint8Array([0x2f, 0, 0, 0, 0x10])))).toBe("webp");
  });
});
