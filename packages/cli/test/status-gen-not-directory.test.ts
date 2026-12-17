import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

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

describe("status generated output directory", () => {
  test("a regular file named gen is not generated output, a gen directory is", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-gen-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      fs.writeFileSync(path.join(scratch, "gen"), "not a directory");
      fs.writeFileSync(path.join(scratch, "apps", "app", "gen"), "not a directory");

      const filed = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: filed.io })).toBe(0);
      const filedData = (
        JSON.parse(filed.out()) as {
          readonly data: { readonly rootGen: boolean; readonly packages: readonly { readonly hasGen: boolean }[] };
        }
      ).data;
      expect(filedData.rootGen).toBe(false);
      expect(filedData.packages.map((pkg) => pkg.hasGen)).toEqual([false]);

      fs.rmSync(path.join(scratch, "gen"));
      fs.rmSync(path.join(scratch, "apps", "app", "gen"));
      fs.mkdirSync(path.join(scratch, "gen"));
      fs.mkdirSync(path.join(scratch, "apps", "app", "gen"));

      const directory = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: directory.io })).toBe(0);
      const directoryData = (
        JSON.parse(directory.out()) as {
          readonly data: { readonly rootGen: boolean; readonly packages: readonly { readonly hasGen: boolean }[] };
        }
      ).data;
      expect(directoryData.rootGen).toBe(true);
      expect(directoryData.packages.map((pkg) => pkg.hasGen)).toEqual([true]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
