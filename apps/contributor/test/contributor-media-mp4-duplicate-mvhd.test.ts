// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function box(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(payload, 8);
  return bytes;
}

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function trak(handler: string): Uint8Array {
  const entry = new Uint8Array(86);
  const view = new DataView(entry.buffer);
  view.setUint32(0, entry.length);
  entry.set(new TextEncoder().encode("avc1"), 4);
  view.setUint16(32, 640);
  view.setUint16(34, 360);
  const stsdPayload = new Uint8Array(8 + entry.length);
  new DataView(stsdPayload.buffer).setUint32(4, 1);
  stsdPayload.set(entry, 8);
  const hdlr = new Uint8Array(24);
  hdlr.set(new TextEncoder().encode(handler), 8);
  return box("trak", box("mdia", joined([box("hdlr", hdlr), box("minf", box("stbl", box("stsd", stsdPayload)))])));
}

const ftypPayload = new Uint8Array(16);
ftypPayload.set(new TextEncoder().encode("isom"), 0);
ftypPayload.set(new TextEncoder().encode("isom"), 8);
ftypPayload.set(new TextEncoder().encode("mp41"), 12);
const ftyp = box("ftyp", ftypPayload);
const mdat = box("mdat", new Uint8Array(2000).fill(7));
const mvhd = box("mvhd", new Uint8Array(100));

function mp4(moovChildren: ReadonlyArray<Uint8Array>): Uint8Array {
  return joined([ftyp, box("moov", joined(moovChildren)), mdat]);
}

describe('MP4 movie header box (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("refuses a second mvhd box inside moov", () => {
    expect(mediaKind(mp4([trak("vide")]), true)).toBe("video");
    expect(mediaKind(mp4([mvhd, trak("vide")]), true)).toBe("video");
    expect(mediaKind(mp4([trak("vide"), mvhd]), true)).toBe("video");
    expect(mediaKind(mp4([mvhd, mvhd, trak("vide")]), true)).toBeNull();
    expect(mediaKind(mp4([trak("vide"), mvhd, mvhd]), true)).toBeNull();
    expect(mediaKind(mp4([mvhd, trak("vide"), mvhd]), true)).toBeNull();
    const rangedCut = joined([ftyp, mdat, box("moov", joined([trak("vide"), mvhd, mvhd]))]);
    expect(mediaKind(rangedCut.subarray(0, rangedCut.length - 50), false)).toBeNull();
    const rangedSingle = joined([ftyp, mdat, box("moov", joined([trak("vide"), mvhd]))]);
    expect(mediaKind(rangedSingle.subarray(0, rangedSingle.length - 50), false)).toBe("video");
    const rangedDuplicate = joined([ftyp, mdat, box("moov", joined([trak("vide"), mvhd, mvhd, trak("vide")]))]);
    expect(mediaKind(rangedDuplicate.subarray(0, rangedDuplicate.length - 10), false)).toBeNull();
  });
});
