import tokens from "@repo/design-system/tokens.json" with { type: "json" };
import { expect, test } from "vitest";
import { childFocusRing, focusRing, holdsControl } from "../src/lib/cn.ts";

test("the focus ring is as wide and as far off as the focus tokens say", () => {
  // design.md, "Focus. The ring is 3px wide and 3px off the element"
  expect(tokens.focus).toEqual({ width: "3px", offset: "3px" });
  expect(focusRing).toContain("focus-visible:ring-3");
  expect(focusRing).toContain("focus-visible:ring-offset-3");
  expect(childFocusRing).toContain("*:focus-visible:ring-3");
  expect(childFocusRing).toContain("*:focus-visible:ring-offset-3");
  expect(holdsControl).toContain("has-focus-visible:ring-3");
  expect(holdsControl).toContain("has-focus-visible:ring-offset-3");
  for (const ring of [focusRing, childFocusRing, holdsControl]) expect(ring).not.toMatch(/ring(?:-offset)?-2\b/);
});
