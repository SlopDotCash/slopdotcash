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

describe("emulate inapplicable flags", () => {
  test("refuses flags that do not apply to the subcommand instead of silently ignoring them", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-inapplicable-flags-"));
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

      for (const [argv, error] of [
        [
          ["emulate", "capture", "--service", "probe", "--url", url, "--timeout", "5000", "--out", "capture.json", "--json"],
          "--timeout does not apply to emulate capture.",
        ],
        [["emulate", "audit", "--strict-verified", "--json"], "--strict-verified does not apply to emulate audit."],
        [["emulate", "verify", "--out", "capture.json", "--json"], "--out does not apply to emulate verify."],
        [["emulate", "ps", "--manifest", "emulators/manifest.json", "--json"], "--manifest does not apply to emulate ps."],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: root, cwd: root, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "emulate", error });
      }
      expect(seen).toEqual([]);
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(false);

      const capture = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "probe", "--url", url, "--out", "capture.json", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: capture.io,
        }),
      ).toBe(0);
      expect(seen).toEqual(["GET"]);
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(true);
    } finally {
      server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
