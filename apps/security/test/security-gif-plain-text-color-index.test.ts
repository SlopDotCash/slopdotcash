// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (globalColors: number, foreground: number, background: number): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    8, 0, 8, 0, globalColors === 0 ? 0 : 0x80 | (Math.log2(globalColors) - 1), 0, 0,
    ...new Array<number>(3 * globalColors).fill(0),
    0x21, 0x01, 0x0c, 0, 0, 0, 0, 8, 0, 8, 0, 8, 8, foreground, background,
    1, 0x41, 0,
    0x3b,
  ]);

describe('scanner GIF plain text colour indexes (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its plain text foreground and background name global colour table entries", () => {
    expect(wellFormedImage("a.gif", gif(4, 3, 0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(4, 0, 3))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(2, 1, 1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(4, 4, 0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(4, 0, 4))).toBeNull();
    expect(wellFormedImage("a.gif", gif(2, 2, 0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 0, 0))).toBeNull();
  });
});
