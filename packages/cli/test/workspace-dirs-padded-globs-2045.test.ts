import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { workspaceDirs } from "../src/workspace.ts";

describe("workspace globs recorded padded or blank", () => {
  test("still discovers the packages a padded glob names and honours a spaced negation", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-workspace-padded-"));
    try {
      for (const dir of ["apps/app", "packages/cli", "packages/excluded"]) {
        fs.mkdirSync(path.join(scratch, dir), { recursive: true });
        fs.writeFileSync(path.join(scratch, dir, "package.json"), JSON.stringify({ name: dir }));
      }
      expect(workspaceDirs(scratch, [" packages/* ", "", "  ", "! packages/excluded"])).toEqual(["packages/cli"]);
      expect(workspaceDirs(scratch, ["apps/*", "packages/*", "!packages/excluded"])).toEqual(["apps/app", "packages/cli"]);
      expect(workspaceDirs(scratch, ["", "   "])).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
