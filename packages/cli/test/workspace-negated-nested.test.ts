import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { workspaceDirs } from "../src/workspace.ts";

describe("workspace negated glob", () => {
  test("a negated workspace directory excludes the packages nested under it", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-workspace-negated-"));
    try {
      for (const dir of ["packages/kept", "packages/excluded", "packages/excluded/nested"]) {
        fs.mkdirSync(path.join(scratch, dir), { recursive: true });
        fs.writeFileSync(path.join(scratch, dir, "package.json"), JSON.stringify({ name: dir }));
      }
      expect(workspaceDirs(scratch, ["packages/**", "!packages/excluded"])).toEqual(["packages/kept"]);
      expect(workspaceDirs(scratch, ["packages/**"])).toEqual([
        "packages/excluded",
        "packages/excluded/nested",
        "packages/kept",
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
