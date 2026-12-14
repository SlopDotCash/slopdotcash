import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pythonTarget } from "../python.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-py-config-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("python tool config inputs", () => {
  it("stamps and fingerprints pytest.ini, mypy.ini, .mypy.ini and ty.toml", () => {
    fs.writeFileSync(path.join(dir, "app.py"), "def ok() -> int:\n    return 1\n");
    const configs = ["pytest.ini", "mypy.ini", ".mypy.ini", "ty.toml"];
    for (const name of configs) fs.writeFileSync(path.join(dir, name), "v1\n");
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
