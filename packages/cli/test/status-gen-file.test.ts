import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly data?: {
    readonly rootGen: boolean;
    readonly packages: readonly { readonly name: string; readonly hasGen: boolean }[];
  };
}

describe("status generated output directory", () => {
  test("a regular file named gen is not generated output, at the root or in a package", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-gen-file-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
      fs.writeFileSync(path.join(scratch, "gen"), "not a directory");
      fs.mkdirSync(path.join(scratch, "packages", "file-gen"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "file-gen", "package.json"), JSON.stringify({ name: "@repo/file-gen" }));
      fs.writeFileSync(path.join(scratch, "packages", "file-gen", "gen"), "not a directory");
      fs.mkdirSync(path.join(scratch, "packages", "dir-gen", "gen"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "dir-gen", "package.json"), JSON.stringify({ name: "@repo/dir-gen" }));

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
      expect(parsed.data?.rootGen).toBe(false);
      expect(parsed.data?.packages).toEqual([
        { name: "@repo/dir-gen", path: "packages/dir-gen", scripts: [], hasGen: true },
        { name: "@repo/file-gen", path: "packages/file-gen", scripts: [], hasGen: false },
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
