import { expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

it("skips leading whitespace and still returns the first grapheme whole", () => {
  expect(initialOf("  octocat")).toBe("o");
  expect(initialOf("\n\tE\u0301lan")).toBe("E\u0301");
  expect(initialOf(" \u{1f680} Rocket")).toBe("\u{1f680}");
  expect(initialOf("octocat")).toBe("o");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("")).toBe("");
});
