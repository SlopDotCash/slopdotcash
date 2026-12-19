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

describe("deploy paired emphasis url", () => {
  test("strips only emphasis markers paired with an opening marker", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-paired-emphasis-"));
    try {
      fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
      const binDir = path.join(scratch, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      const cases: readonly (readonly [string, string])[] = [
        ["Deployed *https://worker.example.invalid*", "https://worker.example.invalid"],
        ["Deployed _https://worker.example.invalid/foo__", "https://worker.example.invalid"],
        ["Deployed ~~https://worker.example.invalid~~", "https://worker.example.invalid"],
        ["Deployed **https://worker.example.invalid**.", "https://worker.example.invalid"],
        ["Deployed https://worker.example.invalid/foo_", "https://worker.example.invalid"],
        ["Deployed *https://worker.example.invalid_", "https://worker.example.invalid_"],
      ];
      for (const [output, expected] of cases) {
        fs.writeFileSync(
          path.join(binDir, "alchemy"),
          `#!/bin/sh\nprintf '%s\\n' ${JSON.stringify(output)}\n`,
          { mode: 0o755 },
        );
        const rec = createRecorder();
        const code = await runCli({
          argv: ["deploy", "--stage", "dev_probe", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(0);
        const parsed = JSON.parse(rec.out()) as { readonly data?: { readonly url?: string } };
        expect(parsed.data?.url).toBe(expected);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
