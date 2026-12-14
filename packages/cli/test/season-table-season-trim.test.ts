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

describe("season-table --season trimming", () => {
  test("a padded --season value resolves the same season as the unpadded value", async () => {
    const emptyShardHash = createHash("sha256").update("[]").digest("hex");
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
        shards: Array.from({ length: 16 }, (_, idx) => ({
          path: `/data/points/${idx.toString(16)}.json`,
          sha256: emptyShardHash,
          count: 0,
        })),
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
      const [pathname = ""] = (req.url ?? "").split("?");
      const payload = routes[pathname];
      if (payload === undefined) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end("null");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    try {
      for (const season of ["season-0", "  season-0  "]) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["season-table", "--season", season, "--url", baseUrl, "--json"],
          commands,
          rootDir: os.tmpdir(),
          cwd: os.tmpdir(),
          io: rec.io,
        });
        expect(code).toBe(0);
        const parsed = JSON.parse(rec.out()) as { ok: boolean; data: { season: { id: string } } };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.season.id).toBe("season-0");
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
