import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { workspaceDirs } from "../src/workspace.ts";

function createLayout(): { readonly scratch: string; readonly root: string } {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-workspace-escape-"));
  const root = path.join(scratch, "repo");
  fs.mkdirSync(path.join(root, "apps", "app"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
  fs.mkdirSync(path.join(scratch, "outside", "pkg"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "outside", "pkg", "package.json"), JSON.stringify({ name: "outside" }));
  return { scratch, root };
}

describe("workspaceDirs glob confinement", () => {
  test("a glob that climbs out of the root names no workspace package", () => {
    const { scratch, root } = createLayout();
    try {
      expect(workspaceDirs(root, ["../outside/*"])).toEqual([]);
      expect(workspaceDirs(root, ["apps/*", "../outside/*"])).toEqual(["apps/app"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("an absolute glob names no workspace package, and in-root spellings still match", () => {
    const { scratch, root } = createLayout();
    try {
      expect(workspaceDirs(root, [path.join(scratch, "outside", "*")])).toEqual([]);
      expect(workspaceDirs(root, ["apps/../apps/*"])).toEqual(["apps/app"]);
      expect(workspaceDirs(root, ["./apps/*"])).toEqual(["apps/app"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
