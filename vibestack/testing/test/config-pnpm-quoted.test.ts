import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("parsePnpmWorkspacePackages quoted YAML", () => {
  it("reads a quoted packages key", () => {
    expect(parsePnpmWorkspacePackages('"packages":\n  - apps/*\n')).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("'packages':\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages('"packages": ["apps/*"]\n')).toEqual(["apps/*"]);
  });

  it("keeps bare keys and missing keys as before", () => {
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("catalog:\n  react: ^19\n")).toBeUndefined();
  });
});
