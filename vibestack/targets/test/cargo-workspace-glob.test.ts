import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargoWorkspaceMemberDirs glob patterns", () => {
  it("expands **, ? and [...] member patterns, still skipping dot-dirs under *", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-cargo-glob-"));
    try {
      for (const dir of ["crates/a/b", "crates/top", "crates/x1", "crates/.hidden"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
      const members = (pattern: string) => {
        fs.writeFileSync(path.join(root, "Cargo.toml"), `[workspace]\nmembers = ["${pattern}"]\n`);
        return [...cargoWorkspaceMemberDirs(root)].sort();
      };
      expect(members("crates/**")).toEqual(["crates/a", "crates/a/b", "crates/top", "crates/x1"]);
      expect(members("crates/*")).toEqual(["crates/a", "crates/top", "crates/x1"]);
      expect(members("crates/x?")).toEqual(["crates/x1"]);
      expect(members("crates/[a-z]op")).toEqual(["crates/top"]);
      expect(members("crates/.hidden")).toEqual(["crates/.hidden"]);
      // A literal (wildcard-free) member is its own only hit and must survive.
      expect(members("crates/top")).toEqual(["crates/top"]);
      // A literal exclude must actually exclude.
      fs.writeFileSync(path.join(root, "Cargo.toml"), '[workspace]\nmembers = ["crates/*"]\nexclude = ["crates/top"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/a"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
