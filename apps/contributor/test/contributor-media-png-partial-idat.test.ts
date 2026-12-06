// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";
import { crc32 } from "../src/render/archive.ts";

const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) {
    bytes[4 + index] = type.charCodeAt(index);
  }
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

function ihdrChunk(width = 640, height = 360): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data[8] = 8;
  data[9] = 6;
  return pngChunk("IHDR", data);
}

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

describe('PNG ranged prefix media kind (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("recognizes partial multi-IDAT PNGs and trailing metadata chunks once total IDAT bytes reach 256", () => {
    const iend = pngChunk("IEND", new Uint8Array(0));

    const multiIdat = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(65400).fill(0x5a)),
      pngChunk("IDAT", new Uint8Array(8192).fill(0x42)),
      iend,
    ]);
    const prefix64k = multiIdat.subarray(0, 65536);
    expect(mediaKind(prefix64k, false)).toBe("image");
    expect(mediaKind(prefix64k, true)).toBeNull();

    const splitIdat = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(140).fill(1)),
      pngChunk("IDAT", new Uint8Array(300).fill(2)),
      iend,
    ]);
    expect(mediaKind(splitIdat.subarray(0, 8 + 25 + 152 + 8 + 150), false)).toBe("image");

    const trailingText = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(1024).fill(3)),
      pngChunk("tEXt", new Uint8Array(500).fill(65)),
      iend,
    ]);
    expect(mediaKind(trailingText.subarray(0, 8 + 25 + 1036 + 8 + 100), false)).toBe("image");
  });

  it("still rejects insufficient partial IDAT payload, bad CRCs, and non-PNG trailing garbage", () => {
    const iend = pngChunk("IEND", new Uint8Array(0));

    const tooSmall = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(100).fill(1)),
      pngChunk("IDAT", new Uint8Array(300).fill(2)),
      iend,
    ]);
    expect(mediaKind(tooSmall.subarray(0, 8 + 25 + 112 + 8 + 100), false)).toBeNull();

    const corruptIdat = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(512).fill(4)),
      pngChunk("IDAT", new Uint8Array(512).fill(5)),
    ]);
    corruptIdat[8 + 25 + 8 + 512] ^= 0xff;
    expect(mediaKind(corruptIdat.subarray(0, 8 + 25 + 524 + 8 + 50), false)).toBeNull();

    const garbageTail = concatBytes([
      pngSignature,
      ihdrChunk(),
      pngChunk("IDAT", new Uint8Array(512).fill(6)),
      Uint8Array.from([0, 0, 1, 0, 0xff, 0x00, 0x01, 0x02, 0xaa, 0xbb]),
    ]);
    expect(mediaKind(garbageTail, false)).toBeNull();
  });
});
