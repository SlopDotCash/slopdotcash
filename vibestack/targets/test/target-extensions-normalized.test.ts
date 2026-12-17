import { afterEach, describe, expect, it } from "vitest";
import { allCodeExtensions, allIgnoreDirs, registerTarget, unregisterTarget } from "../index.ts";

describe("registered target normalization", () => {
  afterEach(() => unregisterTarget("custom-test" as never));
  it("normalizes extensions and ignore dirs", () => {
    registerTarget({ id: "custom-test", extensions: ["ts", ".TS", " .Mjs "], ignoreDirs: ["cache/", "/tmp-cache/"] } as never);
    expect(allCodeExtensions().has(".ts")).toBe(true);
    expect(allCodeExtensions().has(".mjs")).toBe(true);
    expect(allIgnoreDirs().has("cache")).toBe(true);
    expect(allIgnoreDirs().has("tmp-cache")).toBe(true);
  });
});
