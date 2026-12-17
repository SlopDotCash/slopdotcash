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

describe("emulate padded --manifest", () => {
  test("reads the manifest file a padded --manifest names", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-padded-manifest-"));
    try {
      fs.mkdirSync(path.join(root, "emulators"));
      fs.writeFileSync(path.join(root, "emulators", "manifest.json"), '{"version":1,"entries":[]}\n');
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["emulate", "status", "--manifest", " emulators/manifest.json ", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: recorder.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly data: { readonly manifestPath: string; readonly exists: boolean };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.manifestPath).toBe("emulators/manifest.json");
      expect(payload.data.exists).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
