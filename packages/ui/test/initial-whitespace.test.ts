import { expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

it("leading whitespace is not an initial", () => {
  expect(initialOf("  ada")).toBe("a");
  expect(initialOf("\u00a0\u2003E\u0301lan")).toBe("E\u0301");
  expect(initialOf("   ")).toBe("");
  expect(initialOf("octocat")).toBe("o");
});
