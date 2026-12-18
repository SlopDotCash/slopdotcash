// spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { describe, expect, it } from "vitest";
import { protectedPathProblem } from "../src/projects/owner/readyLabel.ts";

describe("protected path empty segment", () => {
  it("refuses a protected path ending in an empty segment", () => {
    expect(protectedPathProblem("src/")).not.toBeNull();
    expect(protectedPathProblem("src/**")).toBeNull();
    expect(protectedPathProblem("src/index.ts")).toBeNull();
  });
});
