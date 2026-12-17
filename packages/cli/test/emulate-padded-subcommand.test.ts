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

describe("emulate padded subcommand", () => {
  test("runs the subcommand a padded subcommand names", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-padded-subcommand-"));
    try {
      fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
      fs.writeFileSync(path.join(root, "emulators", "manifest.json"), JSON.stringify({ entries: [] }));

      const rec = createRecorder();
      const code = await runCli({
        argv: ["emulate", " status ", "--manifest", "emulators/manifest.json", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: rec.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(rec.out()) as { readonly ok: boolean };
      expect(parsed.ok).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
