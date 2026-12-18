// spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { describe, expect, it } from "vitest";
import { protectedPathProblem } from "../src/projects/owner/readyLabel.ts";

describe("protectedPathProblem", () => {
  it("refuses a trailing slash, whose last segment is empty", () => {
    expect(protectedPathProblem("src/")).not.toBeNull();
    expect(protectedPathProblem("src/**")).toBeNull();
    expect(protectedPathProblem("src/*.ts")).toBeNull();
  });
});
