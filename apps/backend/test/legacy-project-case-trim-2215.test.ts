// spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project"
import { describe, expect, it } from "vitest";
import { isLegacyProject } from "../src/projects/store/legacy.ts";

describe("a legacy project id recorded padded or in uppercase", () => {
  it("still reads as the legacy project it names", () => {
    expect(isLegacyProject(" ASI ")).toBe(true);
    expect(isLegacyProject("Asi")).toBe(true);
    expect(isLegacyProject("asi")).toBe(true);
  });

  it("still refuses an unknown or blank id", () => {
    expect(isLegacyProject(" nobody ")).toBe(false);
    expect(isLegacyProject("")).toBe(false);
    expect(isLegacyProject("   ")).toBe(false);
  });
});
