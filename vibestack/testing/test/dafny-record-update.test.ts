import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Memory } from "../../cache.ts";
import type { Model } from "../../gen.ts";
import { readSpecs } from "../../parse.ts";
import { LIB_FILE, prove } from "../../prove.ts";
import { generated, proofUnits, typecheckAll } from "../../units.ts";

describe("direct Quint IR -> Dafny record updates", () => {
  it("names a field updated twice in a with chain once, with its last value, and verifies", async () => {
    const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-dafny-with-")));
    try {
      fs.mkdirSync(path.join(scratch, "spec"));
      fs.writeFileSync(path.join(scratch, "spec", "pair.md"), [
        "# Pair",
        "",
        "## Updating",
        "",
        "### Never negative",
        "",
        "```quint",
        "type Pair = { f: int, g: int }",
        "pure val initial: Pair = { f: 0, g: 0 }",
        'pure def bump(r: Pair): Pair = r.with("f", 1).with("g", 2).with("f", 3)',
        "pure def alwaysNonNeg(r: Pair): bool = r.f >= 0 and r.g >= 0",
        "```",
        "",
      ].join("\n"));
      const specs = readSpecs(scratch);
      const runRoot = fs.mkdtempSync(path.join(scratch, "run-"));
      const staged = new Map<string, string>();
      const memory: Memory = { root: runRoot, fresh: false, used: new Set() };
      const irs = typecheckAll(memory, specs, runRoot, staged);
      const models = new Map<string, Model>();
      for (const s of specs) generated(runRoot, s, await irs.get(s.name)!, models, staged);
      const unit = proofUnits(scratch, [...models.values()], []).find((u) => u.unit === "pair.ts")!;
      expect(unit.backend).toBe("direct-dafny");
      const res = await prove(memory, unit, { lib: fs.readFileSync(LIB_FILE, "utf8"), axioms: [] });
      expect(typeof res === "object" && "errors" in res).toBe(true);
      if (typeof res !== "object" || !("errors" in res)) return;
      expect(res.dfy).toContain("r.(g := 2, f := 3)");
      expect(res.dfy).not.toContain("f := 1");
      expect(res.errors).toEqual([]);
      expect(res.unproved).toEqual([]);
      expect(res.total).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);
});
