// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/sponsors/text.ts";

describe("sponsor text character count", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(251))).toBe(251);
    expect(characterCount("🚀")).toBe(1);
    expect(characterCount("Acme Foundation")).toBe(15);
  });
});
