// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { digest } from "../src/chain/solana/bytes.ts";

describe("digest", () => {
  it("reads a digest with a capital 0X prefix as the same digest", () => {
    expect(digest(`0X${"AB".repeat(32)}`)).toBe("ab".repeat(32));
    expect(digest(`0x${"AB".repeat(32)}`)).toBe("ab".repeat(32));
    expect(digest("AB".repeat(32))).toBe("ab".repeat(32));
  });

  it("still refuses text that is no 32-byte digest", () => {
    expect(digest("0X123")).toBeUndefined();
    expect(digest(`0X${"zz".repeat(32)}`)).toBeUndefined();
    expect(digest("")).toBeUndefined();
  });
});
