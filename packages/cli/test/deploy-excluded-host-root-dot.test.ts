import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function recorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

function writeFakeAlchemy(scratch: string, output: string): void {
  fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
  const binDir = path.join(scratch, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  const stub = path.join(binDir, "alchemy-stub.mjs");
  fs.writeFileSync(stub, `process.stdout.write(${JSON.stringify(output)});\n`);
  fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`, { mode: 0o755 });
}

describe("deploy excluded host root dot", () => {
  test("does not pick an excluded host written with its DNS root dot as the deployed URL", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-root-dot-"));
    try {
      writeFakeAlchemy(scratch, "url: https://example.com/\nurl: https://cloudflare.com./\n");
      const seen = recorder();
      const code = await runCli({ argv: ["deploy", "--json"], commands, rootDir: scratch, cwd: scratch, io: seen.io });
      expect(code).toBe(0);
      const payload = JSON.parse(seen.out()) as { data?: { url?: string } };
      expect(payload.data?.url).toBe("https://example.com");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
