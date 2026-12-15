import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultVersionCachePath } from "../../version-check.ts";

describe("version cache path", () => {
  it("ignores a relative XDG_CACHE_HOME instead of caching under the working directory", () => {
    expect(defaultVersionCachePath({ XDG_CACHE_HOME: "relative/cache" }))
      .toBe(path.join(os.homedir(), ".cache", "vibestack", "latest-release.json"));
    expect(defaultVersionCachePath({ XDG_CACHE_HOME: "/var/cache/me" }))
      .toBe(path.join("/var/cache/me", "vibestack", "latest-release.json"));
    expect(defaultVersionCachePath({}))
      .toBe(path.join(os.homedir(), ".cache", "vibestack", "latest-release.json"));
  });
});
