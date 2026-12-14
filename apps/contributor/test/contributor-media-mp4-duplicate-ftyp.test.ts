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
const moov = box("moov", trak("vide"));
const mdat = box("mdat", new Uint8Array(2000).fill(7));

describe('MP4 file type box (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("refuses a second ftyp box after the first", () => {
    expect(mediaKind(joined([ftyp, moov, mdat]), true)).toBe("video");
    expect(mediaKind(joined([ftyp, moov, mdat, ftyp]), true)).toBeNull();
    expect(mediaKind(joined([ftyp, moov, ftyp, mdat]), true)).toBeNull();
    expect(mediaKind(joined([ftyp, moov, mdat, box("styp", ftypPayload)]), true)).toBe("video");
  });
});
