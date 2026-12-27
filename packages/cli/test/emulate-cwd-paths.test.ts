import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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

describe("emulate relative paths", () => {
  test("a relative --manifest is read from the working directory, not the repo root", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-cwd-"));
    const cwd = path.join(rootDir, "sub");
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd, "my-manifest.json"), '{"version":1,"entries":[]}\n');
    const recorder = createRecorder();
    expect(
      await runCli({
        argv: ["emulate", "status", "--manifest", "my-manifest.json", "--json"],
        commands,
        rootDir,
        cwd,
        io: recorder.io,
      }),
    ).toBe(0);
    const parsed = JSON.parse(recorder.out()) as { readonly data: { readonly manifestPath: string; readonly exists: boolean } };
    expect(parsed.data.exists).toBe(true);
    expect(parsed.data.manifestPath).toBe("sub/my-manifest.json");
  });

  test("a relative capture --out is written under the working directory, not the repo root", async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-cwd-"));
    const cwd = path.join(rootDir, "sub");
    fs.mkdirSync(cwd);
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const { port } = server.address() as AddressInfo;
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "svc", "--url", `http://127.0.0.1:${String(port)}/x`, "--out", "cap.json", "--json"],
          commands,
          rootDir,
          cwd,
          io: recorder.io,
        }),
      ).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect(fs.existsSync(path.join(cwd, "cap.json"))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, "cap.json"))).toBe(false);
  });
});
