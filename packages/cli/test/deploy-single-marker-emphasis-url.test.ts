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

describe("deploy single-marker emphasis url", () => {
  test("extracts the deployed origin when alchemy output wraps it in single-marker markdown emphasis", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-single-emphasis-"));
    try {
      fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
      const binDir = path.join(scratch, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      for (const output of [
        "Deployed *https://worker.example.invalid*",
        "Deployed _https://worker.example.invalid_",
        "Deployed ~~https://worker.example.invalid~~",
        "Deployed **https://worker.example.invalid**",
        "Deployed __https://worker.example.invalid__",
        "Deployed *https://worker.example.invalid*.",
        "Deployed https://worker.example.invalid",
      ]) {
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
        expect(parsed.data?.url).toBe("https://worker.example.invalid");
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
