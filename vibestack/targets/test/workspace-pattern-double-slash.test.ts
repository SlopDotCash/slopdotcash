import { describe, expect, it } from "vitest";
import { normalizeWorkspacePatterns } from "../../config.ts";

describe("normalizeWorkspacePatterns", () => {
  it("collapses repeated slashes in workspace patterns", () => {
    expect(normalizeWorkspacePatterns(["packages//*", "!apps//legacy"])).toEqual({
      include: ["packages/*"],
      exclude: ["apps/legacy"],
    });
    expect(normalizeWorkspacePatterns(["packages/*"])).toEqual({ include: ["packages/*"], exclude: [] });
  });
});
