// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(8 + data.length + (data.length % 2));
  out.set(new TextEncoder().encode(tag), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
};
const vp8x = (flags: number): Uint8Array => {
  const data = new Uint8Array(10);
  data[0] = flags;
  return chunk("VP8X", data);
};
const vp8l = (): Uint8Array => chunk("VP8L", new Uint8Array([0x2f, 0, 0, 0, 0]));
const iccp = (): Uint8Array => chunk("ICCP", new Uint8Array([1, 2, 3, 4]));
const webp = (...parts: Uint8Array[]): Uint8Array => {
  const body = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(12 + body.length);
  out.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, 4 + body.length, true);
  out.set(new TextEncoder().encode("WEBP"), 8);
  out.set(body, 12);
  return out;
};

describe("WebP VP8X ICC flag", () => {
  it.each([
    ["icc flag + ICCP", webp(vp8x(0x20), iccp(), vp8l()), "webp"],
    ["no flag, no ICCP", webp(vp8x(0), vp8l()), "webp"],
    ["VP8L alone", webp(vp8l()), "webp"],
    ["icc+alpha flags + ICCP", webp(vp8x(0x30), iccp(), vp8l()), "webp"],
    ["icc flag, no ICCP", webp(vp8x(0x20), vp8l()), null],
    ["no icc flag + ICCP", webp(vp8x(0), iccp(), vp8l()), null],
    ["alpha flag only + ICCP", webp(vp8x(0x10), iccp(), vp8l()), null],
    ["ICCP without VP8X", webp(vp8l(), iccp()), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.webp", bytes)).toBe(want);
  });
});
