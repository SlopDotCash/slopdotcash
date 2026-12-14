import { describe, expect, it } from "vitest";
import { languagePattern } from "../src/recruiting/routes.vibe";

describe("backend recruiting language names", () => {
  it("a language name opening with a dot is still a language", () => {
    for (const language of [".NET", "C#", "F#", "TypeScript", "Objective-C"]) {
      expect(languagePattern.test(language)).toBe(true);
    }
    for (const language of [".", "..NET", "-Rust", "Rust!"]) {
      expect(languagePattern.test(language)).toBe(false);
    }
  });
});
