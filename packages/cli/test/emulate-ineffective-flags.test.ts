import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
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
    err: () => stderr.join(""),
  };
}

describe("emulate flags that do not take effect for the subcommand", () => {
  test("refuses each ineffective flag with exit code 2 instead of ignoring it", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-ineffective-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));

      for (const [argv, error] of [
        [["emulate", "audit", "--strict-verified", "--json"], "--strict-verified does not take effect for emulate audit."],
        [["emulate", "status", "--timeout=5", "--json"], "--timeout does not take effect for emulate status."],
        [
          ["emulate", "capture", "--manifest", "m.json", "--service", "s", "--url", "http://127.0.0.1:1/", "--json"],
          "--manifest does not take effect for emulate capture.",
        ],
        [
          ["emulate", "verify", "--out", "x.json", "--service", "s", "--capture", "c.json", "--emulator-url", "http://127.0.0.1:1", "--json"],
          "--out does not take effect for emulate verify.",
        ],
        [["emulate", "start", "--url", "http://127.0.0.1:1/", "--json"], "--url does not take effect for emulate start."],
        [["emulate", "stop", "--manifest", "m.json", "--json"], "--manifest does not take effect for emulate stop."],
        [["emulate", "ps", "--timeout=5", "--json"], "--timeout does not take effect for emulate ps."],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "emulate",
          error,
          data: { ok: false, error },
        });
      }

      const human = createRecorder();
      expect(
        await runCli({ argv: ["emulate", "audit", "--strict-verified"], commands, rootDir: scratch, cwd: scratch, io: human.io }),
      ).toBe(2);
      expect(human.err()).toBe("error: --strict-verified does not take effect for emulate audit.\n");
      expect(human.out()).toBe("");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still accepts flags that take effect for the subcommand", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-effective-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));

      const status = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "status", "--strict-verified", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: status.io,
        }),
      ).toBe(0);

      const ps = createRecorder();
      expect(
        await runCli({ argv: ["emulate", "ps", "--service", "none-such", "--json"], commands, rootDir: scratch, cwd: scratch, io: ps.io }),
      ).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
