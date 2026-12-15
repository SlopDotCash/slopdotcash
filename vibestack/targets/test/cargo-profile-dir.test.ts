import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCargoRunCommand, resolveCargoTargetExecutable } from "../shared.ts";

describe("resolveCargoTargetExecutable", () => {
  it("resolves cargo's built-in profiles to the directories cargo builds them into", () => {
    const exe = (flags: string) => {
      const parsed = parseCargoRunCommand(`cargo run --bin app --target-dir /tmp/vs-target ${flags}`);
      expect(parsed).toBeDefined();
      return resolveCargoTargetExecutable(parsed!, "/tmp/vs-owner", {});
    };
    expect(exe("--profile dev")).toBe(path.join("/tmp/vs-target", "debug", "app"));
    expect(exe("--profile test")).toBe(path.join("/tmp/vs-target", "debug", "app"));
    expect(exe("--profile bench")).toBe(path.join("/tmp/vs-target", "release", "app"));
    expect(exe("--profile release")).toBe(path.join("/tmp/vs-target", "release", "app"));
    expect(exe("--profile release-lto")).toBe(path.join("/tmp/vs-target", "release-lto", "app"));
    expect(exe("")).toBe(path.join("/tmp/vs-target", "debug", "app"));
    expect(exe("--release")).toBe(path.join("/tmp/vs-target", "release", "app"));
  });
});
