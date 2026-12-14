import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pythonTarget } from "../python.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-py-ruff-extend-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("python ruff extend inputs", () => {
  it("stamps and fingerprints the file named by ruff extend", () => {
    fs.writeFileSync(path.join(dir, "app.py"), "app.pyBODY");
    fs.mkdirSync(path.join(dir, "config"), { recursive: true });
    fs.writeFileSync(path.join(dir, "ruff.toml"), 'extend = "config/ruff-base.toml"\n');
    fs.writeFileSync(path.join(dir, "config/ruff-base.toml"), "line-length = 100\n");
    const configs = ["config/ruff-base.toml"];
    const stampNames = collectTargetFastStamps("python", dir, dir).map(([name]) => name);
    const targetStampNames = pythonTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = pythonTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(pythonTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
