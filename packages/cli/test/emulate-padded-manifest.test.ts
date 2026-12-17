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

  test("refuses a whitespace-only --manifest instead of treating it as absent", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-blank-manifest-"));
    try {
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["emulate", "status", "--manifest", " ", "--json"],
        commands, rootDir: root, cwd: root, io: recorder.io,
      });
      expect(code).toBe(2);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  test("captures for the service and method a padded --service and --method name", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-padded-service-"));
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.method ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    try {
      await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", () => resolve()); });
      const port = (server.address() as AddressInfo).port;
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["emulate", "capture", "--service", " billing ", "--url", `http://127.0.0.1:${String(port)}/health`, "--method", " get ", "--out", "capture.json", "--json"],
        commands, rootDir: root, cwd: root, io: recorder.io,
      });
      expect(code).toBe(0);
      expect(seen).toEqual(["GET"]);
      const payload = JSON.parse(recorder.out()) as { readonly data: { readonly service?: string } };
      expect(payload.data.service).toBe("billing");
    } finally {
      await new Promise<void>((resolve) => { server.close(() => resolve()); });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
