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

describe("status project name", () => {
  test("falls back to the directory name when the root manifest name is blank, and trims a padded name", async () => {
    for (const [name, expected] of [
      ["", undefined],
      ["   ", undefined],
      ["  probe-root  ", "probe-root"],
    ] as const) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-status-blank-root-"));
      try {
        fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name }));
        const rec = createRecorder();
        expect(await runCli({ argv: ["status", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
        const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: { readonly project: string } };
        expect([payload.ok, payload.data.project]).toEqual([true, expected ?? path.basename(scratch)]);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
