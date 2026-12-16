import { describe, expect, it } from "vitest";
import { pnpmSubcommand, scriptOf } from "../project.ts";

describe("pnpmSubcommand", () => {
  it("skips values of pnpm global options", () => {
    expect(pnpmSubcommand(["--store-dir", "/tmp/store", "install"])).toEqual({ name: "install", index: 2 });
    expect(pnpmSubcommand(["--registry", "https://registry.example", "run", "build"])).toEqual({ name: "run", index: 2 });
    expect(scriptOf("pnpm", ["--global-dir", "/tmp/global", "verify"])).toBe("verify");
    expect(pnpmSubcommand(["--dir", "packages/app", "test"])).toEqual({ name: "test", index: 2 });
    expect(pnpmSubcommand(["install"])).toEqual({ name: "install", index: 0 });
  });
});
