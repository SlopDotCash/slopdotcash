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

describe("status blank script names", () => {
  test("lists only scripts whose name is not blank", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-blank-script-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "whole"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "whole", "package.json"),
        JSON.stringify({ name: "@repo/whole", scripts: { "": "echo blank", "   ": "echo spaces", build: "tsc" } }),
      );
      const rec = createRecorder();
      expect(
        await runCli({ argv: ["status", "--package", "@repo/whole", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io }),
      ).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly data: { readonly packages: readonly { readonly scripts: readonly string[] }[] };
      };
      expect(parsed.data.packages[0]?.scripts).toEqual(["build"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
