import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface DeployPayload {
  readonly ok: boolean;
  readonly command: string;
  readonly error?: string;
  readonly data?: {
    readonly action: "plan" | "deploy" | "destroy";
    readonly exitCode: number;
  };
}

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

describe("deploy captured alchemy output", () => {
  test("does not kill alchemy when its captured output exceeds Node's 1 MiB spawnSync default", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-large-output-"));
    try {
      fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
      const binDir = path.join(scratch, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      const stubMjs = path.join(binDir, "alchemy-stub.mjs");
      fs.writeFileSync(stubMjs, 'process.stdout.write("x".repeat(2 * 1024 * 1024) + "\\n");\n');
      fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stubMjs}" "$@"\n`, { mode: 0o755 });

      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_large_output", "--dry-run", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });

      expect(code, recorder.err()).toBe(0);
      const parsed = JSON.parse(recorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.action).toBe("plan");
      expect(parsed.data?.exitCode).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
