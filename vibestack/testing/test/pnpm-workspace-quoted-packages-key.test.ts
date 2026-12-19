import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("pnpm workspace quoted packages key", () => {
  it("reads packages under a quoted YAML key", () => {
    expect(parsePnpmWorkspacePackages("\"packages\":\n  - \"apps/*\"\n  - 'packages/*'\n")).toEqual(["apps/*", "packages/*"]);
    expect(parsePnpmWorkspacePackages("'packages': [\"apps/*\"]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - \"apps/*\"\n")).toEqual(["apps/*"]);
  });
});
