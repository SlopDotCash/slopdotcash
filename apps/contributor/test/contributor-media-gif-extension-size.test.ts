// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function gif(extension: ReadonlyArray<number>): Uint8Array {
  const head = [...new TextEncoder().encode("GIF89a"), 0x80, 0x02, 0x68, 0x01, 0, 0, 0];
  const image = [0x2c, 0, 0, 0, 0, 0x80, 0x02, 0x68, 0x01, 0, 8, 255, ...new Array<number>(255).fill(0x5a), 45, ...new Array<number>(45).fill(0x5a), 0, 0x3b];
  return Uint8Array.from([...head, ...extension, ...image]);
}

describe('GIF extension blocks (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("requires the fixed first block size each known extension label declares", () => {
    expect(mediaKind(gif([0x21, 0xf9, 4, 0, 10, 0, 0, 0]), true)).toBe("image");
    expect(mediaKind(gif([0x21, 0xff, 11, ...new Array<number>(11).fill(0x41), 0]), true)).toBe("image");
    expect(mediaKind(gif([0x21, 0xf9, 0]), true)).toBeNull();
    expect(mediaKind(gif([0x21, 0xff, 3, 0x41, 0x42, 0x43, 0]), true)).toBeNull();
    expect(mediaKind(gif([0x21, 0x01, 4, 0, 0, 0, 0, 0]), true)).toBeNull();
  });
});
