import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pythonTarget } from "../python.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-py-nested-pyproject-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("python nested pyproject inputs", () => {
  it("stamps and fingerprints nested pyproject.toml", () => {
    fs.writeFileSync(path.join(dir, "app.py"), "app.pyBODY");
    const files = ["src/pyproject.toml", "tests/pyproject.toml"];
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const configs = ["src/pyproject.toml", "tests/pyproject.toml"];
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
