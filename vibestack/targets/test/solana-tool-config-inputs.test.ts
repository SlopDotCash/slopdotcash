import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { solanaTarget } from "../solana.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-solana-config-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("solana tool config inputs", () => {
  it("stamps and fingerprints clippy, rustfmt and deny config files", () => {
    fs.writeFileSync(path.join(dir, "lib.rs"), "lib.rsBODY");
    const configs = ["clippy.toml", ".clippy.toml", "rustfmt.toml", ".rustfmt.toml", "deny.toml"];
    for (const name of configs) fs.writeFileSync(path.join(dir, name), "v1\n");
    const stampNames = collectTargetFastStamps("solana", dir, dir).map(([name]) => name);
    const targetStampNames = solanaTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = solanaTarget.inputFingerprint!(dir, "types", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(solanaTarget.inputFingerprint!(dir, "types", "normal")).not.toBe(before);
    }
  });
});
