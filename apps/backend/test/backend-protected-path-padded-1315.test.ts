import { describe, expect, it } from "vitest";
import { protectedPathOf, protectedPathProblem } from "../src/projects/owner/readyLabel.ts";

describe("protected path padding reading", () => {
  it("reads a padded protected path as that path", () => {
    expect(protectedPathProblem("src/**")).toBeNull();
    expect(protectedPathProblem(" src/** ")).toBeNull();
    expect(protectedPathProblem(" /src/** ")).not.toBeNull();
    expect(protectedPathProblem("   ")).toBe("Enter a path.");
    expect(protectedPathOf(" src/** ")).toEqual({ pattern: "src/**", length: 6, wellFormed: true });
  });
});
