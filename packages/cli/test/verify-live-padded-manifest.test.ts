import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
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

describe("verify-live padded --manifest", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("reads the manifest a padded --manifest path names", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const parsed = new URL(url);
        const headers = { "x-content-type-options": "nosniff", "cache-control": "no-store" };
        if (parsed.pathname === "/v1/oauth/authorize") {
          return Promise.resolve(
            new Response(JSON.stringify({ error: "invalid_request" }), { status: 400, headers }),
          );
        }
        if (parsed.pathname === "/api/v1/project-session") {
          return Promise.resolve(new Response(JSON.stringify({ session: null }), { status: 200, headers }));
        }
        return Promise.resolve(new Response("ok", { status: 200, headers }));
      }),
    );
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-verify-manifest-"));
    try {
      const manifestBytes = Buffer.from('{"release":1}\n');
      fs.writeFileSync(path.join(scratch, "release-manifest.json"), manifestBytes);
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["verify-live", "--stage", "staging", "--manifest", " release-manifest.json ", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(recorder.out()) as {
        readonly ok: boolean;
        readonly data?: { readonly manifestSha256?: string };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.manifestSha256).toBe(createHash("sha256").update(manifestBytes).digest("hex"));
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
