import { expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

it("skips leading space so the initial is the name's first grapheme", () => {
  expect(initialOf("  ada")).toBe("a");
  expect(initialOf("\t\nGrace")).toBe("G");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("octocat")).toBe("o");
});
