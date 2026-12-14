import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { workspaceDirs } from "../src/workspace.ts";

describe("workspace dirs", () => {
  it("keeps globs inside the workspace root", () => {
    const parent = mkdtempSync(path.join(tmpdir(), "slop-workspace-"));
    const root = path.join(parent, "root");
    mkdirSync(path.join(root, "apps", "a"), { recursive: true });
    mkdirSync(path.join(parent, "outside", "pkg"), { recursive: true });
    writeFileSync(path.join(root, "apps", "a", "package.json"), "{}");
    writeFileSync(path.join(parent, "outside", "pkg", "package.json"), "{}");
    expect(workspaceDirs(root, ["apps/*"])).toEqual(["apps/a"]);
    expect(workspaceDirs(root, ["../*"])).toEqual([]);
    expect(workspaceDirs(root, ["apps/../../*"])).toEqual([]);
    expect(workspaceDirs(root, [`{${parent}/outside/*,apps/*}`])).toEqual(["apps/a"]);
  });
});
