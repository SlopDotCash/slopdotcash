import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pythonTarget } from "../python.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-py-uv-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("python uv config inputs", () => {
  it("stamps and fingerprints uv.toml and .python-version", () => {
    fs.writeFileSync(path.join(dir, "app.py"), "app.pyBODY");
    const configs = ["uv.toml", ".python-version"];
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
