import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createQaFingerprintMemo, getCargoPackageName } from "../../qa/cache.ts";

describe("getCargoPackageName spaced header", () => {
  it("reads the crate name under a [ package ] header", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-cargo-name-"));
    try {
      fs.writeFileSync(path.join(scratch, "Cargo.toml"), '[ package ]\nname = "my-crate"\nversion = "0.1.0"\n');
      expect(getCargoPackageName(scratch, createQaFingerprintMemo())).toBe("my_crate");

      const plain = path.join(scratch, "plain");
      fs.mkdirSync(plain);
      fs.writeFileSync(path.join(plain, "Cargo.toml"), '[package]\nname = "plain-crate"\n');
      expect(getCargoPackageName(plain, createQaFingerprintMemo())).toBe("plain_crate");

      const deps = path.join(scratch, "deps");
      fs.mkdirSync(deps);
      fs.writeFileSync(path.join(deps, "Cargo.toml"), '[dependencies]\nname = "not-a-crate"\n');
      expect(getCargoPackageName(deps, createQaFingerprintMemo())).toBeNull();
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
