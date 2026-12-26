// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));

const webm = (version: ReadonlyArray<number> | null, readVersion: ReadonlyArray<number> | null): Uint8Array => {
  const head = [
    ...(version === null ? [] : element([0x42, 0x86], version)),
    ...(readVersion === null ? [] : element([0x42, 0xf7], readVersion)),
    ...element([0x42, 0xf2], [4]),
    ...element([0x42, 0xf3], [8]),
    ...element([0x42, 0x82], text("webm")),
    ...element([0x42, 0x87], [2]),
    ...element([0x42, 0x85], [2]),
  ];
  const entry = element([0xae], [...element([0xd7], [1]), ...element([0x86], text("V_VP8"))]);
  const segment = element([0x18, 0x53, 0x80, 0x67], element([0x16, 0x54, 0xae, 0x6b], entry));
  return new Uint8Array([...element([0x1a, 0x45, 0xdf, 0xa3], head), ...segment]);
};

describe("WebM EBML version", () => {
  it.each([
    ["EBMLVersion 1, EBMLReadVersion 1", webm([1], [1]), "webm"],
    ["both absent (defaults)", webm(null, null), "webm"],
    ["EBMLVersion 1 in two bytes", webm([0, 1], [1]), "webm"],
    ["EBMLVersion 0", webm([0], [1]), null],
    ["EBMLVersion 2", webm([2], [1]), null],
    ["EBMLVersion 255", webm([255], [1]), null],
    ["EBMLReadVersion 0", webm([1], [0]), null],
    ["EBMLReadVersion 2", webm([1], [2]), null],
    ["EBMLVersion 256", webm([1, 0], [1]), null],
    ["EBMLVersion empty", webm([], [1]), null],
    ["EBMLReadVersion empty", webm([1], []), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.webm", bytes)).toBe(want);
  });
});
