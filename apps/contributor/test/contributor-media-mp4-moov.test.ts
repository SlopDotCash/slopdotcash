// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody, mediaKind } from "../src/artifacts/media.ts";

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

function ftyp(brands: ReadonlyArray<string>): Uint8Array {
  const payload = new Uint8Array(8 + brands.length * 4);
  payload.set(encoder.encode(brands[0] ?? "isom"), 0);
  brands.forEach((brand, index) => {
    payload.set(encoder.encode(brand), 8 + index * 4);
  });
  return box("ftyp", payload);
}

function stsd(codec: string, width: number, height: number): Uint8Array {
  const entry = new Uint8Array(86);
  const view = new DataView(entry.buffer);
  view.setUint32(0, entry.length);
  entry.set(encoder.encode(codec), 4);
  view.setUint16(32, width);
  view.setUint16(34, height);
  const payload = new Uint8Array(8 + entry.length);
  new DataView(payload.buffer).setUint32(4, 1);
  payload.set(entry, 8);
  return box("stsd", payload);
}

function trak(handler: string, codec: string): Uint8Array {
  const hdlrPayload = new Uint8Array(24);
  hdlrPayload.set(encoder.encode(handler), 8);
  const mdia = box("mdia", joined([box("hdlr", hdlrPayload), box("minf", box("stbl", stsd(codec, 640, 360)))]));
  return box("trak", mdia);
}

function moov(track: Uint8Array, padding = 0): Uint8Array {
  return box("moov", padding === 0 ? track : joined([track, box("free", new Uint8Array(padding))]));
}

function malformedChild(): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setUint32(0, 4);
  bytes.set(encoder.encode("free"), 4);
  return bytes;
}

const videoTrack = trak("vide", "avc1");
const audioTrack = trak("soun", "mp4a");
const mediaData = box("mdat", new Uint8Array(70_000).fill(7));
const avcBrands = ["isom", "iso2", "avc1", "mp41"];
const audioBrands = ["isom", "iso2", "mp41"];
const prefixLimit = 65_536;

const faststart = joined([ftyp(avcBrands), moov(videoTrack), mediaData]);
const moovAtEnd = joined([ftyp(avcBrands), mediaData, moov(videoTrack)]);
const audioOnly = joined([ftyp(audioBrands), mediaData, moov(audioTrack)]);
const moovOnlyPrefix = joined([ftyp(avcBrands), moov(videoTrack, 70_000), mediaData]);
const straddledMoov = joined([ftyp(avcBrands), box("mdat", new Uint8Array(64_000).fill(7)), moov(videoTrack, 70_000)]);
const smallPayload = joined([ftyp(avcBrands), box("mdat", new Uint8Array(500).fill(7)), box("free", new Uint8Array(70_000)), moov(videoTrack)]);
const m4vAtEnd = joined([ftyp(["M4V ", "M4V ", "mp42"]), mediaData, moov(videoTrack)]);
const m4vOnlyAtEnd = joined([ftyp(["M4V ", "M4V "]), mediaData, moov(videoTrack)]);
const corruptMoovPrefix = joined([
  ftyp(avcBrands),
  box("mdat", new Uint8Array(64_000).fill(7)),
  box("moov", joined([malformedChild(), new Uint8Array(70_000)])),
]);

describe("MP4 evidence video recognition from a partial read", () => {
  it("baseline: recognizes a complete faststart MP4 as video", () => {
    expect(mediaKind(faststart, true)).toBe("video");
  });

  it("baseline: recognizes a complete moov-at-end MP4 as video", () => {
    expect(mediaKind(moovAtEnd, true)).toBe("video");
  });

  it("recognizes a moov-at-end MP4 from its first 64 KiB", () => {
    expect(mediaKind(moovAtEnd.subarray(0, prefixLimit), false)).toBe("video");
  });

  it("accepts a ranged moov-at-end MP4 as video evidence", () => {
    const verdict = judgeBody(
      {
        status: 206,
        contentType: "video/mp4",
        contentLength: String(prefixLimit),
        contentRange: `bytes 0-${prefixLimit - 1}/${moovAtEnd.length}`,
        bytes: moovAtEnd.subarray(0, prefixLimit),
        ended: false,
      },
      { rowId: "walkthrough-video", expectedKind: "video", extension: ".mp4", fullContentLimit: undefined },
    );
    expect(verdict.valid).toBe(true);
  });

  it("recognizes an MP4 whose moov is cut by the partial read but whose video track is readable", () => {
    expect(mediaKind(straddledMoov.subarray(0, prefixLimit), false)).toBe("video");
  });

  it("recognizes a moov-at-end M4V from its first 64 KiB", () => {
    expect(mediaKind(m4vAtEnd.subarray(0, prefixLimit), false)).toBe("video");
  });

  it("recognizes a moov-at-end M4V with only M4V brands from its first 64 KiB", () => {
    expect(mediaKind(m4vOnlyAtEnd.subarray(0, prefixLimit), false)).toBe("video");
  });

  it("still refuses a complete audio-only M4V with only M4V brands", () => {
    expect(mediaKind(joined([ftyp(["M4V ", "M4V "]), mediaData, moov(audioTrack)]), true)).toBeNull();
  });

  it("still refuses a prefix that shows a video moov but no media payload", () => {
    expect(mediaKind(moovOnlyPrefix.subarray(0, prefixLimit), false)).toBeNull();
  });

  it("still refuses a moov-at-end MP4 whose observed media payload is too small", () => {
    expect(mediaKind(smallPayload.subarray(0, prefixLimit), false)).toBeNull();
  });

  it("still refuses an audio-only MP4 from its first 64 KiB", () => {
    expect(mediaKind(audioOnly.subarray(0, prefixLimit), false)).toBeNull();
  });

  it("still refuses a complete audio-only MP4", () => {
    expect(mediaKind(audioOnly, true)).toBeNull();
  });

  it("still refuses a complete audio-only MP4 that claims a video codec brand", () => {
    expect(mediaKind(joined([ftyp(avcBrands), mediaData, moov(audioTrack)]), true)).toBeNull();
  });

  it("still refuses a partial read whose observed moov child is malformed", () => {
    expect(mediaKind(corruptMoovPrefix.subarray(0, prefixLimit), false)).toBeNull();
  });
});
