// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, jpegMedia, noKind } from "../src/collect/evidence/media.ts";

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function startOfFrame(width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
}

function jpeg(frames: ReadonlyArray<Uint8Array>): Uint8Array {
  const scanHeader = Uint8Array.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  return concatBytes([
    Uint8Array.from([0xff, 0xd8]),
    ...frames,
    scanHeader,
    new Uint8Array(300).fill(0x11),
    Uint8Array.from([0xff, 0xd9]),
  ]);
}

describe('JPEG frame headers (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts one frame and refuses a second frame header before the scan", () => {
    expect(jpegMedia(jpeg([startOfFrame(320, 180)]), true)).toMatchObject({ kind: imageKind, width: 320, height: 180 });
    expect(jpegMedia(jpeg([startOfFrame(320, 180), startOfFrame(4000, 3000)]), true).kind).toBe(noKind);
  });
});
