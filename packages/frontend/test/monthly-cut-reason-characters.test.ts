// spec/frontend/ownerMonthly.md, "A cut needs a 20 to 500 character public reason, and a save names the sequence it read"
import { describe, expect, it } from "vitest";
import { trimmedLength } from "../src/wallets/owner/ownerMonthly.vibe";

describe("monthly cut reason length", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(trimmedLength("\u{1F600}".repeat(10))).toBe(10);
    expect(trimmedLength("\u{1F600}".repeat(300))).toBe(300);
    expect(trimmedLength(`  ${"\u{1F600}".repeat(20)}  `)).toBe(20);
    expect(trimmedLength("a".repeat(500))).toBe(500);
  });
});
