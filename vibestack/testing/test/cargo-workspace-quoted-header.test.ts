import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";

describe("cargo workspace quoted header", () => {
  it("reads members under a quoted [\"workspace\"] header and quoted keys", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cargo-quoted-"));
    try {
      fs.mkdirSync(path.join(root, "crates", "one"), { recursive: true });
      fs.mkdirSync(path.join(root, "crates", "two"), { recursive: true });
      fs.writeFileSync(path.join(root, "Cargo.toml"), '["workspace"]\n"members" = ["crates/*"]\n\'exclude\' = ["crates/two"]\n');
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/one"]);
      fs.writeFileSync(path.join(root, "Cargo.toml"), "['workspace']\nmembers = [\"crates/*\"]\nexclude = [\"crates/two\"]\n");
      expect([...cargoWorkspaceMemberDirs(root)].sort()).toEqual(["crates/one"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
