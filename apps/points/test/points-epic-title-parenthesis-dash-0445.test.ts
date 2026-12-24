// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isEpicTitle } from "../src/kernels/scoring/selection.ts";

describe("epic titles", () => {
  it("reads an epic set off by brackets, parentheses, a colon or a dash", () => {
    expect(isEpicTitle("[Epic] payments")).toBe(true);
    expect(isEpicTitle("(Epic) payments")).toBe(true);
    expect(isEpicTitle("Epic: payments")).toBe(true);
    expect(isEpicTitle("Epic - payments")).toBe(true);
    expect(isEpicTitle("Epic \u2014 payments")).toBe(true);
  });

  it("keeps near-miss titles non-epic", () => {
    expect(isEpicTitle("Epicenter - payments")).toBe(false);
    expect(isEpicTitle("(epicenter) payments")).toBe(false);
    expect(isEpicTitle("Fix the epic bug")).toBe(false);
    expect(isEpicTitle("Epic")).toBe(false);
  });
});
