import { describe, expect, it } from "vitest";
import { sameAddress } from "../src/program/manifest.ts";

describe("security same address spelling reading", () => {
  it("reads a padded address as that address", () => {
    expect(sameAddress("base", " 0xABC0000000000000000000000000000000000000 ", "0xabc0000000000000000000000000000000000000")).toBe(true);
    expect(sameAddress("solana", " EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v ", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toBe(true);
    expect(sameAddress("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toBe(false);
    expect(sameAddress("base", "0xabc0000000000000000000000000000000000000", "0xdef0000000000000000000000000000000000000")).toBe(false);
  });
});
