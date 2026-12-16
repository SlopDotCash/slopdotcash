import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function startServer(routes: Readonly<Record<string, unknown>>): Promise<{ readonly baseUrl: string; readonly close: () => Promise<void> }> {
  const server: Server = createServer((req, res) => {
    const [pathname = ""] = (req.url ?? "").split("?");
    const payload = routes[pathname];
    res.writeHead(payload === undefined ? 404 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(payload ?? null));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  return {
    baseUrl: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe("season-table padded --season id", () => {
  test("a --season id with surrounding whitespace reads the season it names", async () => {
    const emptyShardHash = sha256Hex("[]");
    const routes: Readonly<Record<string, unknown>> = {
      "/seasons.json": {
        schemaVersion: "1",
        seasons: [{ id: "season-0", theme: "Ship accepted work", fromMonth: "2027-01", throughMonth: "2027-02", projects: [] }],
      },
      "/api/v1/project-revisions": { schemaVersion: "1", revisions: [] },
      "/data/points.json": {
        schemaVersion: "1",
        ruleVersion: "slop-points-v1",
        generatedAt: "2027-03-02T01:00:00.000Z",
        revisionCount: 0,
        shards: Array.from({ length: 16 }, (_, idx) => ({ path: `/data/points/${idx.toString(16)}.json`, sha256: emptyShardHash, count: 0 })),
      },
      "/data/leaderboard.json": {
        generatedAt: "2027-03-02T00:00:00.000Z",
        window: { from: "2026-12-20T00:00:00.000Z", to: "2027-03-02T00:00:00.000Z" },
        repositories: [],
        pullRequestOutcomes: [],
      },
      ...Object.fromEntries(Array.from({ length: 16 }, (_, idx) => [`/data/points/${idx.toString(16)}.json`, []])),
    };
    const srv = await startServer(routes);
    try {
      const out: string[] = [];
      const io: CliIo = { writeOut: (text) => out.push(text), writeErr: () => undefined };
      const code = await runCli({
        argv: ["season-table", "--season", " season-0 ", "--url", srv.baseUrl, "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io,
      });
      expect(code).toBe(0);
      expect((JSON.parse(out.join("")) as { readonly ok: boolean }).ok).toBe(true);
    } finally {
      await srv.close();
    }
  });
});
