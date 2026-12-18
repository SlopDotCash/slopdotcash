import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
  };
}

describe("verify-live padded --manifest", () => {
  test("hashes the manifest file a padded --manifest names", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-verify-live-padded-manifest-"));
    try {
      const manifestBytes = Buffer.from(JSON.stringify({ release: "probe" }));
      fs.writeFileSync(path.join(rootDir, "release-manifest.json"), manifestBytes);
      const expectedSha256 = createHash("sha256").update(manifestBytes).digest("hex");

      for (const manifest of [" release-manifest.json ", "release-manifest.json"]) {
        const recorder = createRecorder();
        const code = await runCli({
          argv: ["verify-live", "--url", "https://example.com", "--manifest", manifest, "--json"],
          commands,
          rootDir,
          cwd: rootDir,
          io: recorder.io,
        });
        expect(code).toBe(0);
        const payload = JSON.parse(recorder.out()) as { ok: boolean; data: { manifestSha256?: string } };
        expect(payload.ok).toBe(true);
        expect(payload.data.manifestSha256).toBe(expectedSha256);
      }
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
