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

describe("verify-live empty --url validation", () => {
  test("rejects empty and whitespace-only --url values with exit code 2 before stage resolution", async () => {
    for (const argv of [
      ["verify-live", "--url=", "--json"],
      ["verify-live", "--url", "", "--stage", "production", "--json"],
      ["verify-live", "--url", "   ", "--json"],
      ["verify-live", "-u", "  \t ", "--stage", "staging", "--json"],
    ]) {
      const recorder = createRecorder();
      const code = await runCli({
        argv,
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: recorder.io,
      });
      expect(code).toBe(2);
      expect(JSON.parse(recorder.out()) as unknown).toEqual({
        ok: false,
        command: "verify-live",
        error: "--url must not be empty.",
      });
    }
  });
});
