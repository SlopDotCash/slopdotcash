import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("anchor programs discovery (spec/governance.md, \"Story: Complete the approved MVP with auditable evidence\")", () => {
  it("discovers Anchor program crates under programs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-"));
    try {
      for (const prog of ["one", "two"]) {
        fs.mkdirSync(path.join(root, "programs", prog, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, "programs", prog, "src", "lib.rs"), "pub fn run() {}\n");
      }
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\none = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.rmSync(path.join(root, "Anchor.toml"));
      expect(auditExternalServices(root).scannedFiles).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("discovers program crates declared in Anchor.toml [workspace] members outside programs", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-declared-"));
    const root = path.join(parent, "project");
    try {
      for (const rel of ["programs/one", "programs/excluded", "other_place/my_program", "crates/extra"]) {
        fs.mkdirSync(path.join(root, rel, "src"), { recursive: true });
        fs.writeFileSync(path.join(root, rel, "src", "lib.rs"), "pub fn run() {}\n");
      }
      // A crate outside the project root must not be followed via "../".
      fs.mkdirSync(path.join(parent, "escape", "src"), { recursive: true });
      fs.writeFileSync(path.join(parent, "escape", "src", "lib.rs"), "pub fn run() {}\n");
      fs.writeFileSync(
        path.join(root, "Anchor.toml"),
        "[programs.localnet]\nmy_program = \"11111111111111111111111111111111\"\n" +
          "[workspace]\nmembers = [\"programs/*\", \"other_place/my_program\", \"crates/extra\", \"../escape\"]\n" +
          "exclude = [\"programs/excluded\"]\n",
      );
      // programs/one + other_place/my_program + crates/extra; excluded and
      // the ../escape crate are not scanned.
      expect(auditExternalServices(root).scannedFiles).toBe(3);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });

  it("discovers a symlinked program directory under programs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-anchor-link-"));
    try {
      fs.mkdirSync(path.join(root, "shared", "linked", "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "shared", "linked", "src", "lib.rs"), "pub fn run() {}\n");
      fs.mkdirSync(path.join(root, "programs"), { recursive: true });
      fs.symlinkSync(path.join(root, "shared", "linked"), path.join(root, "programs", "linked"), "dir");
      fs.writeFileSync(path.join(root, "Anchor.toml"), "[programs.localnet]\nlinked = \"11111111111111111111111111111111\"\n");
      expect(auditExternalServices(root).scannedFiles).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
