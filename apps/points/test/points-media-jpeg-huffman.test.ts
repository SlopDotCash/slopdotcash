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

function segment(marker: number, payload: Uint8Array): Uint8Array {
  const length = payload.length + 2;
  return concatBytes([Uint8Array.from([0xff, marker, (length >> 8) & 0xff, length & 0xff]), payload]);
}

function huffmanTable(classAndId: number, counts: ReadonlyArray<number>, symbols: Uint8Array): Uint8Array {
  return concatBytes([Uint8Array.from([classAndId, ...counts]), symbols]);
}

const oneSymbolCounts = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function jpeg(huffmanPayload: Uint8Array): Uint8Array {
  const frame = segment(
    0xc0,
    Uint8Array.from([0x08, 0x00, 0xb4, 0x01, 0x40, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]),
  );
  const scan = segment(0xda, Uint8Array.from([0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]));
  return concatBytes([
    Uint8Array.from([0xff, 0xd8]),
    segment(0xc4, huffmanPayload),
    frame,
    scan,
    new Uint8Array(300).fill(0x11),
    Uint8Array.from([0xff, 0xd9]),
  ]);
}

describe('JPEG Huffman tables (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts whole Huffman tables and refuses a segment that does not carry them whole", () => {
    const dc = huffmanTable(0x00, oneSymbolCounts, Uint8Array.from([0x00]));
    const ac = huffmanTable(0x10, oneSymbolCounts, Uint8Array.from([0x01]));
    expect(jpegMedia(jpeg(dc), true)).toMatchObject({ kind: imageKind, width: 320, height: 180 });
    expect(jpegMedia(jpeg(concatBytes([dc, ac])), true).kind).toBe(imageKind);

    const shortSymbols = huffmanTable(0x00, [5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], Uint8Array.from([0x00, 0x01]));
    expect(jpegMedia(jpeg(shortSymbols), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(concatBytes([dc, Uint8Array.from([0x00])])), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(new Uint8Array(0)), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(huffmanTable(0x20, oneSymbolCounts, Uint8Array.from([0x00]))), true).kind).toBe(noKind);
    expect(jpegMedia(jpeg(huffmanTable(0x04, oneSymbolCounts, Uint8Array.from([0x00]))), true).kind).toBe(noKind);

    const tooManySymbols = huffmanTable(
      0x00,
      [255, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      new Uint8Array(257).fill(0x00),
    );
    expect(jpegMedia(jpeg(tooManySymbols), true).kind).toBe(noKind);
  });
});
