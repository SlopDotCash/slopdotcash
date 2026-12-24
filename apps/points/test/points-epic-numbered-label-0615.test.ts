// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isEpicLabel } from "../src/kernels/scoring/selection.ts";

describe("numbered epic labels", () => {
  it("reads an epic number after a space, hyphen, colon or hash", () => {
    expect(isEpicLabel("epic")).toBe(true);
    expect(isEpicLabel("epic 1")).toBe(true);
    expect(isEpicLabel("epic-1")).toBe(true);
    expect(isEpicLabel("epic: 2")).toBe(true);
    expect(isEpicLabel("epic #3")).toBe(true);
  });

  it("keeps unnumbered or glued forms unmatched", () => {
    expect(isEpicLabel("epic1")).toBe(false);
    expect(isEpicLabel("epic- roadmap")).toBe(false);
    expect(isEpicLabel("epic: payments")).toBe(false);
    expect(isEpicLabel("epics-1")).toBe(false);
  });
});
