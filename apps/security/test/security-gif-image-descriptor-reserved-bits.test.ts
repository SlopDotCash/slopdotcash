// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF89a whose image descriptor carries the given packed byte (plus a
// two-entry local colour table when its flag is set). The GIF89a
// specification reserves bits 3-4 of that byte and requires them to be
// zero, so a descriptor setting either is not decodable.
const gif = (packed: number): Uint8Array =>
  new Uint8Array([
    ...[..."GIF89a"].map((char) => char.charCodeAt(0)),
    1, 0, 1, 0, 0x00, 0, 0,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, packed,
    ...(packed & 0x80 ? [0, 0, 0, 255, 255, 255] : []),
    0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);

describe('scanner GIF image descriptor reserved bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its image descriptor reserved bits are zero", () => {
    expect(wellFormedImage("a.gif", gif(0x00))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0x40))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0x80))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0xc0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0x08))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0x10))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0x18))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0x48))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0x88))).toBeNull();
  });
});
