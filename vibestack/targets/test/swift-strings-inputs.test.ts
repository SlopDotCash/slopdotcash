import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { swiftTarget } from "../swift.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-swift-inputs-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("swift localization strings inputs", () => {
  it("stamps and fingerprints the files", () => {
    fs.writeFileSync(path.join(dir, "Package.swift"), "seed\n");
    const files = ["Sources/App/Resources/en.lproj/Localizable.strings", "Sources/App/Resources/id.lproj/Localizable.strings"];
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const stampNames = collectTargetFastStamps("swift", dir, dir).map(([name]) => name);
    const targetStampNames = swiftTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of files) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of files) {
      const before = swiftTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(swiftTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
