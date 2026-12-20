// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const vp8l = (payload: ReadonlyArray<number>): Uint8Array => {
  const bytes = new Uint8Array(20 + payload.length + (payload.length % 2));
  const view = new DataView(bytes.buffer);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, bytes.length - 8, true);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12);
  view.setUint32(16, payload.length, true);
  bytes.set(payload, 20);
  return bytes;
};

describe('scanner VP8L header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a VP8L WebP as media only when its lossless header is whole and current", () => {
    expect(wellFormedImage("a.webp", vp8l([0x2f, 0, 0, 0, 0]))).toBe("webp");
    expect(wellFormedImage("a.webp", vp8l([0x2e, 0, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.webp", vp8l([0x2f, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.webp", vp8l([0x2f, 0, 0, 0, 0x20]))).toBeNull();
  });
});
