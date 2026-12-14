// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";
import { concatenated, pngChunk } from "./fixtures/artifacts/media.ts";

const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function ihdrChunk(colorType: number, bitDepth = 8): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  data[8] = bitDepth;
  data[9] = colorType;
  return pngChunk("IHDR", data);
}

const idat = pngChunk("IDAT", new Uint8Array(300).fill(0x5a));
const iend = pngChunk("IEND", new Uint8Array(0));
const plte = pngChunk("PLTE", Uint8Array.from([0, 0, 0, 255, 255, 255]));

describe('PNG palette media kind (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("accepts an indexed PNG only with one palette before its image data", () => {
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), plte, idat, iend]), true)).toBe("image");
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), idat, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), idat, plte, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), plte, plte, idat, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), pngChunk("PLTE", new Uint8Array(4)), idat, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3, 1), pngChunk("PLTE", new Uint8Array(9)), idat, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(0), plte, idat, iend]), true)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(6), idat, iend]), true)).toBe("image");
  });

  it("refuses ranged prefixes the whole file would refuse (complete=false)", () => {
    // Indexed with no palette, truncated mid-IDAT.
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), idat.subarray(0, 268)]), false)).toBeNull();
    // Truncated mid-way through a duplicate PLTE (after a valid palette + IDAT).
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), plte, idat, plte.subarray(0, 10)]), false)).toBeNull();
    // Truncated mid-way through a post-IDAT PLTE.
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(6), idat, plte.subarray(0, 10)]), false)).toBeNull();
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(0), idat, plte.subarray(0, 10)]), false)).toBeNull();
    // A valid indexed prefix truncated mid-IDAT still reads as an image.
    expect(mediaKind(concatenated([pngSignature, ihdrChunk(3), plte, idat.subarray(0, 268)]), false)).toBe("image");
  });
});
