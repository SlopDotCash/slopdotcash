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

function jpeg(restartSegment: Uint8Array): Uint8Array {
  const frame = Uint8Array.from([
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xb4, 0x01, 0x40,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  const scanHeader = Uint8Array.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  return concatBytes([
    Uint8Array.from([0xff, 0xd8]),
    frame,
    restartSegment,
    scanHeader,
    new Uint8Array(300).fill(0x11),
    Uint8Array.from([0xff, 0xd9]),
  ]);
}

function restartInterval(length: number, payload: ReadonlyArray<number>): Uint8Array {
  return Uint8Array.from([0xff, 0xdd, (length >> 8) & 0xff, length & 0xff, ...payload]);
}

describe('JPEG restart interval segments (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts a whole Define Restart Interval segment and refuses any other length", () => {
    expect(jpegMedia(jpeg(restartInterval(4, [0x00, 0x00])), true)).toMatchObject({ kind: imageKind, width: 320, height: 180 });
    expect(jpegMedia(jpeg(restartInterval(4, [0x00, 0x08])), true).kind).toBe(imageKind);
    expect(jpegMedia(jpeg(restartInterval(4, [0xff, 0xff])), true).kind).toBe(imageKind);
    expect(jpegMedia(jpeg(restartInterval(2, [])), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(restartInterval(3, [0x00])), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(restartInterval(5, [0x00, 0x08, 0x00])), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(restartInterval(6, [0x00, 0x08, 0x00, 0x00])), true).kind).toBe(noKind);
  });
});
