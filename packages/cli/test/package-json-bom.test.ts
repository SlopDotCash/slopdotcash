import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { checkScript } from "../src/commands/prGate.ts";
import { loadConfig } from "vibestack/config";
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

const bom = (value: unknown): string => `\uFEFF${JSON.stringify(value)}`;

interface StatusData {
  readonly project: string;
  readonly packages: readonly { readonly name: string; readonly path: string; readonly scripts: readonly string[] }[];
}

describe("package.json files saved with a byte order mark", () => {
  test("status lists a workspace package whose package.json starts with a BOM, and names the project from a BOM root manifest", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), bom({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "whole", "package.json"),
        bom({ name: "@repo/whole", scripts: { check: "echo whole" } }),
      );
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: StatusData };
      expect(payload.ok).toBe(true);
      expect(payload.data.project).toBe("probe-root");
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.path, pkg.scripts])).toEqual([
        ["@repo/whole", "packages/whole", ["check"]],
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("test-fingerprint accepts a BOM package.json instead of reporting invalid JSON", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-fingerprint-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), bom({ name: "probe-root", private: true }));
      fs.mkdirSync(path.join(scratch, "src"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "src", "root.ts"), "export const rootValue = 1;\n");
      const rec = createRecorder();
      expect(
        await runCli({ argv: ["test-fingerprint", ".", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io }),
      ).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: { readonly package: string } };
      expect([payload.ok, payload.data.package]).toEqual([true, "."]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("pr-gate reads the check script from a BOM package.json, so a nested spec root is not silently skipped", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-bom-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "package.json"),
        bom({ name: "@repo/nested", scripts: { check: "node spec.ts check" } }),
      );
      expect(checkScript(scratch)).toBe("node spec.ts check");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("pr-gate checks a nested spec root whose package.json starts with a BOM and reports the uncited test it adds", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-bom-root-"));
    try {
      const git = (...args: string[]) => execFileSync("git", args, { cwd: scratch, stdio: "ignore" });
      git("-c", "init.defaultBranch=main", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      const spec = "# Probe\n\n## Story: Count\n\nA count starts at one.\n\n### A count is positive\n\n```quint\npure def positive(n: int): bool = n > 0\n```\n";
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe", private: true, type: "module" }));
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
      fs.mkdirSync(path.join(scratch, "spec"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "spec/index.md"), spec);
      const nested = path.join(scratch, "packages", "nested");
      fs.mkdirSync(path.join(nested, "spec"), { recursive: true });
      fs.mkdirSync(path.join(nested, "src"), { recursive: true });
      fs.mkdirSync(path.join(nested, "test"), { recursive: true });
      fs.writeFileSync(
        path.join(nested, "package.json"),
        bom({ name: "@repo/nested", private: true, type: "module", scripts: { check: "node spec.ts check" } }),
      );
      fs.writeFileSync(path.join(nested, "spec/index.md"), spec);
      fs.writeFileSync(path.join(nested, "src/count.ts"), "export const count = 1;\n");
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      fs.writeFileSync(
        path.join(nested, "test/count.test.ts"),
        'import { expect, it } from "vitest";\nimport { count } from "../src/count.ts";\n\nit("counts", () => {\n  expect(count).toBe(1);\n});\n',
      );
      const rec = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", "HEAD", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io });
      const payload = JSON.parse(rec.out()) as {
        readonly data?: { readonly roots: readonly string[]; readonly added: readonly { readonly kind: string; readonly file: string }[] };
      };
      expect([code, payload.data?.roots, payload.data?.added.map((item) => [item.kind, item.file])]).toEqual([
        1,
        [".", "packages/nested"],
        [["uncited", "packages/nested/test/count.test.ts"]],
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("vibestack config reads owner config from BOM-prefixed package.json files", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-vibestack-config-bom-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "package.json"),
        bom({
          name: "probe-root",
          private: true,
          vibestack: { spec: { owners: { owner: { dir: "packages/owner", lang: "ts" } } } },
        }),
      );
      const owner = path.join(scratch, "packages", "owner");
      fs.mkdirSync(owner, { recursive: true });
      fs.writeFileSync(
        path.join(owner, "package.json"),
        bom({ name: "@repo/owner", private: true, scripts: { test: "vitest run" } }),
      );
      const config = loadConfig(scratch);
      expect(config.spec.owners).toEqual({ owner: "packages/owner" });
      expect(config.spec.ownerConfigs.owner?.stages.tests).toBe("vitest");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
