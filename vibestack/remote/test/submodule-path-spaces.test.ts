import { describe, expect, it } from "vitest";
import { submodulePathsFromConfig } from "../client.ts";

describe("submodulePathsFromConfig", () => {
  it("keeps spaces in submodule paths", () => {
    const output = "submodule.libs/my module.path\nlibs/my module\u0000submodule.vendor.path\nvendor\u0000";
    expect(submodulePathsFromConfig(output)).toEqual(["libs/my module", "vendor"]);
  });

  it("keeps newlines in submodule paths and ignores empty entries", () => {
    const output = "submodule.odd.path\nlibs/odd\nname\u0000\u0000";
    expect(submodulePathsFromConfig(output)).toEqual(["libs/odd\nname"]);
    expect(submodulePathsFromConfig("")).toEqual([]);
  });
});
