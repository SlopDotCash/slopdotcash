import { expect, test } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

test("a name with leading spaces shows its first letter, not a blank", () => {
  expect(initialOf("  octocat")).toBe("o");
  expect(initialOf("\t\u{1F680} Rocket")).toBe("\u{1F680}");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("octocat")).toBe("o");
});
