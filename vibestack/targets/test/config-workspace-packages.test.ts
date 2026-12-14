import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("parsePnpmWorkspacePackages", () => {
  it("reads a quoted packages key as YAML writes it", () => {
    expect(parsePnpmWorkspacePackages('"packages":\n  - "apps/*"\n  - \'packages/*\'\n')).toEqual(["apps/*", "packages/*"]);
    expect(parsePnpmWorkspacePackages("'packages': [\"apps/*\"]\n")).toEqual(["apps/*"]);
  });

  it("still reads the plain key, and no other key", () => {
    expect(parsePnpmWorkspacePackages("packages:\n  - apps/*\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages('"other":\n  - apps/*\n')).toBeUndefined();
  });
});
