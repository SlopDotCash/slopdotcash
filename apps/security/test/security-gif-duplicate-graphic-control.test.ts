// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A GIF graphic block carries at most one Graphic Control Extension: it sets
// the disposal, delay, and transparency for the graphic that follows, so a
// second one before that graphic leaves two competing control settings.
const header = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0];
const gce = [0x21, 0xf9, 4, 0, 0, 0, 0, 0];
const comment = [0x21, 0xfe, 1, 0x78, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
const gif = (...blocks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...header, ...blocks.flat(), 0x3b]);

describe('scanner GIF duplicate Graphic Control Extension (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a GIF with no Graphic Control Extension, one per graphic, or one per frame", () => {
    expect(wellFormedImage("a.gif", gif(image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(gce, image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(gce, image, gce, image))).toBe("gif");
  });
  it("rejects a GIF carrying two Graphic Control Extensions before one graphic", () => {
    expect(wellFormedImage("a.gif", gif(gce, gce, image))).toBeNull();
    expect(wellFormedImage("a.gif", gif(gce, comment, gce, image))).toBeNull();
  });
  it("rejects a Graphic Control Extension no graphic follows", () => {
    expect(wellFormedImage("a.gif", gif(image, gce))).toBeNull();
    expect(wellFormedImage("a.gif", gif(gce, image, gce, comment))).toBeNull();
  });
});
