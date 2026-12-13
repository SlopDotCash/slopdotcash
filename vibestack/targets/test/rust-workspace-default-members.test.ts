import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isGenInWorkspace, parseWorkspaceMemberDirs } from "../../gen/rust.ts";

describe("cargo workspace members beside default-members", () => {
  it("reads members, not the default-members listed before it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-rust-members-"));
    try {
      for (const dir of ["gen", "crates/alpha", "crates/beta"]) {
        fs.mkdirSync(path.join(root, dir), { recursive: true });
        fs.writeFileSync(path.join(root, dir, "Cargo.toml"), "[package]\n");
      }
      const manifest = path.join(root, "Cargo.toml");
      fs.writeFileSync(manifest,
        '[workspace]\ndefault-members = ["gen"]\nmembers = ["crates/*"]\n');
      expect(parseWorkspaceMemberDirs(root, manifest)).toEqual(
        [path.join(root, "crates", "alpha"), path.join(root, "crates", "beta")]);
      expect(isGenInWorkspace(root, manifest)).toBe(false);
      fs.writeFileSync(manifest,
        '[workspace]\nmembers = ["gen", "crates/*"]\ndefault-members = ["crates/alpha"]\n');
      expect(isGenInWorkspace(root, manifest)).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
