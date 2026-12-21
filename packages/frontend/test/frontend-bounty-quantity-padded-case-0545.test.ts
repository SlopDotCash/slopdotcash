// spec/frontend/directBountyPrompt.md, "Storage keeps the other leg and never grants settlement authority"
import { describe, expect, it } from "vitest";
import { nonceNumber, quantityOf } from "../src/wallets/bounty/records.ts";

describe("bounty quantity recording spelling", () => {
  it("reads a padded quantity or nonce the same as an ordinary one", () => {
    expect(quantityOf(" 42 ")).toBe(42n);
    expect(quantityOf(" 0x10 ")).toBe(16n);
    expect(quantityOf("42")).toBe(42n);
    expect(nonceNumber(" 7 ")).toBe(7);
  });

  it("still reads a malformed or blank number as none", () => {
    expect(quantityOf("4 2")).toBeUndefined();
    expect(quantityOf("   ")).toBeUndefined();
    expect(nonceNumber("")).toBeUndefined();
    expect(nonceNumber("seven")).toBeUndefined();
  });
});
