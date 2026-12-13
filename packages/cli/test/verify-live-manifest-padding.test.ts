import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
  };
}

describe("verify-live padded --manifest path", () => {
  test("reads the manifest path past padding, like --url, --identity-url and --stage", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-verify-live-manifest-"));
    try {
      fs.mkdirSync(path.join(tmpRoot, "release"));
      const directory = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", "https://example.invalid", "--manifest", "  release  ", "--json"],
          commands,
          rootDir: tmpRoot,
          cwd: tmpRoot,
          io: directory.io,
        }),
      ).toBe(1);
      expect(JSON.parse(directory.out()) as unknown).toEqual({
        ok: false,
        command: "verify-live",
        error: `Manifest path is not a file: ${path.join(tmpRoot, "release")}`,
      });

      const missing = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", "https://example.invalid", "--manifest", "  missing.json  ", "--json"],
          commands,
          rootDir: tmpRoot,
          cwd: tmpRoot,
          io: missing.io,
        }),
      ).toBe(1);
      expect(JSON.parse(missing.out()) as unknown).toEqual({
        ok: false,
        command: "verify-live",
        error: `Manifest file not found: ${path.join(tmpRoot, "missing.json")}`,
      });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
