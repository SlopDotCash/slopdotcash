// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function jpeg(sosPayload: Uint8Array): Uint8Array {
  const sof = Uint8Array.of(0xff, 0xc0, 0, 17, 8, 1, 0x68, 2, 0x80, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
  const sos = new Uint8Array(4 + sosPayload.length);
  sos.set([0xff, 0xda, 0, sosPayload.length + 2]);
  sos.set(sosPayload, 4);
  const bytes = new Uint8Array(2 + sof.length + sos.length + 300 + 2);
  bytes.set([0xff, 0xd8]);
  bytes.set(sof, 2);
  bytes.set(sos, 2 + sof.length);
  bytes.fill(0x11, 2 + sof.length + sos.length, bytes.length - 2);
  bytes.set([0xff, 0xd9], bytes.length - 2);
  return bytes;
}

describe('JPEG scan table selectors (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("requires each Td/Ta entropy table selector to be 0-3", () => {
    expect(mediaKind(jpeg(Uint8Array.of(3, 1, 0x00, 2, 0x11, 3, 0x33, 0, 63, 0)), true)).toBe("image");
    expect(mediaKind(jpeg(Uint8Array.of(3, 1, 0x00, 2, 0x99, 3, 0x11, 0, 63, 0)), true)).toBeNull();
    expect(mediaKind(jpeg(Uint8Array.of(3, 1, 0x40, 2, 0x11, 3, 0x11, 0, 63, 0)), true)).toBeNull();
    expect(mediaKind(jpeg(Uint8Array.of(3, 1, 0x00, 2, 0x11, 3, 0x04, 0, 63, 0)), true)).toBeNull();
  });
});
