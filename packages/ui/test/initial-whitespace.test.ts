import { expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

it("leading whitespace is not an initial", () => {
  expect(initialOf("  ada")).toBe("a");
  expect(initialOf("\u00a0\u2003E\u0301lan")).toBe("E\u0301");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("octocat")).toBe("o");
});

it("a leading grapheme with nothing visible is not an initial", () => {
  expect(initialOf(" \u0301ada")).toBe("a");
  expect(initialOf("\t\u0301ada")).toBe("a");
  expect(initialOf("\u0301ada")).toBe("a");
  expect(initialOf("\u200b\ufeffada")).toBe("a");
  expect(initialOf(" \u200b ")).toBe("");
  expect(initialOf("\u{1F469}\u200d\u{1F4BB}ada")).toBe("\u{1F469}\u200d\u{1F4BB}");
});
