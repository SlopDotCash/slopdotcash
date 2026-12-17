import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
const webp = (payload: number[]) => {
  const bytes = new Uint8Array(20 + payload.length + (payload.length % 2));
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set(new TextEncoder().encode("WEBPVP8L"), 8);
  new DataView(bytes.buffer).setUint32(16, payload.length, true);
  bytes.set(payload, 20);
  return bytes;
};
describe("empty webp image chunk", () => {
  it("an empty VP8L chunk is not a well-formed webp image", () => {
    expect(wellFormedImage("a.webp", webp([]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([0x2f, 0, 0, 0, 0]))).toBe("webp");
  });
});
