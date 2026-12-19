// spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { describe, expect, it } from "vitest";
import { protectedPathProblem } from "../src/projects/owner/readyLabel.ts";

describe("protectedPathProblem", () => {
  it("accepts ordinary relative path patterns", () => {
    expect(protectedPathProblem("src/**")).toBeNull();
    expect(protectedPathProblem("src/*.ts")).toBeNull();
    expect(protectedPathProblem("README.md")).toBeNull();
  });

  it("refuses a trailing slash, whose empty final segment matches no file", () => {
    expect(protectedPathProblem("src/")).not.toBeNull();
    expect(protectedPathProblem("src/**/")).not.toBeNull();
    expect(protectedPathProblem("/")).not.toBeNull();
  });
});
