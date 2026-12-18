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

describe("publish-skill inapplicable flag validation", () => {
  test("refuses flags that do not apply to the action instead of ignoring them", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-inapplicable-"));
    try {
      for (const [argv, error] of [
        [["publish-skill", "validate", "--registry", "clawhub", "--json"], "--registry only takes effect with publish."],
        [["publish-skill", "validate", "--token-env", "SLOP_TOKEN", "--json"], "--token-env only takes effect with publish."],
        [["publish-skill", "validate", "--out", "packaged", "--json"], "--out only takes effect with package or publish."],
        [
          ["publish-skill", "validate", "--allow-working-tree", "--json"],
          "--allow-working-tree only takes effect with publish.",
        ],
        [["publish-skill", "validate", "--dry-run", "--json"], "--dry-run only takes effect with package or publish."],
        [["publish-skill", "package", "--registry", "clawhub", "--dry-run", "--json"], "--registry only takes effect with publish."],
        [
          ["publish-skill", "package", "--allow-working-tree", "--dry-run", "--json"],
          "--allow-working-tree only takes effect with publish.",
        ],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "publish-skill", error });
      }
      expect(fs.readdirSync(scratch)).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
