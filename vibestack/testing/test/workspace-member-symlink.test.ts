import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { workspaceMemberDirs } from "../../config.ts";

describe("workspace member symlink", () => {
  it("lists a package directory reached through a symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-workspace-symlink-"));
    try {
      fs.mkdirSync(path.join(root, "real", "app"), { recursive: true });
      fs.writeFileSync(path.join(root, "real", "app", "package.json"), JSON.stringify({ name: "app" }));
      fs.mkdirSync(path.join(root, "apps"), { recursive: true });
      fs.symlinkSync(path.join(root, "real", "app"), path.join(root, "apps", "app"), "dir");
      expect(workspaceMemberDirs(root)).toEqual(["apps/app"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
