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

interface StatusData {
  readonly project: string;
  readonly packages: readonly { readonly name: string; readonly path: string }[];
}

describe("status with blank or padded package names", () => {
  test("falls back for blank names and trims padded names so --package can select them", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-blank-name-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "   " }));
      fs.mkdirSync(path.join(scratch, "packages", "blank"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "packages", "blank", "package.json"), JSON.stringify({ name: " \t " }));
      fs.mkdirSync(path.join(scratch, "packages", "padded"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "packages", "padded", "package.json"),
        JSON.stringify({ name: "  @repo/padded  " }),
      );

      const rec = createRecorder();
      expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const payload = JSON.parse(rec.out()) as { readonly data: StatusData };
      expect(payload.data.project).toBe(path.basename(scratch));
      expect(payload.data.packages.map((pkg) => [pkg.name, pkg.path])).toEqual([
        ["packages/blank", "packages/blank"],
        ["@repo/padded", "packages/padded"],
      ]);

      const filtered = createRecorder();
      expect(
        await runCli({
          argv: ["status", "--package", "@repo/padded", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: filtered.io,
        }),
      ).toBe(0);
      const filteredPayload = JSON.parse(filtered.out()) as { readonly data: StatusData };
      expect(filteredPayload.data.packages.map((pkg) => pkg.path)).toEqual(["packages/padded"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
