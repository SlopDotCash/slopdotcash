import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { kotlinTarget } from "../kotlin.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-kotlin-gradlew-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("kotlin gradle wrapper inputs", () => {
  it("stamps and fingerprints the config files", () => {
    fs.writeFileSync(path.join(dir, "Main.kt"), "Main.ktBODY");
    const configs = ["gradlew", "gradlew.bat", "gradle-wrapper.jar"];
    for (const name of configs) fs.writeFileSync(path.join(dir, name), "v1\n");
    const stampNames = collectTargetFastStamps("kotlin", dir, dir).map(([name]) => name);
    const targetStampNames = kotlinTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = kotlinTarget.inputFingerprint!(dir, "types", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(kotlinTarget.inputFingerprint!(dir, "types", "normal")).not.toBe(before);
    }
  });
});
