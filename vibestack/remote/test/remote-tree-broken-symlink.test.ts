import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expandInclude } from "../tree.ts";

describe("expandInclude", () => {
  it("an ignored broken symlink named by an include glob still travels", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "tree-broken-link-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: root });
      fs.writeFileSync(path.join(root, ".gitignore"), "secret.key\nreal.key\nlinked-dir\n");
      fs.symlinkSync("nowhere-at-all", path.join(root, "secret.key"));
      fs.writeFileSync(path.join(root, "real.key"), "real\n");
      fs.mkdirSync(path.join(root, "elsewhere"));
      fs.symlinkSync("elsewhere", path.join(root, "linked-dir"));
      expect(expandInclude(root, ["secret.key", "real.key", "linked-dir"])).toEqual(["real.key", "secret.key"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
