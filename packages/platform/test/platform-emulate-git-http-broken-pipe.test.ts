import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createGitHttpEmulator, type GitHttpEmulator } from "../src/testing/emulate/gitHttp.ts";

describe("git HTTP emulator broken pipe", () => {
  let emulator: GitHttpEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it("answers a large push to a missing repository instead of crashing on EPIPE (spec/security/admission.md, \"Acquisition binds one shallow fetch of the exact commit\")", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-git-http-"));
    try {
      emulator = await createGitHttpEmulator(root);
      // git http-backend answers 404 for the missing repository and exits
      // without reading the 1 MiB request body; writing that body to its
      // stdin must not take the emulator process down with EPIPE.
      const response = await fetch(`${emulator.origin}/missing.git/git-receive-pack`, {
        method: "POST",
        headers: { "content-type": "application/x-git-receive-pack-request" },
        body: Buffer.alloc(1024 * 1024, 65),
      });
      await response.text();
      expect(response.status).toBe(404);
      const again = await fetch(`${emulator.origin}/missing.git/info/refs?service=git-upload-pack`);
      await again.text();
      expect(again.status).toBe(404);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
