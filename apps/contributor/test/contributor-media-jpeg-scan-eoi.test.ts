// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

const SOF = Uint8Array.of(0xff, 0xc0, 0, 17, 8, 1, 0x68, 2, 0x80, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
const SOS = Uint8Array.of(0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);
const EOI = Uint8Array.of(0xff, 0xd9);

function concat(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function scan(fill: number, length: number): Uint8Array {
  return new Uint8Array(length).fill(fill);
}

function jpeg(tail: ReadonlyArray<Uint8Array>): Uint8Array {
  return concat([Uint8Array.of(0xff, 0xd8), SOF, SOS, ...tail]);
}

describe('JPEG scan termination (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("walks the scan to its EOI instead of measuring to the end of the buffer", () => {
    expect(mediaKind(jpeg([scan(0x11, 300), EOI]), true)).toBe("image");
    // Stuffed FF00 bytes and restart markers are scan data.
    expect(mediaKind(jpeg([scan(0x11, 150), Uint8Array.of(0xff, 0x00, 0xff, 0xd0), scan(0x22, 150), EOI]), true)).toBe("image");
    // An EOI mid-buffer ends the image: data after it is not image
    // evidence, even when the buffer also ends with FFD9.
    expect(mediaKind(jpeg([scan(0x11, 300), EOI, scan(0x50, 300), EOI]), true)).toBeNull();
    // A frame marker inside the scan is a second frame header, not
    // scan bytes.
    expect(mediaKind(jpeg([scan(0x11, 300), SOF, scan(0x11, 300), EOI]), true)).toBeNull();
    // Progressive layout: a table segment between two scans, then EOI.
    const dht = Uint8Array.of(0xff, 0xc4, 0, 4, 0, 0);
    expect(mediaKind(jpeg([scan(0x11, 200), dht, SOS, scan(0x22, 200), EOI]), true)).toBe("image");
    // A ranged read may end inside the scan; a complete file may not.
    expect(mediaKind(jpeg([scan(0x11, 300)]), false)).toBe("image");
    expect(mediaKind(jpeg([scan(0x11, 300)]), true)).toBeNull();
  });

  it("accepts a ranged progressive read wherever the boundary falls after a scan", () => {
    // A table segment declaring 31 bytes with only 6 present: the
    // read ends inside the segment after the scan.
    const truncatedDht = Uint8Array.of(0xff, 0xc4, 0, 31, 0, 0);
    expect(mediaKind(jpeg([scan(0x11, 300), truncatedDht]), false)).toBe("image");
    // The read ends in the next segment header.
    expect(mediaKind(jpeg([scan(0x11, 300), Uint8Array.of(0xff, 0xc4, 0)]), false)).toBe("image");
    // The read ends exactly after a complete table segment.
    const dht = Uint8Array.of(0xff, 0xc4, 0, 4, 0, 0);
    expect(mediaKind(jpeg([scan(0x11, 300), dht]), false)).toBe("image");
    // Below 256 scan bytes the same boundaries still refuse.
    expect(mediaKind(jpeg([scan(0x11, 100), truncatedDht]), false)).toBeNull();
    expect(mediaKind(jpeg([scan(0x11, 100), Uint8Array.of(0xff, 0xc4, 0)]), false)).toBeNull();
    // A complete file ending in a table segment still needs its EOI.
    expect(mediaKind(jpeg([scan(0x11, 300), truncatedDht]), true)).toBeNull();
  });
});
