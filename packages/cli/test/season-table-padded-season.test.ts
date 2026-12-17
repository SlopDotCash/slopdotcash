import { createHash } from "node:crypto";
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

describe("season-table padded --season", () => {
  test("reads the season a padded --season names, and still refuses a blank one", async () => {
    const emptyShard = "[]";
    const emptyShardHash = createHash("sha256").update(emptyShard).digest("hex");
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
    const server: Server = createServer((req, res) => {
      const payload = routes[(req.url ?? "").split("?")[0] ?? ""];
      res.writeHead(payload === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload ?? null));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const run = async (season: string) => {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["season-table", "--season", season, "--url", origin, "--json"],
        commands,
        rootDir: os.tmpdir(),
        cwd: os.tmpdir(),
        io: rec.io,
      });
      return { code, out: rec.out() };
    };
    try {
      const padded = await run("  season-0  ");
      expect(padded.code).toBe(0);
      expect((JSON.parse(padded.out) as { readonly ok: boolean }).ok).toBe(true);
      expect((await run("   ")).code).toBe(2);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
