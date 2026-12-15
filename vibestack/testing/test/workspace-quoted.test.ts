import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("pnpm-workspace packages", () => {
  it("reads the list under a quoted packages key", () => {
    expect(parsePnpmWorkspacePackages('"packages":\n  - "apps/*"\n  - packages/*\n')).toEqual(["apps/*", "packages/*"]);
    expect(parsePnpmWorkspacePackages("'packages': ['apps/*']\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("catalog:\n  react: 19.0.0\n")).toBeUndefined();
  });
});
