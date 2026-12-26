// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A GIF89a graphic control extension's transparent colour index is only
// meaningful when its transparent-colour flag is set, and then it must name
// an entry of the colour table governing the graphic it controls: the
// image's local colour table when present, otherwise the global table
// (plain text always uses the global table).
const gce = (flag: boolean, index: number): number[] => [0x21, 0xf9, 0x04, flag ? 1 : 0, 0, 0, index, 0];
const image = (localExponent: number | null = null): number[] => [
  0x2c, 0, 0, 0, 0, 1, 0, 1, 0, localExponent === null ? 0 : 0x80 | localExponent,
  ...(localExponent === null ? [] : Array(3 * 2 ** (localExponent + 1)).fill(0)),
  2, 2, 0x44, 1, 0,
];
const plain = [0x21, 0x01, 0x0c, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0x41, 0];
const gif = (globalExponent: number | null, body: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    ...[..."GIF89a"].map((char) => char.charCodeAt(0)),
    1, 0, 1, 0, globalExponent === null ? 0 : 0x80 | globalExponent, 0, 0,
    ...(globalExponent === null ? [] : Array(3 * 2 ** (globalExponent + 1)).fill(0)),
    ...body, 0x3b,
  ]);

describe('scanner GIF transparent index (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its transparent index names a colour table entry", () => {
    expect(wellFormedImage("a.gif", gif(0, image()))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 1), ...image()]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(false, 255), ...image()]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 3), ...image(1)]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 1), ...plain]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 1), ...image(), ...gce(true, 0), ...image()]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 2), ...image()]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 255), ...image()]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(null, [...gce(true, 0), ...image()]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, [...gce(true, 3), ...image(0)]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 2), ...plain]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 1), ...image(), ...gce(true, 2), ...image()]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, [...image(), ...gce(true, 255)]))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, [...gce(true, 255), ...gce(true, 0), ...image()]))).toBeNull();
  });
});
