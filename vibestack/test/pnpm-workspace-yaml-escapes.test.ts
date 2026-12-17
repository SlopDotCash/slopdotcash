import { describe, expect, it } from "vitest";
import { normalizeWorkspacePatterns, parsePnpmWorkspacePackages } from "../config.ts";

describe("parsePnpmWorkspacePackages YAML escapes", () => {
  it("decodes escapes in a double-quoted pattern", () => {
    const parsed = parsePnpmWorkspacePackages('packages:\n  - "apps\\\\foo"\n  - \'libs/bar\'\n');
    expect(parsed).toEqual(["apps\\foo", "libs/bar"]);
    expect(normalizeWorkspacePatterns(parsed ?? []).include).toEqual(["apps/foo", "libs/bar"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n")).toEqual(["apps/*"]);
  });
});
