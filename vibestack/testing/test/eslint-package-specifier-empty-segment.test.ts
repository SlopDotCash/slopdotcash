import { describe, expect, it } from "vitest";
import { parsePackageSpecifier } from "../../eslint.ts";

describe("parsePackageSpecifier", () => {
  it("refuses a specifier with an empty or climbing segment", () => {
    expect(parsePackageSpecifier("pkg/")).toBeNull();
    expect(parsePackageSpecifier("@scope/pkg//sub")).toBeNull();
    expect(parsePackageSpecifier("pkg/../secret")).toBeNull();
    expect(parsePackageSpecifier("@scope/pkg/sub")).toEqual({ pkg: "@scope/pkg", subpath: "./sub" });
    expect(parsePackageSpecifier("pkg")).toEqual({ pkg: "pkg", subpath: null });
  });
});
