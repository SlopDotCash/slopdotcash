import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly command: string;
  readonly error?: string;
  readonly data?: {
    readonly project: string;
    readonly packages: readonly {
      readonly name: string;
      readonly path: string;
      readonly scripts: readonly string[];
      readonly hasGen: boolean;
    }[];
  };
}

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

describe("status workspace discovery and --package path normalization", () => {
  test("discovers pnpm-workspace.yaml globs and respects negated exclusion patterns", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-workspace-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(
        path.join(scratch, "pnpm-workspace.yaml"),
        [
          "packages:",
          "  - apps/*",
          "  - 'packages/*'",
          '  - "vibestack/studio" # nested member',
          "  - '!packages/excluded'",
          "",
          "catalog:",
          "  vitest: 5.1.0",
          "",
        ].join("\r\n"),
      );
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app", scripts: { build: "tsc" } }));
      fs.mkdirSync(path.join(scratch, "packages", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "cli", "package.json"), JSON.stringify({ name: "@repo/cli", scripts: { test: "vitest run" } }));
      fs.mkdirSync(path.join(scratch, "packages", "excluded"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "excluded", "package.json"), JSON.stringify({ name: "@repo/excluded", scripts: { test: "exit 1" } }));
      fs.mkdirSync(path.join(scratch, "vibestack", "studio", "gen"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "vibestack", "studio", "package.json"),
        JSON.stringify({ name: "vibestack-studio", scripts: { check: "node ../spec.ts check", test: "vitest run" } }),
      );

      const all = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: all.io })).toBe(0);
      const parsed = JSON.parse(all.out()) as StatusPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.packages).toEqual([
        { name: "@repo/app", path: "apps/app", scripts: ["build"], hasGen: false },
        { name: "@repo/cli", path: "packages/cli", scripts: ["test"], hasGen: false },
        { name: "vibestack-studio", path: "vibestack/studio", scripts: ["check", "test"], hasGen: true },
      ]);

      const repoRoot = path.resolve(import.meta.dirname, "../../..");
      for (const target of ["vibestack-studio", "vibestack/studio"]) {
        const rec = createRecorder();
        expect(await runCli({ argv: ["status", "--package", target, "--json"], commands, rootDir: repoRoot, cwd: repoRoot, io: rec.io })).toBe(0);
        const studio = JSON.parse(rec.out()) as StatusPayload;
        expect(studio.data?.packages.map((pkg) => ({ name: pkg.name, path: pkg.path }))).toEqual([
          { name: "vibestack-studio", path: "vibestack/studio" },
        ]);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("normalizes relative --package paths, trailing slashes, and subdirectory cwd paths", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-filter-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n  - packages/*\n  - vibestack/studio\n");
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.mkdirSync(path.join(scratch, "packages", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "cli", "package.json"), JSON.stringify({ name: "@repo/cli" }));
      fs.mkdirSync(path.join(scratch, "vibestack", "studio"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "vibestack", "studio", "package.json"), JSON.stringify({ name: "vibestack-studio" }));

      for (const [cwd, selector, expectedPath] of [
        [scratch, "packages/cli/", "packages/cli"],
        [scratch, "./vibestack/studio/", "vibestack/studio"],
        [scratch, "packages\\cli\\", "packages/cli"],
        [scratch, "  @repo/cli  ", "packages/cli"],
        [path.join(scratch, "packages", "cli"), ".", "packages/cli"],
        [path.join(scratch, "packages", "cli"), "../../vibestack/studio/", "vibestack/studio"],
        [path.join(scratch, "packages", "cli"), "apps/app", "apps/app"],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: ["status", "--package", selector, "--json"], commands, rootDir: scratch, cwd, io: rec.io })).toBe(0);
        const payload = JSON.parse(rec.out()) as StatusPayload;
        expect(payload.data?.packages.map((pkg) => pkg.path)).toEqual([expectedPath]);
      }

      const outside = createRecorder();
      expect(await runCli({ argv: ["status", "--package", "../outside", "--json"], commands, rootDir: scratch, cwd: scratch, io: outside.io })).toBe(1);
      expect((JSON.parse(outside.out()) as StatusPayload).ok).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("falls back to root package.json workspaces when pnpm-workspace.yaml is absent", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-npm-ws-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "package.json"),
        JSON.stringify({ name: "probe-root", workspaces: ["tools/*", "!tools/ignored"] }),
      );
      fs.mkdirSync(path.join(scratch, "tools", "linter"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "linter", "package.json"), JSON.stringify({ name: "@repo/linter", scripts: { lint: "eslint ." } }));
      fs.mkdirSync(path.join(scratch, "tools", "ignored"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "ignored", "package.json"), JSON.stringify({ name: "@repo/ignored" }));

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as StatusPayload;
      expect(payload.data?.packages).toEqual([
        { name: "@repo/linter", path: "tools/linter", scripts: ["lint"], hasGen: false },
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("parses indentationless pnpm-workspace.yaml sequences and falls back when packages: has no items", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-indentless-ws-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root", workspaces: ["fallback/*"] }));
      fs.writeFileSync(
        path.join(scratch, "pnpm-workspace.yaml"),
        [
          "packages:",
          "- apps/*",
          "- 'tools/*'",
          "- '!tools/ignored'",
          "onlyBuiltDependencies:",
          "- esbuild",
          "",
        ].join("\n"),
      );
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app", scripts: { build: "tsc" } }));
      fs.mkdirSync(path.join(scratch, "tools", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "cli", "package.json"), JSON.stringify({ name: "@repo/tools-cli", scripts: { test: "vitest" } }));
      fs.mkdirSync(path.join(scratch, "tools", "ignored"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "ignored", "package.json"), JSON.stringify({ name: "@repo/ignored" }));
      fs.mkdirSync(path.join(scratch, "fallback", "pkg"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "fallback", "pkg", "package.json"), JSON.stringify({ name: "@repo/fallback" }));

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as StatusPayload;
      expect(payload.data?.packages).toEqual([
        { name: "@repo/app", path: "apps/app", scripts: ["build"], hasGen: false },
        { name: "@repo/tools-cli", path: "tools/cli", scripts: ["test"], hasGen: false },
      ]);

      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\ncatalog:\n  vitest: 5.1.0\n");
      const nullBlock = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: nullBlock.io })).toBe(0);
      const nullPayload = JSON.parse(nullBlock.out()) as StatusPayload;
      expect(nullPayload.data?.packages).toEqual([
        { name: "@repo/fallback", path: "fallback/pkg", scripts: [], hasGen: false },
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("parses single-line and multi-line flow sequences in pnpm-workspace.yaml", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-flow-ws-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.mkdirSync(path.join(scratch, "tools", "linter"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "linter", "package.json"), JSON.stringify({ name: "@repo/linter", scripts: { lint: "eslint ." } }));
      fs.mkdirSync(path.join(scratch, "tools", "ignored"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "ignored", "package.json"), JSON.stringify({ name: "@repo/ignored" }));
      fs.mkdirSync(path.join(scratch, "vibestack", "studio"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "vibestack", "studio", "package.json"), JSON.stringify({ name: "vibestack-studio" }));

      fs.writeFileSync(
        path.join(scratch, "pnpm-workspace.yaml"),
        `packages: ['tools/*', "vibestack/studio", '!tools/ignored'] # flow sequence\n`,
      );
      const singleLine = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: singleLine.io })).toBe(0);
      expect((JSON.parse(singleLine.out()) as StatusPayload).data?.packages).toEqual([
        { name: "@repo/linter", path: "tools/linter", scripts: ["lint"], hasGen: false },
        { name: "vibestack-studio", path: "vibestack/studio", scripts: [], hasGen: false },
      ]);

      fs.writeFileSync(
        path.join(scratch, "pnpm-workspace.yaml"),
        [
          "packages: [",
          "  'tools/*', # include tools",
          '  "!tools/ignored",',
          "]",
          "",
        ].join("\n"),
      );
      const multiLine = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: multiLine.io })).toBe(0);
      expect((JSON.parse(multiLine.out()) as StatusPayload).data?.packages).toEqual([
        { name: "@repo/linter", path: "tools/linter", scripts: ["lint"], hasGen: false },
      ]);

      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages: []\n");
      const emptyFlow = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: emptyFlow.io })).toBe(0);
      expect((JSON.parse(emptyFlow.out()) as StatusPayload).data?.packages).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
