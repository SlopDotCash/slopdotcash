import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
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

describe("treasury-report padded --month", () => {
  test("reports the month a padded --month names, and still refuses blank and invalid months", async () => {
    const routes: Readonly<Record<string, unknown>> = {
      "/treasury-pools.json": {
        schemaVersion: "1",
        firstMonth: null,
        treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
        teamWallets: [],
        pools: [],
      },
      "/api/v1/pool-funding": { schema: "slop-pool-funding-v1", projects: [] },
      "/data/cycles/index.json": { generatedAt: "2027-03-02T00:00:00.000Z", cycles: [] },
    };
    const server: Server = createServer((req, res) => {
      const payload = routes[(req.url ?? "").split("?")[0] ?? ""];
      res.writeHead(payload === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload ?? null));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const run = async (month: string) => {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["treasury-report", "--month", month, "--url", origin, "--json"],
        commands,
        rootDir: os.tmpdir(),
        cwd: os.tmpdir(),
        io: rec.io,
      });
      return { code, out: rec.out() };
    };
    try {
      const padded = await run("  2027-02  ");
      expect(padded.code).toBe(0);
      expect((JSON.parse(padded.out) as { readonly ok: boolean }).ok).toBe(true);
      expect((await run("   ")).code).toBe(2);
      expect((await run(" 2027-13 ")).code).toBe(2);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
