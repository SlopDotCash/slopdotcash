import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("parsePnpmWorkspacePackages", () => {
  it("reads a quoted packages key", () => {
    expect(parsePnpmWorkspacePackages('"packages":\n  - "apps/*"\n')).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("'packages': [\"libs/*\"]\n")).toEqual(["libs/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("onlyBuiltDependencies: []\n")).toBeUndefined();
  });
});
