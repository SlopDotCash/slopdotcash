import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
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

function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function startServer(routes: Readonly<Record<string, unknown>>): Promise<{
  readonly baseUrl: string;
  readonly close: () => Promise<void>;
}> {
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
  return {
    baseUrl: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function seasonRoutes(): Readonly<Record<string, unknown>> {
  const emptyShardHash = sha256Hex("[]");
  return {
    "/seasons.json": {
      schemaVersion: "1",
      seasons: [
        {
          id: "season-0",
          theme: "Ship accepted work",
          fromMonth: "2027-01",
          throughMonth: "2027-02",
          projects: [],
        },
      ],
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
}

function treasuryRoutes(): Readonly<Record<string, unknown>> {
  return {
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
}

describe("season-table and treasury-report padded flag values", () => {
  test("season-table trims a padded --season id before looking the season up", async () => {
    const srv = await startServer(seasonRoutes());
    try {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["season-table", "--season", " season-0 ", "--url", srv.baseUrl, "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: rec.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly season: { readonly id: string } };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.season.id).toBe("season-0");
    } finally {
      await srv.close();
    }
  });

  test("treasury-report trims a padded --month before parsing the period", async () => {
    const srv = await startServer(treasuryRoutes());
    try {
      const rec = createRecorder();
      const code = await runCli({
        argv: ["treasury-report", "--month", " 2027-02 ", "--url", srv.baseUrl, "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: rec.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly month: string };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.month).toBe("2027-02");
    } finally {
      await srv.close();
    }
  });

  test("whitespace-only --season and --month are still refused with exit code 2", async () => {
    const srv = await startServer({ ...seasonRoutes(), ...treasuryRoutes() });
    try {
      for (const argv of [
        ["season-table", "--season", "   ", "--url", srv.baseUrl, "--json"],
        ["treasury-report", "--month", "   ", "--url", srv.baseUrl, "--json"],
      ]) {
        const rec = createRecorder();
        const code = await runCli({ argv, commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io });
        expect(code).toBe(2);
        expect((JSON.parse(rec.out()) as { readonly ok: boolean }).ok).toBe(false);
      }
    } finally {
      await srv.close();
    }
  });
});
