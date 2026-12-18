import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return { io: { writeOut: (t) => { stdout.push(t); }, writeErr: () => undefined }, out: () => stdout.join("") };
}

describe("usd-invoice padded subcommand", () => {
  test("runs the subcommand a padded subcommand names", async () => {
    const server = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/v1/payments/projects/demo/invoice-attributions") {
        res.end(JSON.stringify({ attributions: [], servedAt: "2026-12-18T00:00:00.000Z" }));
        return;
      }
      if (req.url === "/api/v1/payments/projects/demo/deposits") {
        res.end(JSON.stringify({ deposits: [] }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    try {
      const rec = createRecorder();
      expect(await runCli({ argv: ["usd-invoice", " attributions ", "--project", "demo", "--url", originUrl, "--json"], commands, rootDir: os.tmpdir(), cwd: os.tmpdir(), io: rec.io })).toBe(0);
      expect((JSON.parse(rec.out()) as { readonly ok: boolean }).ok).toBe(true);
      const blank = createRecorder();
      expect(await runCli({ argv: ["usd-invoice", "   ", "--project", "demo", "--url", originUrl, "--json"], commands, rootDir: os.tmpdir(), cwd: os.tmpdir(), io: blank.io })).toBe(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
