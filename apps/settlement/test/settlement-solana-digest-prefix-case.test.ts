// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { digest } from "../src/chain/solana/bytes.ts";

describe("solana digest text", () => {
  it("reads a digest named with an uppercase 0X prefix", () => {
    const hex = "AB".repeat(32);
    const canonical = "ab".repeat(32);
    expect(digest(hex)).toBe(canonical);
    expect(digest(`0x${hex}`)).toBe(canonical);
    expect(digest(`0X${hex}`)).toBe(canonical);
    expect(digest(`0X${"ab".repeat(31)}`)).toBeUndefined();
  });
});
