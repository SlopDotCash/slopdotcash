import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { kotlinTarget } from "../kotlin.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-kotlin-inputs-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("kotlin src resources inputs", () => {
  it("stamps and fingerprints the files", () => {
    fs.writeFileSync(path.join(dir, "build.gradle.kts"), "seed\n");
    const files = ["src/main/resources/app.properties", "src/test/resources/data.json", "src/commonTest/resources/nested/case.txt"];
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const stampNames = collectTargetFastStamps("kotlin", dir, dir).map(([name]) => name);
    const targetStampNames = kotlinTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of files) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of files) {
      const before = kotlinTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(kotlinTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
