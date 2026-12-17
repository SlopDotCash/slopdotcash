import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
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

describe("emulate padded --service", () => {
  test("captures for the service a padded --service names", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-padded-service-"));
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.method ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "emulate-fixture", private: true, type: "module" }));
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as AddressInfo;
      const url = `http://127.0.0.1:${String(port)}/items`;

      const capture = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", " probe ", "--url", url, "--out", "capture.json", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: capture.io,
        }),
      ).toBe(0);
      expect(seen).toEqual(["GET"]);
      const payload = JSON.parse(capture.out()) as {
        readonly ok: boolean;
        readonly data: { readonly service: string };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.service).toBe("probe");
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(true);
    } finally {
      server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("refuses a whitespace-only --service instead of delegating an empty service name", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-blank-service-"));
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "emulate-fixture", private: true, type: "module" }));
      const capture = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "   ", "--url", "http://127.0.0.1:9/items", "--out", "capture.json", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: capture.io,
        }),
      ).toBe(2);
      expect(capture.out() + capture.err()).toContain("--service must not be empty.");
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
