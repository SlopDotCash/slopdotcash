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
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("emulate --header form", () => {
  test("refuses a header that is not in Key: Value form before capturing", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-header-"));
    const server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    try {
      const refused = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "demo", "--url", `http://127.0.0.1:${String(port)}/x`, "--header", "NoColonHere", "--out", "cap.json", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: refused.io,
        }),
      ).toBe(2);
      expect(refused.out()).toContain("--header");
      expect(fs.existsSync(path.join(scratch, "cap.json"))).toBe(false);

      const accepted = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "capture", "--service", "demo", "--url", `http://127.0.0.1:${String(port)}/x`, "--header", "X-Demo: 1", "--out", "cap.json", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: accepted.io,
        }),
      ).toBe(0);
      expect(fs.existsSync(path.join(scratch, "cap.json"))).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
