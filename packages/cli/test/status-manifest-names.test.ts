import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly data?: {
    readonly project: string;
    readonly packages: readonly { readonly name: string; readonly path: string }[];
  };
}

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

describe("status manifest names", () => {
  test("trims padded root and package names and falls back to the path for a blank package name", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-names-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "  probe-root  " }));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "apps", "app", "package.json"),
        JSON.stringify({ name: "  @repo/app  ", scripts: { build: "tsc" } }),
      );
      fs.mkdirSync(path.join(scratch, "packages", "blank"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "blank", "package.json"), JSON.stringify({ name: "   " }));
      fs.mkdirSync(path.join(scratch, "packages", "cli"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "cli", "package.json"), JSON.stringify({ name: "@repo/cli" }));

      const all = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: all.io })).toBe(0);
      const parsed = JSON.parse(all.out()) as StatusPayload;
      expect(parsed.data?.project).toBe("probe-root");
      expect(parsed.data?.packages.map((pkg) => ({ name: pkg.name, path: pkg.path }))).toEqual([
        { name: "@repo/app", path: "apps/app" },
        { name: "packages/blank", path: "packages/blank" },
        { name: "@repo/cli", path: "packages/cli" },
      ]);

      const filtered = createRecorder();
      expect(
        await runCli({
          argv: ["status", "--package", "@repo/app", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: filtered.io,
        }),
      ).toBe(0);
      expect((JSON.parse(filtered.out()) as StatusPayload).data?.packages).toEqual([
        expect.objectContaining({ name: "@repo/app", path: "apps/app" }),
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
