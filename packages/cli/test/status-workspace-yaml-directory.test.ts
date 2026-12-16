import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly data?: {
    readonly packages: readonly { readonly name: string; readonly path: string }[];
  };
}

describe("status with an unreadable workspace file", () => {
  test("falls back to apps/* and packages/* when pnpm-workspace.yaml is a directory", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-yaml-dir-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "pnpm-workspace.yaml"));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.mkdirSync(path.join(scratch, "packages", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "cli", "package.json"), JSON.stringify({ name: "@repo/cli" }));

      const stdout: string[] = [];
      const io: CliIo = {
        writeOut: (text) => {
          stdout.push(text);
        },
        writeErr: () => undefined,
      };
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
      const parsed = JSON.parse(stdout.join("")) as StatusPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.packages.map((pkg) => [pkg.name, pkg.path])).toEqual([
        ["@repo/app", "apps/app"],
        ["@repo/cli", "packages/cli"],
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("honours explicit globs from a workspace file with a malformed tail instead of defaulting", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-yaml-malformed-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      // The hand-rolled parser in vibestack/config.ts never throws on
      // malformed YAML; it extracts the packages list it can read. The
      // explicit libs/* glob must win over the apps/*/packages/* defaults
      // that only an unreadable file (read error) may fall back to.
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - 'libs/*'\n  : : : [\n");
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.mkdirSync(path.join(scratch, "libs", "lib"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "libs", "lib", "package.json"), JSON.stringify({ name: "@repo/lib" }));

      const stdout: string[] = [];
      const io: CliIo = {
        writeOut: (text) => {
          stdout.push(text);
        },
        writeErr: () => undefined,
      };
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
      const parsed = JSON.parse(stdout.join("")) as StatusPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.packages.map((pkg) => [pkg.name, pkg.path])).toEqual([["@repo/lib", "libs/lib"]]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
