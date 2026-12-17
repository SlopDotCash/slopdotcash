import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

interface StatusData {
  readonly packages: readonly { readonly name: string; readonly path: string }[];
}

function createWorkspace(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-yaml-dir-"));
  fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
  return scratch;
}

describe("status when pnpm-workspace.yaml is not a file", () => {
  test("falls back to the default package globs when pnpm-workspace.yaml is a directory", async () => {
    const scratch = createWorkspace();
    try {
      fs.mkdirSync(path.join(scratch, "pnpm-workspace.yaml"));
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect(payload.ok).toBe(true);
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.path])).toEqual([["@repo/app", "apps/app"]]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("falls back the same way when pnpm-workspace.yaml is a link to a directory", async () => {
    const scratch = createWorkspace();
    try {
      fs.mkdirSync(path.join(scratch, "elsewhere"));
      fs.symlinkSync(path.join(scratch, "elsewhere"), path.join(scratch, "pnpm-workspace.yaml"));
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect(payload.ok).toBe(true);
      expect(payload.data.packages.map((pkg) => pkg.path)).toEqual(["apps/app"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
