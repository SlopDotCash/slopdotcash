import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pythonTarget } from "../python.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-py-pyright-extends-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("python pyright extends inputs", () => {
  it("stamps and fingerprints the file named by pyright extends", () => {
    fs.writeFileSync(path.join(dir, "app.py"), "app.pyBODY");
    fs.mkdirSync(path.join(dir, "config"), { recursive: true });
    fs.writeFileSync(path.join(dir, "pyrightconfig.json"), '{ "extends": "config/pyright-base.json" }\n');
    fs.writeFileSync(path.join(dir, "config/pyright-base.json"), '{ "typeCheckingMode": "strict" }\n');
    const configs = ["config/pyright-base.json"];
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
