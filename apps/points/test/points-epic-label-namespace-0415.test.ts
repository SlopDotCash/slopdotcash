// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isEpicLabel } from "../src/kernels/scoring/selection.ts";

describe("epic labels", () => {
  it("reads an epic behind a namespace or carrying a subtitle", () => {
    expect(isEpicLabel("epic")).toBe(true);
    expect(isEpicLabel("epic 12")).toBe(true);
    expect(isEpicLabel("type: epic")).toBe(true);
    expect(isEpicLabel("kind/epic")).toBe(true);
    expect(isEpicLabel("epic: payments")).toBe(true);
    expect(isEpicLabel("epic/payments")).toBe(true);
  });

  it("keeps near-miss labels non-epic", () => {
    expect(isEpicLabel("epicenter")).toBe(false);
    expect(isEpicLabel("epic:")).toBe(false);
    expect(isEpicLabel("type: epics")).toBe(false);
    expect(isEpicLabel("not-epic")).toBe(false);
    expect(isEpicLabel("bug")).toBe(false);
  });
});
