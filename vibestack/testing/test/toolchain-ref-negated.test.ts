import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveTaskNeeds } from "../../tasks.ts";

describe("resolveTaskNeeds toolchain refs", () => {
  it("a negated toolchain dependency does not pull the toolchain in", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-tasks-"));
    fs.writeFileSync(path.join(root, "turbo.json"), JSON.stringify({
      globalDependencies: ["!toolchain.json", "docs/toolchain-runtime.json.bak"],
      tasks: { lint: { inputs: ["!toolchain-runtime.json"] } },
    }));
    const needs = resolveTaskNeeds(root, [], ["lint"], {});
    expect(needs.toolchainFormal).toBe(false);
    expect(needs.toolchainRuntime).toBe(false);
  });
  it("a real toolchain dependency still does", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-tasks-"));
    fs.writeFileSync(path.join(root, "turbo.json"), JSON.stringify({
      globalDependencies: ["$TURBO_ROOT$/toolchain.json"],
      tasks: { lint: { inputs: ["toolchain-runtime.json"] } },
    }));
    const needs = resolveTaskNeeds(root, [], ["lint"], {});
    expect(needs.toolchainFormal).toBe(true);
    expect(needs.toolchainRuntime).toBe(true);
  });
});
