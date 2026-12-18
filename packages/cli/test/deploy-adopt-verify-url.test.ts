import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => stdout.push(text), writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("deploy --adopt with --verify --url", () => {
  test("refuses --adopt when --verify --url only probes a live URL", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-adopt-verify-"));
    try {
      const refused = createRecorder();
      const refusedCode = await runCli({
        argv: ["deploy", "--adopt", "--verify", "--url", "https://example.com", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: refused.io,
      });
      expect(refusedCode).toBe(2);
      expect(JSON.parse(refused.out()) as unknown).toEqual({
        ok: false,
        command: "deploy",
        error: "--adopt only takes effect when deploying; it cannot be combined with --verify --url.",
      });

      const control = createRecorder();
      const controlCode = await runCli({
        argv: ["deploy", "--verify", "--url", "https://example.com", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: control.io,
      });
      expect(controlCode).toBe(0);
      expect((JSON.parse(control.out()) as { readonly ok: boolean }).ok).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
