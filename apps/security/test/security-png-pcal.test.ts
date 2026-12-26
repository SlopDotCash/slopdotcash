// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(new TextEncoder().encode(tag), 4);
  out.set(data, 8);
  new DataView(out.buffer).setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const encode = (text: string): number[] => [...new TextEncoder().encode(text)];
// pCAL: name, NUL, x0, x1, equation type, parameter count, unit, NUL, parameters.
const pcal = (
  name = "cal",
  equation = 0,
  count = 2,
  unit = "m",
  params: ReadonlyArray<string> = ["0", "1.5"],
  tail: ReadonlyArray<number> | null = null,
  x0 = 0,
  x1 = 255,
): Uint8Array => {
  if (tail !== null) return new Uint8Array([...encode(name), 0, ...tail]);
  const fixed = new Uint8Array(10);
  new DataView(fixed.buffer).setInt32(0, x0);
  new DataView(fixed.buffer).setInt32(4, x1);
  fixed[8] = equation;
  fixed[9] = count;
  return new Uint8Array([...encode(name), 0, ...fixed, ...encode(unit), 0, ...encode(params.join("\0"))]);
};
const png = (body: Uint8Array | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [chunk("IHDR", ihdr)];
  if (body !== null) parts.push(chunk("pCAL", body));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const joined = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + joined.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(joined, 8);
  return out;
};

describe("PNG pCAL", () => {
  it.each([
    ["type 0, two parameters", png(pcal()), "png"],
    ["type 3, four parameters", png(pcal("cal", 3, 4, "m", ["1", "2", "3", "4"])), "png"],
    ["no pCAL", png(null), "png"],
    ["x0 equal to x1", png(pcal("cal", 0, 2, "m", ["0", "1.5"], null, 5, 5)), null],
    ["x0 greater than x1", png(pcal("cal", 0, 2, "m", ["0", "1.5"], null, 255, 0)), null],
    ["signed x0 below x1", png(pcal("cal", 0, 2, "m", ["0", "1.5"], null, -5, -1)), "png"],
    ["equation type 4", png(pcal("cal", 4, 2)), null],
    ["type 0 but count 3", png(pcal("cal", 0, 3, "m", ["0", "1", "2"])), null],
    ["type 3 but count 2", png(pcal("cal", 3, 2)), null],
    ["non-numeric parameter", png(pcal("cal", 0, 2, "m", ["0", "abc"])), null],
    ["too few parameters", png(pcal("cal", 0, 2, "m", ["0"])), null],
    ["extra parameter", png(pcal("cal", 0, 2, "m", ["0", "1", "2"])), null],
    ["empty name", png(pcal("")), null],
    ["name of 80 characters", png(pcal("a".repeat(80))), null],
    ["truncated fixed fields", png(pcal("cal", 0, 2, "m", [], [0, 0, 0, 0, 0])), null],
    [
      "missing unit separator",
      png(new Uint8Array([...encode("cal"), 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 2, ...encode("m0")])),
      null,
    ],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
