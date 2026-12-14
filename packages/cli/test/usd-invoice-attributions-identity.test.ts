import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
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

describe("usd-invoice attributions public record identity", () => {
  test("refuses attributions and deposits records that do not name the requested project", async () => {
    let attributions: unknown = { projectId: "other", attributions: [], servedAt: "2026-12-06T00:12:00.000Z" };
    let deposits: unknown = { projectId: "eliza", deposits: [], total: 0, servedAt: "2026-12-06T00:12:00.000Z" };
    const server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      if (req.url === "/api/v1/payments/projects/eliza/invoice-attributions") {
        res.end(JSON.stringify(attributions));
        return;
      }
      if (req.url === "/api/v1/payments/projects/eliza/deposits") {
        res.end(JSON.stringify(deposits));
        return;
      }
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    const origin = `http://127.0.0.1:${String(address.port)}`;
    const scratch = os.tmpdir();
    const run = async () => {
      const recorder = createRecorder();
      const exitCode = await runCli({
        argv: ["usd-invoice", "attributions", "--url", origin, "--project", "eliza", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      return { exitCode, out: recorder.out(), err: recorder.err() };
    };

    try {
      const wrongProject = await run();
      expect(wrongProject.exitCode).toBe(1);
      expect(wrongProject.out).toContain("invoice-attributions");
      expect(wrongProject.out).not.toContain('"ok": true');

      attributions = { projectId: "eliza", attributions: [], servedAt: "2026-12-06T00:12:00.000Z" };
      deposits = { projectId: "eliza", total: 0 };
      const malformedDeposits = await run();
      expect(malformedDeposits.exitCode).toBe(1);
      expect(malformedDeposits.out).toContain("deposits");
      expect(malformedDeposits.out).not.toContain('"ok": true');

      deposits = { projectId: "eliza", deposits: [], total: 0, servedAt: "2026-12-06T00:12:00.000Z" };
      const valid = await run();
      expect(valid.exitCode).toBe(0);
      expect(valid.out).toContain('"ok": true');
      expect(valid.out).toContain('"projectId": "eliza"');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
