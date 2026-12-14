// spec/backend/recruitingOptIn.md, "Recruiting opt-in starts off by default and never exposes a member's email"
import { describe, expect, it } from "vitest";
import { languagePattern } from "../src/recruiting/routes.vibe";

describe("backend recruiting language names", () => {
  it("a language name opening with a dot is still a language", () => {
    for (const language of [".NET", "C#", "F#", "TypeScript", "Objective-C"]) {
      expect(languagePattern.test(language)).toBe(true);
    }
    expect(languagePattern.test("A".repeat(32))).toBe(true);
    expect(languagePattern.test("A".repeat(33))).toBe(false);
    expect(languagePattern.test(`.${"A".repeat(31)}`)).toBe(true);
    expect(languagePattern.test(`.${"A".repeat(32)}`)).toBe(false);
    for (const language of [".", "..NET", "-Rust", "Rust!"]) {
      expect(languagePattern.test(language)).toBe(false);
    }
  });
});
