import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { rustTarget } from "../rust.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-rust-config-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("rust tool config inputs", () => {
  it("stamps and fingerprints clippy and rustfmt config files", () => {
    fs.writeFileSync(path.join(dir, "lib.rs"), "pub fn ok() -> i32 { 1 }\n");
    const configs = ["clippy.toml", ".clippy.toml", "rustfmt.toml", ".rustfmt.toml"];
    for (const name of configs) fs.writeFileSync(path.join(dir, name), "v1\n");
    const stampNames = collectTargetFastStamps("rust", dir, dir).map(([name]) => name);
    const targetStampNames = rustTarget.fastStamps!(dir, dir).map(([name]) => name);
    for (const name of configs) {
      expect(stampNames).toContain(name);
      expect(targetStampNames).toContain(name);
    }
    for (const name of configs) {
      const before = rustTarget.inputFingerprint!(dir, "types", "normal");
      fs.writeFileSync(path.join(dir, name), "v2\n");
      expect(rustTarget.inputFingerprint!(dir, "types", "normal")).not.toBe(before);
    }
  });
});
