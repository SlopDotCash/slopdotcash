// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const head = [...new TextEncoder().encode("GIF89a"), 1, 0, 1, 0, 0, 0, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
const trailer = [0x3b];

// Application extension: 21 FF, a fixed 11-byte block (8-byte application
// identifier plus 3-byte authentication code), then data sub-blocks.
const app = (size: number, block: string): number[] => [0x21, 0xff, size, ...new TextEncoder().encode(block), 3, 1, 0, 0, 0];
const gif = (...parts: number[][]): Uint8Array => new Uint8Array([...head, ...parts.flat(), ...image, ...trailer]);

describe('scanner gif application block (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its application extension carries the fixed eleven-byte block", () => {
    expect(wellFormedImage("a.gif", gif())).toBe("gif");
    expect(wellFormedImage("a.gif", gif(app(11, "NETSCAPE2.0")))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(app(10, "NETSCAPE2.")))).toBeNull();
    expect(wellFormedImage("a.gif", gif(app(12, "NETSCAPE2.0X")))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xff, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(app(1, "N")))).toBeNull();
  });
});
