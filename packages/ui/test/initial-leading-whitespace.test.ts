import { expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

it("skips leading whitespace so a padded name still shows its initial", () => {
  expect(initialOf("  octocat")).toBe("o");
  expect(initialOf("\t\nE\u0301lan")).toBe("E\u0301");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("\u{1f680} Rocket")).toBe("\u{1f680}");
});
