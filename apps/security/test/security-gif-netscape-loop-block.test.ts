// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal 1x1 GIF89a with an application extension. The NETSCAPE2.0
// looping extension is fixed: after the 11-byte application block, one
// 3-byte sub-block whose first byte is 1, followed by the little-endian
// loop count. A different size or sub-block id is not that extension.
const gif = (app: string, sub: number[]): Uint8Array =>
  new Uint8Array([
    ...[..."GIF89a"].map((c) => c.charCodeAt(0)),
    1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    0x21, 0xff, 11, ...[...app].map((c) => c.charCodeAt(0)), sub.length, ...sub, 0,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b,
  ]);

describe('scanner GIF Netscape loop block (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its NETSCAPE2.0 loop sub-block is the fixed 3-byte form", () => {
    expect(wellFormedImage("a.gif", gif("NETSCAPE2.0", [1, 0, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("NETSCAPE2.0", [1, 5, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("FOOAPP12.0x", [1, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("NETSCAPE2.0", [1, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif("NETSCAPE2.0", [1, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif("NETSCAPE2.0", [2, 0, 0]))).toBeNull();
    const extra = [...gif("NETSCAPE2.0", [1, 0, 0])];
    extra.splice(37, 0, 2, 0xaa, 0xbb);
    expect(wellFormedImage("a.gif", new Uint8Array(extra))).toBeNull();
  });
});
