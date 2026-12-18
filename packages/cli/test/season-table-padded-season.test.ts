import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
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
  test("reads the season a padded --season names", async () => {
    const emptyShard = "[]";
    const emptyShardHash = createHash("sha256").update(emptyShard).digest("hex");
    const seasonsFile = {
      schemaVersion: "1",
      seasons: [{ id: "season-0", theme: "Ship accepted work", fromMonth: "2027-01", throughMonth: "2027-02", projects: [] }],
    };
    const leaderboardFile = {
      generatedAt: "2027-03-02T00:00:00.000Z",
      window: { from: "2026-12-20T00:00:00.000Z", to: "2027-03-02T00:00:00.000Z" },
      repositories: [],
      pullRequestOutcomes: [],
    };
    const routes: Readonly<Record<string, unknown>> = {
      "/seasons.json": seasonsFile,
      "/api/v1/project-revisions": { schemaVersion: "1", revisions: [] },
      "/data/points.json": {
        schemaVersion: "1",
        ruleVersion: "slop-points-v1",
        generatedAt: "2027-03-02T01:00:00.000Z",
        revisionCount: 0,
        shards: Array.from({ length: 16 }, (_, idx) => ({ path: `/data/points/${idx.toString(16)}.json`, sha256: emptyShardHash, count: 0 })),
      },
      "/data/leaderboard.json": leaderboardFile,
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
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-season-padded-"));
    try {
      const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
      fs.writeFileSync(path.join(scratch, "seasons.json"), JSON.stringify(seasonsFile));
      fs.writeFileSync(path.join(scratch, "leaderboard.json"), JSON.stringify(leaderboardFile));

      const padded = createRecorder();
      const paddedCode = await runCli({
        argv: ["season-table", "--season", " season-0 ", "--url", baseUrl, "--seasons", "seasons.json", "--leaderboard", "leaderboard.json", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: padded.io,
      });
      expect(paddedCode).toBe(0);
      expect((JSON.parse(padded.out()) as { readonly ok: boolean }).ok).toBe(true);

      const control = createRecorder();
      const controlCode = await runCli({
        argv: ["season-table", "--season", "season-0", "--url", baseUrl, "--seasons", "seasons.json", "--leaderboard", "leaderboard.json", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: control.io,
      });
      expect(controlCode).toBe(0);
      expect((JSON.parse(control.out()) as { readonly ok: boolean }).ok).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
