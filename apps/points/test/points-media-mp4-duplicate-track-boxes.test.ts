// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

const encoder = new TextEncoder();

function box(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(encoder.encode(type), 4);
  bytes.set(payload, 8);
  return bytes;
}

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function ftyp(): Uint8Array {
  const payload = new Uint8Array(16);
  payload.set(encoder.encode("isom"), 0);
  payload.set(encoder.encode("avc1"), 8);
  return box("ftyp", payload);
}

function stsd(codec: string): Uint8Array {
  const entry = new Uint8Array(86);
  const view = new DataView(entry.buffer);
  view.setUint32(0, entry.length);
  entry.set(encoder.encode(codec), 4);
  view.setUint16(32, 640);
  view.setUint16(34, 360);
  const payload = new Uint8Array(8 + entry.length);
  new DataView(payload.buffer).setUint32(4, 1);
  payload.set(entry, 8);
  return box("stsd", payload);
}

function hdlr(handler: string): Uint8Array {
  const payload = new Uint8Array(24);
  payload.set(encoder.encode(handler), 8);
  return box("hdlr", payload);
}

function mdia(handler: string, codec: string): Uint8Array {
  return box("mdia", joined([hdlr(handler), box("minf", box("stbl", stsd(codec)))]));
}

function movie(track: Uint8Array): Uint8Array {
  return joined([ftyp(), box("moov", box("trak", track)), box("mdat", new Uint8Array(2048).fill(7))]);
}

describe("MP4 evidence track boxes", () => {
  it("recognizes a track that names its media once", () => {
    expect(mediaOf(movie(mdia("vide", "avc1")), true).kind).toBe(videoKind);
  });

  it("refuses a track carrying a second mdia, hdlr or stsd", () => {
    expect(mediaOf(movie(joined([mdia("vide", "avc1"), mdia("soun", "mp4a")])), true).kind).toBe(noKind);
    const secondHandler = box("mdia", joined([hdlr("vide"), hdlr("soun"), box("minf", box("stbl", stsd("avc1")))]));
    expect(mediaOf(movie(secondHandler), true).kind).toBe(noKind);
    const secondDescription = box(
      "mdia",
      joined([hdlr("vide"), box("minf", box("stbl", joined([stsd("avc1"), stsd("mp4a")])))]),
    );
    expect(mediaOf(movie(secondDescription), true).kind).toBe(noKind);
  });
});
