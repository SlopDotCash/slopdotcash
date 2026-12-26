// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF whose graphic control extension carries the given packed byte
// (null: a GIF87a with no graphic control extension at all). The GIF89a
// specification reserves the top three bits of that byte and requires them
// to be zero; the low five bits are the disposal method, the user-input
// flag and the transparent-colour flag.
const gif = (packed: number | null): Uint8Array =>
  new Uint8Array([
    ...[...(packed === null ? "GIF87a" : "GIF89a")].map((char) => char.charCodeAt(0)),
    1, 0, 1, 0, 0, 0, 0,
    ...(packed === null ? [] : [0x21, 0xf9, 0x04, packed, 0, 0, 0, 0x00]),
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);

describe('scanner GIF graphic control reserved bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its graphic control extension leaves the reserved bits zero", () => {
    expect(wellFormedImage("a.gif", gif(null))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1 << 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif((3 << 2) | 3))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1 << 5))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1 << 6))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1 << 7))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0xe0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0x80 | (2 << 2) | 1))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0xff))).toBeNull();
  });
});
