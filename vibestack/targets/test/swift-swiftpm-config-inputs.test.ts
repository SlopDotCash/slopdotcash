import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { swiftTarget } from "../swift.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-swift-swiftpm-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("swift swiftpm configuration inputs", () => {
  it("stamps and fingerprints the config files", () => {
    fs.writeFileSync(path.join(dir, "Main.swift"), "Main.swiftBODY");
    const configs = [".swiftpm/configuration/registries.json", ".swiftpm/configuration/mirrors.json"];
    for (const name of configs) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const stampNames = collectTargetFastStamps("swift", dir, dir).map(([name]) => name);
    const targetStampNames = swiftTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = swiftTarget.inputFingerprint!(dir, "types", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(swiftTarget.inputFingerprint!(dir, "types", "normal")).not.toBe(before);
    }
  });
});
