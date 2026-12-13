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

  test("keeps reading pnpm-workspace.yaml packages past comment lines", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-comment-ws-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(
        path.join(scratch, "pnpm-workspace.yaml"),
        [
          "packages:",
          "# applications",
          "- apps/*",
          "  # tools are workspace members too",
          "- 'tools/*'",
          "# the next key ends the list",
          "onlyBuiltDependencies:",
          "- esbuild",
          "",
        ].join("\n"),
      );
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.mkdirSync(path.join(scratch, "tools", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "tools", "cli", "package.json"), JSON.stringify({ name: "@repo/tools-cli" }));
      fs.mkdirSync(path.join(scratch, "esbuild"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "esbuild", "package.json"), JSON.stringify({ name: "esbuild" }));

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as StatusPayload;
      expect(payload.data?.packages.map((pkg) => pkg.path)).toEqual(["apps/app", "tools/cli"]);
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

  test("parses indentationless pnpm-workspace.yaml sequences", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-indentless-ws-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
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
      fs.mkdirSync(path.join(scratch, "esbuild"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "esbuild", "package.json"), JSON.stringify({ name: "esbuild" }));

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as StatusPayload;
      expect(payload.data?.packages).toEqual([
        { name: "@repo/app", path: "apps/app", scripts: ["build"], hasGen: false },
        { name: "@repo/tools-cli", path: "tools/cli", scripts: ["test"], hasGen: false },
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("parses flow-sequence pnpm-workspace.yaml packages", async () => {
    for (const yaml of [
      "packages: ['tools/*', '!tools/ignored', \"my dir/*\"] # members\nonlyBuiltDependencies: [esbuild]\n",
      ["packages: [", "  'tools/*', # tools", '  "!tools/ignored",', "  'my dir/*',", "]", "onlyBuiltDependencies: [esbuild]", ""].join("\n"),
    ]) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-flow-ws-"));
      try {
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
        fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), yaml);
        for (const [dir, name] of [
          ["apps/app", "@repo/app"],
          ["tools/cli", "@repo/tools-cli"],
          ["tools/ignored", "@repo/ignored"],
          ["my dir/pkg", "@repo/spaced"],
          ["esbuild", "esbuild"],
        ] as const) {
          fs.mkdirSync(path.join(scratch, dir), { recursive: true });
          fs.writeFileSync(path.join(scratch, dir, "package.json"), JSON.stringify({ name }));
        }

        const rec = createRecorder();
        expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
        const payload = JSON.parse(rec.out()) as StatusPayload;
        expect(payload.data?.packages).toEqual([
          { name: "@repo/spaced", path: "my dir/pkg", scripts: [], hasGen: false },
          { name: "@repo/tools-cli", path: "tools/cli", scripts: [], hasGen: false },
        ]);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});

describe("status blank package names (run272)", () => {
  test("a package whose manifest name is only whitespace is named by its path", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-blank-name-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "   " }));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "  " }));
      fs.mkdirSync(path.join(scratch, "apps", "padded"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "padded", "package.json"), JSON.stringify({ name: "  padded  " }));
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as StatusPayload;
      expect(payload.data?.project).toBe(path.basename(scratch));
      expect(payload.data?.packages).toContainEqual({ name: "apps/app", path: "apps/app", scripts: [], hasGen: false });
      expect(payload.data?.packages).toContainEqual({ name: "padded", path: "apps/padded", scripts: [], hasGen: false });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
