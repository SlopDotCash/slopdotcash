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

describe("deploy alchemy binary lookup", () => {
  test("skips a directory named alchemy and uses the binary above it", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-bin-"));
    const rootDir = path.join(scratch, "repo");
    try {
      fs.mkdirSync(path.join(rootDir, "node_modules", ".bin", "alchemy"), { recursive: true });
      fs.mkdirSync(path.join(scratch, "node_modules", ".bin"), { recursive: true });
      const bin = path.join(scratch, "node_modules", ".bin", process.platform === "win32" ? "alchemy.cmd" : "alchemy");
      fs.writeFileSync(bin, "#!/bin/sh\necho '{\"ok\":true}'\n", { mode: 0o755 });
      fs.writeFileSync(path.join(rootDir, "alchemy.run.ts"), "export default {};\n");
      fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));

      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["deploy", "--dry-run", "--json"],
          commands,
          rootDir,
          cwd: rootDir,
          io: rec.io,
        }),
      ).toBe(0);
      expect(rec.out()).toContain('"action": "plan"');
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
