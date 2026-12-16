import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultVersionCachePath } from "../../version-check.ts";

describe("defaultVersionCachePath", () => {
  it("a relative XDG cache home does not place the version cache under the working directory", () => {
    expect(defaultVersionCachePath({ XDG_CACHE_HOME: "relative/cache" }))
      .toBe(path.join(os.homedir(), ".cache", "vibestack", "latest-release.json"));
    expect(defaultVersionCachePath({ XDG_CACHE_HOME: "/tmp/xdg-cache" }))
      .toBe(path.join("/tmp/xdg-cache", "vibestack", "latest-release.json"));
  });
});
