import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { solanaTarget } from "../solana.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-solana-inputs-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("solana feature file inputs", () => {
  it("stamps and fingerprints the files", () => {
    fs.writeFileSync(path.join(dir, "Anchor.toml"), "seed\n");
    const files = ["programs/app/tests/features/transfer.feature", "programs/app/tests/features/nested/stake.feature"];
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const stampNames = collectTargetFastStamps("solana", dir, dir).map(([name]) => name);
    const targetStampNames = solanaTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of files) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of files) {
      const before = solanaTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(solanaTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
