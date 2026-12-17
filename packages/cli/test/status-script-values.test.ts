import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface StatusData {
  readonly packages: readonly { readonly name: string; readonly scripts: readonly string[] }[];
}

describe("status script names", () => {
  test("lists only scripts whose value is a command string", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-scripts-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "packages", "probe"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "probe", "package.json"),
        JSON.stringify({
          name: "@repo/probe",
          scripts: { build: "tsc", check: 123, nested: { run: "tsc" }, list: ["tsc"], nothing: null, flag: true },
        }),
      );
      const stdout: string[] = [];
      const io: CliIo = {
        writeOut: (text) => {
          stdout.push(text);
        },
        writeErr: () => undefined,
      };
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io })).toBe(0);
      const payload = JSON.parse(stdout.join("")) as { readonly data: StatusData };
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.scripts])).toEqual([["@repo/probe", ["build"]]]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
