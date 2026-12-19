import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("deploy unicode-escaped url", () => {
  test("reads a deployed origin whose slashes are JSON unicode escapes", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-unicode-url-"));
    try {
      fs.writeFileSync(path.join(rootDir, "alchemy.run.ts"), "export default {};\n");
      fs.mkdirSync(path.join(rootDir, "node_modules", ".bin"), { recursive: true });
      const bin = path.join(rootDir, "node_modules", ".bin", "alchemy");
      fs.writeFileSync(bin, "#!/bin/sh\nprintf '%s\\n' '{\"url\":\"https:\\u002f\\u002fworker.example.invalid\"}'\n");
      fs.chmodSync(bin, 0o755);
      const stdout: string[] = [];
      const io: CliIo = { writeOut: (text) => stdout.push(text), writeErr: () => undefined };
      const code = await runCli({ argv: ["deploy", "--json"], commands, rootDir, cwd: rootDir, io });
      expect(code).toBe(0);
      const parsed = JSON.parse(stdout.join("")) as { readonly data?: { readonly url?: string } };
      expect(parsed.data?.url).toBe("https://worker.example.invalid");
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
