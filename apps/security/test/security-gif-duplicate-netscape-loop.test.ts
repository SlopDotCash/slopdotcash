// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A GIF carries at most one NETSCAPE2.0 looping extension: it sets the
// iteration count for the whole animation.
const header = [..."GIF89a"].map((char) => char.charCodeAt(0));
const screen = [1, 0, 1, 0, 0, 0, 0];
const netscape = (loops: number): number[] => [
  0x21,
  0xff,
  11,
  ...[..."NETSCAPE2.0"].map((char) => char.charCodeAt(0)),
  3,
  1,
  loops & 0xff,
  (loops >>> 8) & 0xff,
  0,
];
const comment = [0x21, 0xfe, 3, 97, 98, 99, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
const gif = (...blocks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...header, ...screen, ...blocks.flat(), 0x3b]);

describe('scanner GIF duplicate Netscape loop (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a GIF with no Netscape loop extension or a single one", () => {
    expect(wellFormedImage("a.gif", gif(image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(netscape(0), image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(comment, netscape(3), image))).toBe("gif");
  });
  it("rejects a GIF carrying two Netscape loop extensions", () => {
    expect(wellFormedImage("a.gif", gif(netscape(0), netscape(3), image))).toBeNull();
    expect(wellFormedImage("a.gif", gif(netscape(0), comment, netscape(0), image))).toBeNull();
  });
});
