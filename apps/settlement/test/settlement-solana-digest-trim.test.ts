// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { digest } from "../src/chain/solana/bytes.ts";

describe("digest whitespace", () => {
  it("reads a digest spelled with surrounding whitespace", () => {
    expect(digest(` 0x${"AB".repeat(32)}\n`)).toBe("ab".repeat(32));
    expect(digest("cd".repeat(32))).toBe("cd".repeat(32));
  });
  it("still refuses a short or blank digest", () => {
    expect(digest(` ${"ab".repeat(31)} `)).toBeUndefined();
    expect(digest("   ")).toBeUndefined();
  });
});
