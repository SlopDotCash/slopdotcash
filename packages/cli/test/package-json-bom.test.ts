import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { checkScript } from "../src/commands/prGate.ts";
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
});
