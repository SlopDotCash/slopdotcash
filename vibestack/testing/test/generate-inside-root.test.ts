import path from "node:path";
import { expect, it } from "vitest";
import { insideRoot } from "../generate.ts";

it("counts a ..foo directory as inside the package root", () => {
  const root = path.join(path.sep, "work", "pkg");
  expect(insideRoot([root], path.join(root, "..foo", "dep.ts"))).toBe(true);
  expect(insideRoot([root], path.join(root, "src", "dep.ts"))).toBe(true);
  expect(insideRoot([root], path.join(path.dirname(root), "other", "dep.ts"))).toBe(false);
  expect(insideRoot([root], path.join(root, "node_modules", "dep.ts"))).toBe(false);
});
