import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusPayload {
  readonly ok: boolean;
  readonly data?: {
    readonly packages: readonly { readonly name: string; readonly scripts: readonly string[] }[];
  };
}

describe("status package scripts", () => {
  test("only scripts with a command string are listed", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-scripts-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(scratch, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
      fs.mkdirSync(path.join(scratch, "packages", "app"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "app", "package.json"),
        JSON.stringify({ name: "@repo/app", scripts: { build: "tsc", broken: 42, empty: "", blank: "   ", missing: null, test: "vitest run" } }),
      );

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
      expect(parsed.data?.packages).toEqual([
        { name: "@repo/app", path: "packages/app", scripts: ["build", "test"], hasGen: false },
      ]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
