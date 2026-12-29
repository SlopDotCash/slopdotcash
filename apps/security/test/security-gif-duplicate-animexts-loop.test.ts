// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A GIF carries at most one ANIMEXTS1.0 looping extension: it sets the
// iteration count for the whole animation, so a second one leaves two
// competing loop counts.
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const header = [...ascii("GIF89a"), 1, 0, 1, 0, 0, 0, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
const animexts = (loop: number): number[] => [
  0x21, 0xff, 11, ...ascii("ANIMEXTS1.0"), 3, 1, loop & 0xff, (loop >> 8) & 0xff, 0,
];
const netscape = [0x21, 0xff, 11, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0];
const comment = [0x21, 0xfe, 3, ...ascii("abc"), 0];
const gif = (...blocks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...header, ...blocks.flat(), ...image, 0x3b]);

describe('scanner GIF duplicate ANIMEXTS loop (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a GIF with no ANIMEXTS loop extension or a single one", () => {
    expect(wellFormedImage("a.gif", gif())).toBe("gif");
    expect(wellFormedImage("a.gif", gif(animexts(0)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(comment, animexts(5)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(netscape, animexts(5)))).toBe("gif");
  });
  it("rejects a GIF carrying two ANIMEXTS loop extensions", () => {
    expect(wellFormedImage("a.gif", gif(animexts(0), animexts(5)))).toBeNull();
    expect(wellFormedImage("a.gif", gif(animexts(2), comment, animexts(2)))).toBeNull();
  });
});
