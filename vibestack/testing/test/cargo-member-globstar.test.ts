import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargoWorkspaceMemberDirs", () => {
  it("reaches nested crates through a ** member glob", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-globstar-"));
    try {
      fs.writeFileSync(path.join(dir, "Cargo.toml"), '[workspace]\nmembers = ["crates/**"]\n');
      for (const member of ["crates/a", "crates/a/nested", "crates/b"]) {
        fs.mkdirSync(path.join(dir, member), { recursive: true });
      }
      expect([...cargoWorkspaceMemberDirs(dir)].sort()).toEqual(["crates/a", "crates/a/nested", "crates/b"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("matches a root-level crate through a leading ** member glob", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-globstar-"));
    try {
      fs.writeFileSync(path.join(dir, "Cargo.toml"), '[workspace]\nmembers = ["**/crates"]\n');
      for (const member of ["crates", "a/crates", "a/b/crates"]) {
        fs.mkdirSync(path.join(dir, member), { recursive: true });
      }
      expect([...cargoWorkspaceMemberDirs(dir)].sort()).toEqual(["a/b/crates", "a/crates", "crates"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still reads a one-level member glob as one level", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-globstar-"));
    try {
      fs.writeFileSync(path.join(dir, "Cargo.toml"), '[workspace]\nmembers = ["crates/*"]\n');
      for (const member of ["crates/a", "crates/a/nested", "crates/b"]) {
        fs.mkdirSync(path.join(dir, member), { recursive: true });
      }
      expect([...cargoWorkspaceMemberDirs(dir)].sort()).toEqual(["crates/a", "crates/b"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
