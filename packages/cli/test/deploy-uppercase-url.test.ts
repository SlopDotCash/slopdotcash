import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("deploy deployed URL detection", () => {
  test("detects a deployed URL whose scheme is written in capitals", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-uppercase-"));
    try {
      fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
      const binDir = path.join(scratch, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(binDir, "alchemy"), "#!/bin/sh\necho 'Deployed to HTTPS://Example.COM'\n", { mode: 0o755 });
      const rec = createRecorder();
      expect(await runCli({ argv: ["deploy", "--json"], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(0);
      const parsed = JSON.parse(rec.out()) as { readonly data: { readonly url?: string } };
      expect(parsed.data.url).toBe("https://example.com");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
