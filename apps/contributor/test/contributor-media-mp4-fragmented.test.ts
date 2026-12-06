// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function isoBoxBytes(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  for (let index = 0; index < 4; index += 1) {
    bytes[4 + index] = type.charCodeAt(index);
  }
  bytes.set(payload, 8);
  return bytes;
}

function ftypBox(brand = "cmfv"): Uint8Array {
  const payload = new Uint8Array(12);
  for (let index = 0; index < 4; index += 1) {
    payload[index] = brand.charCodeAt(index);
    payload[8 + index] = "isom".charCodeAt(index);
  }
  return isoBoxBytes("ftyp", payload);
}

function moovVideoBox(width = 640, height = 360): Uint8Array {
  const hdlrPayload = new Uint8Array(12);
  for (let index = 0; index < 4; index += 1) {
    hdlrPayload[8 + index] = "vide".charCodeAt(index);
  }
  const sampleEntry = new Uint8Array(86);
  const sampleView = new DataView(sampleEntry.buffer);
  sampleView.setUint32(0, 86);
  for (let index = 0; index < 4; index += 1) {
    sampleEntry[4 + index] = "avc1".charCodeAt(index);
  }
  sampleView.setUint16(32, width);
  sampleView.setUint16(34, height);
  const stsdPayload = new Uint8Array(8 + sampleEntry.length);
  new DataView(stsdPayload.buffer).setUint32(4, 1);
  stsdPayload.set(sampleEntry, 8);
  const stbl = isoBoxBytes("stbl", isoBoxBytes("stsd", stsdPayload));
  const minf = isoBoxBytes("minf", stbl);
  const mdia = isoBoxBytes("mdia", concatBytes([isoBoxBytes("hdlr", hdlrPayload), minf]));
  return isoBoxBytes("moov", isoBoxBytes("trak", mdia));
}

describe("fragmented and ranged ISO BMFF video media kind", () => {
  it("accumulates mdat bytes across fragments and accepts ranged cutoffs inside later boxes after moov and payload", () => {
    const fragmentedSmall = concatBytes([
      ftypBox("cmfv"),
      moovVideoBox(),
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(450).fill(1)),
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(450).fill(2)),
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(450).fill(3)),
    ]);
    expect(mediaKind(fragmentedSmall, true)).toBe("video");

    const ftypDash = ftypBox("dash");
    const moov = moovVideoBox();
    const fragmentedLarge = concatBytes([
      ftypDash,
      moov,
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(2048).fill(7)),
      isoBoxBytes("moof", new Uint8Array(256).fill(9)),
      isoBoxBytes("mdat", new Uint8Array(2048).fill(8)),
    ]);
    const cutoffInMoof = fragmentedLarge.subarray(0, ftypDash.length + moov.length + 40 + 2056 + 60);
    expect(mediaKind(cutoffInMoof, false)).toBe("video");
    expect(mediaKind(cutoffInMoof, true)).toBeNull();

    const withTrailingFree = concatBytes([
      ftypBox("isom"),
      moovVideoBox(),
      isoBoxBytes("mdat", new Uint8Array(2048).fill(5)),
      isoBoxBytes("free", new Uint8Array(500)),
    ]);
    expect(mediaKind(withTrailingFree.subarray(0, withTrailingFree.length - 100), false)).toBe("video");

    const cutoffInExtendedHeader = concatBytes([
      ftypBox("isom"),
      moovVideoBox(),
      isoBoxBytes("mdat", new Uint8Array(2048).fill(5)),
      Uint8Array.from([0x00, 0x00, 0x00, 0x01, 0x66, 0x72, 0x65, 0x65, 0x00, 0x00, 0x00, 0x00]),
    ]);
    expect(mediaKind(cutoffInExtendedHeader, false)).toBe("video");
    expect(mediaKind(cutoffInExtendedHeader, true)).toBeNull();
  });

  it("still rejects insufficient total mdat payload, truncated moov, and non-ASCII trailing box types", () => {
    const tooSmall = concatBytes([
      ftypBox("cmfv"),
      moovVideoBox(),
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(400)),
      isoBoxBytes("moof", new Uint8Array(32)),
      isoBoxBytes("mdat", new Uint8Array(400)),
    ]);
    expect(mediaKind(tooSmall, true)).toBeNull();

    const garbageTail = concatBytes([
      ftypBox("isom"),
      moovVideoBox(),
      isoBoxBytes("mdat", new Uint8Array(2048).fill(5)),
      Uint8Array.from([0, 0, 1, 0, 0x00, 0xff, 0x01, 0x02, 0xaa, 0xbb]),
    ]);
    expect(mediaKind(garbageTail, false)).toBeNull();

    const ftyp = ftypBox("isom");
    const truncatedMoov = concatBytes([ftyp, moovVideoBox()]).subarray(0, ftyp.length + 20);
    expect(mediaKind(truncatedMoov, false)).toBeNull();
  });
});
