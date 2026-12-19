import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cachedDafnyDir } from "../../run.ts";

describe("cachedDafnyDir relative xdg", () => {
  it("ignores a relative XDG_CACHE_HOME and keeps an absolute one", () => {
    const saved = process.env.XDG_CACHE_HOME;
    try {
      process.env.XDG_CACHE_HOME = "relative/cache";
      expect(cachedDafnyDir()).toBe(path.join(os.homedir(), ".cache", "vibestack", "dafny", "4.11"));
      process.env.XDG_CACHE_HOME = "/tmp/xdg-cache";
      expect(cachedDafnyDir()).toBe("/tmp/xdg-cache/vibestack/dafny/4.11");
    } finally {
      if (saved === undefined) delete process.env.XDG_CACHE_HOME;
      else process.env.XDG_CACHE_HOME = saved;
    }
  });
});
