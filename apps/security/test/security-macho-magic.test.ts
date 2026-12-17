// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

describe("Mach-O magics are binary", () => {
  it.each([
    ["MH_MAGIC", [0xfe, 0xed, 0xfa, 0xce]],
    ["MH_CIGAM", [0xce, 0xfa, 0xed, 0xfe]],
    ["MH_MAGIC_64", [0xfe, 0xed, 0xfa, 0xcf]],
    ["MH_CIGAM_64", [0xcf, 0xfa, 0xed, 0xfe]],
    ["FAT_MAGIC", [0xca, 0xfe, 0xba, 0xbe]],
    ["FAT_CIGAM", [0xbe, 0xba, 0xfe, 0xca]],
    ["FAT_MAGIC_64", [0xca, 0xfe, 0xba, 0xbf]],
    ["FAT_CIGAM_64", [0xbf, 0xba, 0xfe, 0xca]],
  ])("%s reads as binary", (_name, bytes) => {
    expect(binaryMagic(new Uint8Array(bytes))).toBe(true);
  });

  it("plain text does not", () => {
    expect(binaryMagic(new TextEncoder().encode("#!/bin/sh\n"))).toBe(false);
  });
});
