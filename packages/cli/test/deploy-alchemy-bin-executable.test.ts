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
  test("skips a directory and a non-executable file named alchemy and uses the binary above them", async () => {
    if (process.platform === "win32") return;
    for (const kind of ["directory", "non-executable", "executable"] as const) {
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-bin-"));
      const rootDir = path.join(scratch, "repo");
      try {
        const nearBin = path.join(rootDir, "node_modules", ".bin");
        const parentBin = path.join(scratch, "node_modules", ".bin");
        fs.mkdirSync(nearBin, { recursive: true });
        fs.mkdirSync(parentBin, { recursive: true });
        const stub = (selection: string) => `#!/bin/sh\nprintf '${selection}' > alchemy-selection\necho '{"ok":true}'\n`;
        fs.writeFileSync(path.join(parentBin, "alchemy"), stub("parent"), { mode: 0o755 });
        if (kind === "directory") fs.mkdirSync(path.join(nearBin, "alchemy"));
        if (kind === "non-executable") fs.writeFileSync(path.join(nearBin, "alchemy"), stub("nearest"), { mode: 0o644 });
        if (kind === "executable") fs.writeFileSync(path.join(nearBin, "alchemy"), stub("nearest"), { mode: 0o755 });
        fs.writeFileSync(path.join(rootDir, "alchemy.run.ts"), "export default {};\n");
        fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
        const rec = createRecorder();
        expect(
          await runCli({ argv: ["deploy", "--dry-run", "--json"], commands, rootDir, cwd: rootDir, io: rec.io }),
        ).toBe(0);
        expect(rec.out()).toContain('"action": "plan"');
        expect(fs.readFileSync(path.join(rootDir, "alchemy-selection"), "utf8")).toBe(kind === "executable" ? "nearest" : "parent");
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    }
  });
});
