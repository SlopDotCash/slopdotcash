import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { rustTarget } from "../rust.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-rust-inputs-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("rust .shadersubgraph Shader Sub Graph shader inputs", () => {
  it("stamps and fingerprints the files", () => {
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "seed\n");
    const files = ["shaders/vault.shadersubgraph", "shaders/nested/keys.shadersubgraph"];
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), "v1\n");
    }
    const stampNames = collectTargetFastStamps("rust", dir, dir).map(([name]) => name);
    const targetStampNames = rustTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of files) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of files) {
      const before = rustTarget.inputFingerprint!(dir, "tests", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(rustTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
    }
  });
});
