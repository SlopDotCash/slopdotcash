import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { workspaceDirs } from "../src/workspace.ts";

describe("workspaceDirs root and absolute globs", () => {
  test("a root glob names the root manifest, and a leading slash stays under the root", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-workspace-root-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "cli", "package.json"), JSON.stringify({ name: "@repo/cli" }));
      expect(workspaceDirs(scratch, ["./", "", "/", "."])).toEqual([]);
      expect(workspaceDirs(scratch, ["/packages/*", "./packages/*"])).toEqual(["packages/cli"]);
      expect(workspaceDirs(scratch, ["packages/*", "!/packages/cli"])).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
