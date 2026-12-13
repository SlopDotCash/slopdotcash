import path from "node:path";
import { describe, expect, it } from "vitest";
import { isWorkspaceChromium } from "../../chromium.ts";

describe("isWorkspaceChromium", () => {
  it("treats a ..foo directory inside the workspace as inside it", () => {
    const workspace = path.join(path.sep, "w");
    expect(isWorkspaceChromium(workspace, path.join(workspace, "..foo", "chromium.ts"))).toBe(true);
    expect(isWorkspaceChromium(workspace, path.join(workspace, "vibestack", "chromium.ts"))).toBe(true);
    expect(isWorkspaceChromium(workspace, path.join(path.sep, "other", "chromium.ts"))).toBe(false);
  });
});
