import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parsePnpmWorkspacePackages, workspaceMemberDirs } from "../../config.ts";
import { readPnpmWorkspaceDirs } from "../../emulate/registry.ts";

describe("pnpm workspace quoted packages key", () => {
  it("reads packages under a quoted YAML key", () => {
    expect(parsePnpmWorkspacePackages("\"packages\":\n  - \"apps/*\"\n  - 'packages/*'\n")).toEqual(["apps/*", "packages/*"]);
    expect(parsePnpmWorkspacePackages("'packages': [\"apps/*\"]\n")).toEqual(["apps/*"]);
    expect(parsePnpmWorkspacePackages("packages:\n  - \"apps/*\"\n")).toEqual(["apps/*"]);
  });
  it("discovers a quoted-key workspace in both the config and emulator readers", () => {
    for (const key of ["packages", '\"packages\"', "'packages'"]) {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pnpm-quoted-"));
      try {
        fs.mkdirSync(path.join(root, "services", "api"), { recursive: true });
        fs.writeFileSync(path.join(root, "services", "api", "package.json"), '{"name":"fixture"}');
        fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), `${key}:\n  - 'services/*'\n`);
        expect(workspaceMemberDirs(root)).toEqual(["services/api"]);
        expect(readPnpmWorkspaceDirs(root)).toEqual(["services/api"]);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    }
    expect(parsePnpmWorkspacePackages("\uFEFF\"packages\"  : # list\r\n  - 'services/*'\r\n")).toEqual(["services/*"]);
    expect(parsePnpmWorkspacePackages("'packages': []\n")).toEqual([]);
    expect(parsePnpmWorkspacePackages("'Packages': ['services/*']\n")).toBeUndefined();
    expect(parsePnpmWorkspacePackages("'packages-extra': ['services/*']\n")).toBeUndefined();
  });
});
