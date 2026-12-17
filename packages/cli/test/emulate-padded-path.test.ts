import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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

describe("emulate padded --path", () => {
  test("verifies against the path a padded --path names", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-padded-path-"));
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.url ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: 1, label: "captured" }));
    });
    try {
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "emulate-fixture", private: true, type: "module" }));
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as AddressInfo;
      const origin = `http://127.0.0.1:${String(port)}`;

      const capture = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "probe", "--url", `${origin}/items`, "--out", "capture.json", "--json"],
          commands,
          rootDir: root,
          cwd: root,
          io: capture.io,
        }),
      ).toBe(0);

      const verify = createRecorder();
      expect(
        await runCli({
          argv: [
            "emulate",
            "verify",
            "--service",
            "probe",
            "--capture",
            "capture.json",
            "--emulator-url",
            origin,
            "--path",
            " /items ",
            "--json",
          ],
          commands,
          rootDir: root,
          cwd: root,
          io: verify.io,
        }),
      ).toBe(0);
      expect(seen).toEqual(["/items", "/items"]);
      const payload = JSON.parse(verify.out()) as {
        readonly ok: boolean;
        readonly data: { readonly ok: boolean };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.ok).toBe(true);
    } finally {
      server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
