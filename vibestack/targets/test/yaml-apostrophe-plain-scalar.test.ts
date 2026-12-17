import { describe, expect, it } from "vitest";
import { parsePnpmWorkspacePackages } from "../../config.ts";

describe("parsePnpmWorkspacePackages plain scalars", () => {
  it("does not treat an apostrophe inside a plain scalar as a quote", () => {
    expect(parsePnpmWorkspacePackages("packages: [don't/*, apps/*]\n"))
      .toEqual(["don't/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - don't/* # local packages\n  - apps/*\n"))
      .toEqual(["don't/*", "apps/*"]);
  });

  it("still respects quoted scalars and their escapes", () => {
    expect(parsePnpmWorkspacePackages("packages: ['a,b', \"c]d\", apps/*]\n"))
      .toEqual(["a,b", "c]d", "apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - 'don''t/*' # local packages\n  - apps/*\n"))
      .toEqual(["don't/*", "apps/*"]);
    expect(parsePnpmWorkspacePackages('packages:\n  - "a # b" # local packages\n  - apps/*\n'))
      .toEqual(["a # b", "apps/*"]);
  });
});
