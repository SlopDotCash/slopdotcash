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

describe("emulate padded --method", () => {
  test("captures with the method a padded --method names, and still refuses a blank method", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-padded-method-"));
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

      const padded = createRecorder();
      const code = await runCli({
        argv: ["emulate", "capture", "--service", "probe", "--url", `http://127.0.0.1:${String(port)}/items`, "--method", "  GET  ", "--out", "capture.json", "--json"],
        commands,
        rootDir: root,
        cwd: root,
        io: padded.io,
      });
      expect(code).toBe(0);
      expect(seen).toEqual(["GET"]);
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(true);

      const blank = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "probe", "--url", `http://127.0.0.1:${String(port)}/items`, "--method", "  ", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: blank.io,
        }),
      ).toBe(2);
      expect(seen).toEqual(["GET"]);
    } finally {
      server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
