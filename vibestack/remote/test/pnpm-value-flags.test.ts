import { describe, expect, it } from "vitest";
import { pnpmSubcommand, scriptOf } from "../project.ts";

describe("pnpmSubcommand value flags", () => {
  it("skips the value of a store, modules or cache directory flag", () => {
    expect(pnpmSubcommand(["--store-dir", "/tmp/store", "install"])).toEqual({ name: "install", index: 2 });
    expect(pnpmSubcommand(["--virtual-store-dir", ".store", "run", "dev"])).toEqual({ name: "run", index: 2 });
    expect(scriptOf("pnpm", ["--modules-dir", "vendor", "verify"])).toBe("verify");
    expect(scriptOf("pnpm", ["--cache-dir", "/tmp/cache", "run", "build"])).toBe("build");
  });

  it("keeps the flags and boolean options it already read", () => {
    expect(pnpmSubcommand(["--dir", "app", "verify"])).toEqual({ name: "verify", index: 2 });
    expect(pnpmSubcommand(["--frozen-lockfile", "install"])).toEqual({ name: "install", index: 1 });
  });
});
