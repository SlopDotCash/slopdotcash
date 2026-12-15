// spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { describe, expect, it } from "vitest";
import { protectedPathProblem } from "../src/projects/owner/readyLabel.ts";

describe("ready-label protected paths", () => {
  it("refuses a path ending in a slash, whose last segment is empty", () => {
    expect(protectedPathProblem("src/")).not.toBeNull();
    expect(protectedPathProblem("src/**/")).not.toBeNull();
  });

  it("still accepts ordinary protected paths", () => {
    expect(protectedPathProblem("src/**")).toBeNull();
    expect(protectedPathProblem("package.json")).toBeNull();
    expect(protectedPathProblem(".github/workflows/*")).toBeNull();
  });
});
