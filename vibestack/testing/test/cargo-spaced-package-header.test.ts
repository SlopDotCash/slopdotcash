import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readCargoPackageName, readRawCargoPackageName } from "../../util.ts";

describe("readRawCargoPackageName", () => {
  it("a package table header written with spaces still names the package", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-spaced-"));
    try {
      const manifest = path.join(dir, "Cargo.toml");
      fs.writeFileSync(manifest, '[ package ]\nname = "my-crate"\n');
      expect(readRawCargoPackageName(manifest)).toBe("my-crate");
      expect(readCargoPackageName(manifest)).toBe("my_crate");
      fs.writeFileSync(manifest, '[dependencies]\nname = "not-the-package"\n');
      expect(readRawCargoPackageName(manifest)).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
