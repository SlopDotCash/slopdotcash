// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A GIF embeds at most one ICC profile, in an application extension whose
// 11-byte identifier/authentication code is "ICCRGBG1012" (ICC.1 Annex B.5).
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));
const application = (identifier: string): number[] => [0x21, 0xff, 11, ...text(identifier), 1, 0, 0];
const icc = application("ICCRGBG1012");
const netscape = application("NETSCAPE2.0");
// GIF89a, 1x1 logical screen without a global colour table, one 1x1 image, trailer.
const gif = (...extensions: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([
    ...text("GIF89a"),
    1, 0, 1, 0, 0, 0, 0,
    ...extensions.flat(),
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, 1, 0, 0,
    0x3b,
  ]);

describe('scanner GIF duplicate ICC profile (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a GIF with no ICC profile or a single one", () => {
    expect(wellFormedImage("a.gif", gif())).toBe("gif");
    expect(wellFormedImage("a.gif", gif(icc))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(netscape, icc))).toBe("gif");
  });
  it("rejects a GIF carrying two ICC profile application extensions", () => {
    expect(wellFormedImage("a.gif", gif(icc, icc))).toBeNull();
    expect(wellFormedImage("a.gif", gif(icc, netscape, icc))).toBeNull();
  });
});
