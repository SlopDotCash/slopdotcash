import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargoWorkspaceMemberDirs", () => {
  it("a member glob written for a hidden directory reaches it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-hidden-"));
    try {
      fs.writeFileSync(path.join(dir, "Cargo.toml"), '[workspace]\nmembers = [".*", "crates/*"]\n');
      fs.mkdirSync(path.join(dir, ".hidden"), { recursive: true });
      fs.mkdirSync(path.join(dir, "visible"), { recursive: true });
      fs.mkdirSync(path.join(dir, "crates", ".secret"), { recursive: true });
      fs.mkdirSync(path.join(dir, "crates", "open"), { recursive: true });
      expect([...cargoWorkspaceMemberDirs(dir)].sort()).toEqual([".hidden", "crates/open"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
