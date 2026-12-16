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

function writeFakeAlchemy(scratch: string, scriptBody: string): void {
  fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
  const binDir = path.join(scratch, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  const stub = path.join(binDir, "alchemy-stub.mjs");
  fs.writeFileSync(stub, `${scriptBody}\n`);
  fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`, {
    mode: 0o755,
  });
}

describe("deploy alchemy termination signal", () => {
  test("reports the signal and exits 128+n when alchemy is terminated by a signal", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-signal-"));
    try {
      writeFakeAlchemy(scratch, 'process.kill(process.pid, "SIGTERM"); setInterval(() => undefined, 1000);');
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_probe", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(143);
      const parsed = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly error?: string;
        readonly data?: { readonly exitCode?: number };
      };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("was terminated by SIGTERM");
      expect(parsed.data?.exitCode).toBe(143);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still reports the exit code when alchemy exits normally with a failure", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-exit-"));
    try {
      writeFakeAlchemy(scratch, "process.exit(3);");
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_probe", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(3);
      const parsed = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly error?: string;
        readonly data?: { readonly exitCode?: number };
      };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("exited with code 3");
      expect(parsed.data?.exitCode).toBe(3);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
