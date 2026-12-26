// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF89a whose global colour table holds 2^(size+1) entries. The
// background colour index (logical screen descriptor offset 11) names an
// entry of that table, so it must stay below the entry count.
const gif = (size: number, background: number): Uint8Array =>
  new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    1, 0, 1, 0, 0x80 | size, background, 0, // 1x1, global table flag + size
    ...new Array<number>(3 * 2 ** (size + 1)).fill(0), // global colour table
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, // image descriptor
    2, 1, 0x44, 0, // LZW minimum code size, one data sub-block, terminator
    0x3b, // trailer
  ]);

describe('scanner GIF background index (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its background index names a global colour table entry", () => {
    expect(wellFormedImage("a.gif", gif(0, 0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, 1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 255))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, 3))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1, 4))).toBeNull();
  });
});
