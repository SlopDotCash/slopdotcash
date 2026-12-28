// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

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

function trak(handler: string, codec = "avc1"): Uint8Array {
  const entry = new Uint8Array(86);
  const view = new DataView(entry.buffer);
  view.setUint32(0, entry.length);
  entry.set(new TextEncoder().encode(codec), 4);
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

describe('MP4 movie box (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("refuses a second moov instead of letting it replace the first", () => {
    expect(mediaOf(joined([ftyp, box("moov", trak("vide")), mdat]), true ).kind).toBe(videoKind);
    expect(mediaOf(joined([ftyp, box("moov", trak("soun")), mdat, box("moov", trak("vide"))]), true).kind).toBe(noKind);
    expect(mediaOf(joined([ftyp, box("moov", trak("vide")), mdat, box("moov", trak("vide"))]), true).kind).toBe(noKind);
  });

  it("counts an avc3 sample entry as a video track, like the contributor artifact validator", () => {
    expect(mediaOf(joined([ftyp, box("moov", trak("vide", "avc3")), mdat]), true).kind).toBe(videoKind);
  });
});
