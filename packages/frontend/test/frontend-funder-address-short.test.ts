// spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/funding/vault/VaultFunders.tsx";
describe("funder address short", () => {
  it("a short address is not repeated around an ellipsis", () => {
    expect(shortAddress("abc")).toBe("abc");
    expect(shortAddress("0x1234")).toBe("0x1234");
    expect(shortAddress("123456789")).toBe("123456789");
  });
  it("a long address still shortens", () => {
    expect(shortAddress("0x1234567890abcdef1234567890abcdef12345678")).toBe("0x1234…5678");
    expect(shortAddress("1234567890abcdef")).toBe("1234…cdef");
  });
});
