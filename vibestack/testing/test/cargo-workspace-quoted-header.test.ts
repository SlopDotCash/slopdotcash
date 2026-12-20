import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("cargo workspace quoted header", () => {
  it("reads members under a quoted header and quoted keys in both workspace readers", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quoted-"));
    try {
      for (const crate of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "crates", crate, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "crates", crate, "src", "main.rs"), "fn main() {}\n");
      }
      fs.writeFileSync(path.join(root, "Cargo.toml"), '["workspace"]\n"members" = ["crates/*"]\n\'exclude\' = ["crates/two"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "Cargo.toml"), "['workspace']\nmembers = [\"crates/*\"]\nexclude = [\"crates/two\"]\n");
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/one"]);
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
