// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function losslessWebp(version: number, alpha: boolean): Uint8Array {
  const payload = new Uint8Array(300).fill(7);
  payload[0] = 0x2f;
  const bits = (639 | (359 << 14) | (alpha ? 1 << 28 : 0) | (version << 29)) >>> 0;
  new DataView(payload.buffer).setUint32(1, bits, true);
  const bytes = new Uint8Array(12 + 8 + payload.length);
  bytes.set([..."RIFF"].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set([..."WEBP"].map((character) => character.charCodeAt(0)), 8);
  bytes.set([..."VP8L"].map((character) => character.charCodeAt(0)), 12);
  new DataView(bytes.buffer).setUint32(16, payload.length, true);
  bytes.set(payload, 20);
  return bytes;
}

describe("lossless WebP media kind", () => {
  it("accepts VP8L version 0 and refuses a nonzero VP8L version", () => {
    expect(mediaKind(losslessWebp(0, false), true)).toBe("image");
    expect(mediaKind(losslessWebp(0, true), true)).toBe("image");
    expect(mediaKind(losslessWebp(1, false), true)).toBeNull();
    expect(mediaKind(losslessWebp(7, true), true)).toBeNull();
  });
});
