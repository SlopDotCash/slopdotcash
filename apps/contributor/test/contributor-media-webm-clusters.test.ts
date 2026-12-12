// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function hexBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function ebmlSize(length: number): Uint8Array {
  if (length < 0x7f) return Uint8Array.of(0x80 | length);
  return Uint8Array.of(0x40 | (length >> 8), length & 0xff);
}

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function ebmlElement(idHex: string, payload: Uint8Array): Uint8Array {
  return concatBytes([hexBytes(idHex), ebmlSize(payload.length), payload]);
}

function webmWithClusters(blockSizes: ReadonlyArray<number>): Uint8Array {
  const header = ebmlElement("1a45dfa3", ebmlElement("4282", new TextEncoder().encode("webm")));
  const videoSettings = ebmlElement(
    "e0",
    concatBytes([ebmlElement("b0", Uint8Array.of(0x02, 0x80)), ebmlElement("ba", Uint8Array.of(0x01, 0x68))]),
  );
  const trackEntry = ebmlElement("ae", concatBytes([ebmlElement("83", Uint8Array.of(1)), ebmlElement("86", new TextEncoder().encode("V_VP9")), videoSettings]));
  const tracks = ebmlElement("1654ae6b", trackEntry);
  const clusters = blockSizes.map((size) => {
    const payload = new Uint8Array(size);
    payload[0] = 0x81;
    payload.fill(0x5a, 4);
    return ebmlElement("1f43b675", ebmlElement("a3", payload));
  });
  const segment = ebmlElement("18538067", concatBytes([tracks, ...clusters]));
  return concatBytes([header, segment]);
}

describe("WebM multi-cluster media kind", () => {
  it("recognizes a WebM video when the first cluster is small and a later cluster carries payload", () => {
    expect(mediaKind(webmWithClusters([300]), true)).toBe("video");
    expect(mediaKind(webmWithClusters([40, 300]), true)).toBe("video");
    expect(mediaKind(webmWithClusters([40, 80]), true)).toBeNull();
    expect(mediaKind(webmWithClusters([]), true)).toBeNull();
  });
});
