import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface DeployPayload {
  readonly ok: boolean;
  readonly error?: string;
  readonly data?: { readonly url?: string };
}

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

function writeFakeAlchemy(scratch: string, output: string): void {
  fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
  const binDir = path.join(scratch, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  const stubMjs = path.join(binDir, "alchemy-stub.mjs");
  fs.writeFileSync(stubMjs, `process.stdout.write(${JSON.stringify(output)});\n`);
  fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stubMjs}" "$@"\n`, {
    mode: 0o755,
  });
}

describe("deploy excluded host trailing dot", () => {
  test("a trailing-dot Cloudflare or Alchemy host is not picked as the deployed URL", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-trailing-dot-"));
    try {
      for (const docs of ["https://dash.cloudflare.com./", "https://alchemy.run./", "https://dash.cloudflare.com/"]) {
        writeFakeAlchemy(scratch, `Deployed https://worker.example.invalid\nDocs: ${docs}\n`);
        const recorder = createRecorder();
        const code = await runCli({
          argv: ["deploy", "--stage", "dev_trailing_dot", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        });
        expect(code).toBe(0);
        const parsed = JSON.parse(recorder.out()) as DeployPayload;
        expect(parsed.ok).toBe(true);
        expect(parsed.data?.url).toBe("https://worker.example.invalid");
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("output naming only a trailing-dot excluded host detects no deployed URL to verify", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-trailing-dot-only-"));
    try {
      writeFakeAlchemy(scratch, "Docs: https://developers.cloudflare.com./workers/wrangler/\n");
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_trailing_dot_only", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(1);
      const parsed = JSON.parse(recorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("no deployed URL was detected");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
