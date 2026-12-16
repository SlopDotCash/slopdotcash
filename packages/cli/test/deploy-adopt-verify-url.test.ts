import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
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
    err: () => stderr.join(""),
  };
}

describe("deploy --adopt with a verify-only --url", () => {
  test("refuses --adopt instead of silently verifying without deploying", async () => {
    let requests = 0;
    const server: Server = createServer((_req, res) => {
      requests += 1;
      res.writeHead(200, { "x-content-type-options": "nosniff", "cache-control": "no-store" });
      res.end(JSON.stringify({ session: null }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    try {
      const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
      for (const argv of [
        ["deploy", "--verify", "--url", baseUrl, "--adopt", "--json"],
        ["deploy", "--adopt", "--verify", "--url", baseUrl, "--stage", "staging", "--json"],
      ]) {
        const rec = createRecorder();
        const code = await runCli({ argv, commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "deploy",
          error: "--adopt does not take effect when --url verifies an existing deployment; drop --url to deploy, or drop --adopt to only verify.",
        });
        expect(rec.err()).toBe("");
      }
      expect(requests).toBe(0);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
