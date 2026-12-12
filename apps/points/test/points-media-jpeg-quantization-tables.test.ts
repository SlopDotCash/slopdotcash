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

function quantizationSegment(payload: Uint8Array): Uint8Array {
  const length = payload.length + 2;
  return concatBytes([Uint8Array.from([0xff, 0xdb, (length >> 8) & 0xff, length & 0xff]), payload]);
}

function table(precisionAndDestination: number, values: number): Uint8Array {
  return concatBytes([Uint8Array.from([precisionAndDestination]), new Uint8Array(values).fill(16)]);
}

function jpeg(quantization: Uint8Array): Uint8Array {
  const frame = Uint8Array.from([
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xb4, 0x01, 0x40, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  const scanHeader = Uint8Array.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  return concatBytes([
    Uint8Array.from([0xff, 0xd8]),
    quantization,
    frame,
    scanHeader,
    new Uint8Array(300).fill(0x11),
    Uint8Array.from([0xff, 0xd9]),
  ]);
}

describe('JPEG quantization tables (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts whole quantization tables and refuses an empty, truncated or mislabelled table segment", () => {
    expect(jpegMedia(jpeg(quantizationSegment(table(0x00, 64))), true)).toMatchObject({ kind: imageKind, width: 320, height: 180 });
    expect(jpegMedia(jpeg(quantizationSegment(concatBytes([table(0x00, 64), table(0x01, 64)]))), true).kind).toBe(imageKind);
    expect(jpegMedia(jpeg(quantizationSegment(table(0x13, 128))), true).kind).toBe(imageKind);
    expect(jpegMedia(jpeg(quantizationSegment(new Uint8Array(0))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(quantizationSegment(table(0x00, 63))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(quantizationSegment(concatBytes([table(0x00, 64), Uint8Array.from([0x01])]))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(quantizationSegment(table(0x10, 64))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(quantizationSegment(table(0x20, 64))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(quantizationSegment(table(0x04, 64))), true).kind).toBe(noKind);
  });
});
