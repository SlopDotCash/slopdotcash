// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isContributorReadyLabel } from "../src/kernels/scoring/selection.ts";

describe("contributor-ready labels", () => {
  it("reads each ready label in hyphen and space spellings alike", () => {
    expect(isContributorReadyLabel("good first issue")).toBe(true);
    expect(isContributorReadyLabel("good-first-issue")).toBe(true);
    expect(isContributorReadyLabel("help wanted")).toBe(true);
    expect(isContributorReadyLabel("help-wanted")).toBe(true);
    expect(isContributorReadyLabel("bug-confirmed")).toBe(true);
    expect(isContributorReadyLabel("bug confirmed")).toBe(true);
    expect(isContributorReadyLabel("demo blocker")).toBe(true);
    expect(isContributorReadyLabel("launch qa")).toBe(true);
    expect(isContributorReadyLabel("mission ready")).toBe(true);
    expect(isContributorReadyLabel("triage reviewed")).toBe(true);
  });

  it("keeps other labels not ready", () => {
    expect(isContributorReadyLabel("good-first")).toBe(false);
    expect(isContributorReadyLabel("help")).toBe(false);
    expect(isContributorReadyLabel("bug")).toBe(false);
  });
});
