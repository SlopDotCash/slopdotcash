// spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project"
import { describe, expect, it } from "vitest";
import { isLegacyProject, legacyHolder } from "../src/projects/store/legacy.ts";

describe("legacy project holder", () => {
  it("reads the repository and project id in either case with padding", () => {
    expect(legacyHolder(" elizaOS/asi ")).toBe("asi");
    expect(legacyHolder("ELIZAOS/ASI")).toBe("asi");
    expect(isLegacyProject(" ASI ")).toBe(true);
    expect(isLegacyProject("not-a-project")).toBe(false);
  });
});
