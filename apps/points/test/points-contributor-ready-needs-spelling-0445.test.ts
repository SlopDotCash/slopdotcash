// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isContributorReadyLabel } from "../src/kernels/scoring/selection.ts";

describe("contributor-ready labels", () => {
  it("reads the needs labels in hyphen and space spellings alike", () => {
    expect(isContributorReadyLabel("needs-review")).toBe(true);
    expect(isContributorReadyLabel("needs review")).toBe(true);
    expect(isContributorReadyLabel("needs testing")).toBe(true);
    expect(isContributorReadyLabel("needs-testing")).toBe(true);
  });

  it("keeps other labels not ready", () => {
    expect(isContributorReadyLabel("needs-work")).toBe(false);
    expect(isContributorReadyLabel("needs")).toBe(false);
    expect(isContributorReadyLabel("bug")).toBe(false);
  });
});
