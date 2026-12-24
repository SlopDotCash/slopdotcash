// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isEpicTitle } from "../src/kernels/scoring/selection.ts";

describe("numbered epic titles", () => {
  it("reads an epic number before the colon", () => {
    expect(isEpicTitle("Epic: payments")).toBe(true);
    expect(isEpicTitle("Epic #1: payments")).toBe(true);
    expect(isEpicTitle("Epic 2: payments")).toBe(true);
    expect(isEpicTitle("Epic-3: payments")).toBe(true);
  });

  it("keeps unnumbered or glued forms unmatched", () => {
    expect(isEpicTitle("Epic1: payments")).toBe(false);
    expect(isEpicTitle("Epic # payments")).toBe(false);
    expect(isEpicTitle("Epic 1 payments")).toBe(false);
    expect(isEpicTitle("Epicenter: payments")).toBe(false);
  });
});
