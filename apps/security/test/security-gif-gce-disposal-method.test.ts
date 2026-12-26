// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF89a whose graphic control extension carries the given packed byte.
// The GIF89a specification defines disposal methods 0-3 only; 4-7 are
// reserved, so a graphic control extension naming one is not decodable.
const gifBlock = (size: number, packed: number): Uint8Array =>
  new Uint8Array([
    ...[..."GIF89a"].map((char) => char.charCodeAt(0)),
    1, 0, 1, 0, 0x00, 0, 0,
    0x21, 0xf9, size, packed, ...new Array(Math.max(0, size - 1)).fill(0), 0x00,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);
const gif = (packed: number | null): Uint8Array =>
  new Uint8Array([
    ...[..."GIF89a"].map((char) => char.charCodeAt(0)),
    1, 0, 1, 0, 0x00, 0, 0,
    ...(packed === null ? [] : [0x21, 0xf9, 0x04, packed, 0, 0, 0, 0x00]),
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);

describe('scanner GIF graphic control disposal method (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its disposal method is one the specification defines", () => {
    expect(wellFormedImage("a.gif", gif(null))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1 << 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif((2 << 2) | 1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(3 << 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(4 << 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(5 << 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(7 << 2))).toBeNull();
    // A graphic control block whose size is not the fixed four bytes is
    // not the GIF89a block, whatever disposal method it carries.
    expect(wellFormedImage("a.gif", gifBlock(3, 7 << 2))).toBeNull();
    expect(wellFormedImage("a.gif", gifBlock(5, 4 << 2))).toBeNull();
    expect(wellFormedImage("a.gif", gifBlock(5, 0))).toBeNull();
  });
});
