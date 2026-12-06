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

describe("treasury-report empty --registry validation", () => {
  test("rejects empty and whitespace-only --registry values with exit code 2 before reading files", async () => {
    for (const argv of [
      ["treasury-report", "--month", "2027-02", "--registry", "", "--json"],
      ["treasury-report", "--month", "2027-02", "--registry=", "--json"],
      ["treasury-report", "--month", "2027-02", "--registry", "   ", "--json"],
      ["treasury-report", "--month", "2027-02", "--registry", "\t ", "--json"],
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
        command: "treasury-report",
        error: "--registry must not be empty.",
      });
    }
  });
});
