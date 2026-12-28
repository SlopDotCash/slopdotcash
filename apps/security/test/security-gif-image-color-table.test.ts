// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const image = (localColors: number): number[] => [
  0x2c, 0, 0, 0, 0, 1, 0, 1, 0, localColors === 0 ? 0 : 0x80 | (Math.log2(localColors) - 1),
  ...new Array<number>(3 * localColors).fill(0),
  2, 2, 0x44, 0x01, 0,
];
const gif = (globalColors: number, ...frames: number[][]): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    8, 0, 8, 0, globalColors === 0 ? 0 : 0x80 | (Math.log2(globalColors) - 1), 0, 0,
    ...new Array<number>(3 * globalColors).fill(0),
    ...frames.flat(),
    0x3b,
  ]);

describe('scanner GIF image colour table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when every image has a local or global colour table", () => {
    expect(wellFormedImage("a.gif", gif(2, image(0)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, image(2)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(2, image(4)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, image(2), image(2)))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, image(0)))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, image(2), image(0)))).toBeNull();
  });
});
