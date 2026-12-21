import { describe, expect, it } from "vitest";
import { isAddress, isWord } from "../src/wallets/checks/checkCalls.ts";

describe("isAddress and isWord", () => {
  it("accepts checksummed and upper-case hex", () => {
    expect(isAddress(`0x${"Ab".repeat(20)}`)).toBe(true);
    expect(isWord(`0x${"AB".repeat(32)}`)).toBe(true);
  });
  it("still accepts lower case and refuses non-hex or short values", () => {
    expect(isAddress(`0x${"ab".repeat(20)}`)).toBe(true);
    expect(isAddress(`0x${"zz".repeat(20)}`)).toBe(false);
    expect(isWord("0x1234")).toBe(false);
  });
});
