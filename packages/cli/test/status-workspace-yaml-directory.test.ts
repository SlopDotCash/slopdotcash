import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("status workspace discovery", () => {
  test("reports status when pnpm-workspace.yaml is a directory instead of crashing", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-workspace-yaml-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "root-proj" }));
      fs.mkdirSync(path.join(scratch, "pnpm-workspace.yaml"));
      fs.mkdirSync(path.join(scratch, "packages", "a"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "a", "package.json"), JSON.stringify({ name: "a" }));
      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly data: { readonly packages: readonly { readonly name: string }[] };
      };
      expect(parsed.data.packages.map((pkg) => pkg.name)).toEqual(["a"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
