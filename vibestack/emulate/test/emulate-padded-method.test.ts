import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runEmulateCommand } from "../index.ts";

describe("emulate padded --method", () => {
  test("capture and verify trim a padded explicit --method, and an omitted method still defaults", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-emulate-padded-method-"));
    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.method ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    try {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as AddressInfo;
      const origin = `http://127.0.0.1:${String(port)}`;
      const io = { stdout: () => {}, stderr: () => {} };

      const captureCode = await runEmulateCommand(
        ["capture", "--service", "probe", "--url", `${origin}/items`, "--method", " \tget\t ", "--out", "capture.json", "--json"],
        root,
        io,
      );
      expect(captureCode).toBe(0);
      expect(seen).toEqual(["GET"]);
      expect(fs.existsSync(path.join(root, "capture.json"))).toBe(true);

      const verifyCode = await runEmulateCommand(
        ["verify", "--service", "probe", "--capture", "capture.json", "--emulator-url", origin, "--method", " \tget\t ", "--json"],
        root,
        io,
      );
      expect(verifyCode).toBe(0);
      expect(seen).toEqual(["GET", "GET"]);

      const omittedCode = await runEmulateCommand(
        ["capture", "--service", "probe", "--url", `${origin}/items`, "--out", "capture-omitted.json", "--json"],
        root,
        io,
      );
      expect(omittedCode).toBe(0);
      expect(seen).toEqual(["GET", "GET", "GET"]);
    } finally {
      server.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
