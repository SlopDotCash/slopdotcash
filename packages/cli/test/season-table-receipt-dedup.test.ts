import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("season-table revision receipts", () => {
  test("fetches a duplicated revision row's receipt once", async () => {
    const hex = (text: string) => createHash("sha256").update(text).digest("hex");
    const manifestText = JSON.stringify({ id: "x", slopbot: { automaticClosure: false, seasons: true } });
    const row = {
      projectId: "alpha",
      revision: 2,
      manifest: JSON.parse(manifestText) as unknown,
      manifestSha256: hex(manifestText),
      reason: "Owner revision",
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    const emptyShard = "[]";
    const record: Record<string, unknown> = {
      "/seasons.json": {
        schemaVersion: "1",
        seasons: [{ id: "season-0", theme: "Ship accepted work", fromMonth: "2027-01", throughMonth: "2027-02", projects: [{ projectId: "alpha", revision: 2 }] }],
      },
      "/api/v1/project-revisions": { schemaVersion: "1", revisions: [row, { ...row }] },
      "/api/v1/project-revisions/alpha/2": { schemaVersion: "1", projectId: "alpha", revision: 2, manifestSha256: hex(manifestText), manifestText },
      "/data/points.json": {
        schemaVersion: "1",
        ruleVersion: "slop-points-v1",
        generatedAt: "2027-03-02T01:00:00.000Z",
        coverage: [],
        revisionCount: 0,
        shards: Array.from({ length: 16 }, (_, idx) => ({ path: `/data/points/${idx.toString(16)}.json`, sha256: hex(emptyShard), count: 0 })),
      },
      "/data/leaderboard.json": {
        generatedAt: "2027-03-02T00:00:00.000Z",
        window: { from: "2026-12-20T00:00:00.000Z", to: "2027-03-02T00:00:00.000Z" },
        repositories: [],
        pullRequestOutcomes: [],
      },
      ...Object.fromEntries(Array.from({ length: 16 }, (_, idx) => [`/data/points/${idx.toString(16)}.json`, []])),
    };
    let receiptRequests = 0;
    const server: Server = createServer((req, res) => {
      const [pathname = ""] = (req.url ?? "").split("?");
      if (pathname === "/api/v1/project-revisions/alpha/2") receiptRequests += 1;
      const body = JSON.stringify(record[pathname] ?? null);
      res.writeHead(body === "null" ? 404 : 200, { "content-type": "application/json" });
      res.end(body);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    try {
      const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
      const rec = createRecorder();
      expect(
        await runCli({ argv: ["season-table", "--season", "season-0", "--url", baseUrl, "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io }),
      ).toBe(0);
      expect(rec.out()).toContain('"ok": true');
      expect(receiptRequests).toBe(1);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
