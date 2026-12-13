import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

const conflicted = '{\n  "name": "@repo/broken",\n<<<<<<< HEAD\n  "scripts": { "check": "a" }\n=======\n  "scripts": { "check": "b" }\n>>>>>>> develop\n}\n';

interface StatusData {
  readonly project: string;
  readonly packages: readonly { readonly name: string; readonly path: string; readonly scripts: readonly string[] }[];
}

function createWorkspace(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-unreadable-"));
  fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.mkdirSync(path.join(scratch, "apps", "broken"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "apps", "broken", "package.json"), conflicted);
  fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
  fs.writeFileSync(path.join(scratch, "packages", "whole", "package.json"), JSON.stringify({ name: "@repo/whole", scripts: { check: "echo whole" } }));
  return scratch;
}

describe("status with an unreadable workspace manifest", () => {
  test("lists the readable packages instead of failing on a malformed package.json", async () => {
    const scratch = createWorkspace();
    try {
      const json = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: json.io })).toBe(0);
      const payload = JSON.parse(json.out()) as { readonly ok: boolean; readonly command: string; readonly data: StatusData };
      expect([payload.ok, payload.command, payload.data.project]).toEqual([true, "status", "probe-root"]);
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.path, pkg.scripts])).toEqual([["@repo/whole", "packages/whole", ["check"]]]);

      const text = createRecorder();
      expect(await runCli({ argv: ["status"], commands, rootDir: scratch, cwd: scratch, io: text.io })).toBe(0);
      expect([text.out().includes("packages:1"), text.out().includes("@repo/whole"), text.out().includes("[check]")]).toEqual([true, true, true]);

      const filtered = createRecorder();
      expect(await runCli({ argv: ["status", "--package", "apps/broken", "--json"], commands, rootDir: scratch, cwd: scratch, io: filtered.io })).toBe(1);
      expect(JSON.parse(filtered.out()) as unknown).toEqual({
        ok: false,
        command: "status",
        error: 'Unknown workspace package "apps/broken". Available: @repo/whole.',
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("falls back to the directory name when the root package.json is malformed", async () => {
    const scratch = createWorkspace();
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), '{"name": "probe-root",}');
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect([payload.ok, payload.data.project, payload.data.packages.length]).toEqual([true, path.basename(scratch), 1]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});

describe("status with an unreadable workspace file (run278)", () => {
  test("a pnpm-workspace.yaml that is a directory falls back to the usual package folders", async () => {
    const scratch = createWorkspace();
    try {
      fs.mkdirSync(path.join(scratch, "pnpm-workspace.yaml"));
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect([payload.ok, payload.data.packages.map((pkg) => pkg.path)]).toEqual([true, ["packages/whole"]]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("a pnpm-workspace.yaml that cannot be read for permission reasons is an error, not a fallback", async () => {
    if (process.getuid?.() === 0) return;
    const scratch = createWorkspace();
    const manifest = path.join(scratch, "pnpm-workspace.yaml");
    try {
      fs.writeFileSync(manifest, "packages:\n  - 'libs/*'\n");
      fs.chmodSync(manifest, 0o000);
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(1);
      expect(rec.out()).toContain("EACCES");
    } finally {
      fs.chmodSync(manifest, 0o644);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
