import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { solidityTarget } from "../solidity.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-sol-config-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("solidity audit config inputs", () => {
  it("stamps and fingerprints aderyn.toml and slither.config.json", () => {
    fs.writeFileSync(path.join(dir, "A.sol"), "contract A {}\n");
    const configs = ["aderyn.toml", "slither.config.json"];
    for (const name of configs) fs.writeFileSync(path.join(dir, name), "v1\n");
    const stampNames = collectTargetFastStamps("solidity", dir, dir).map(([name]) => name);
    const targetStampNames = solidityTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = solidityTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(solidityTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
