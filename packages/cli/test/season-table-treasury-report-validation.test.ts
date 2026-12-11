import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): {
  readonly io: CliIo;
  readonly out: () => string;
  readonly err: () => string;
} {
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

function sha256Hex(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}

async function runSwappedFifoCase(
  scratch: string,
  relName: string,
  invoke: () => Promise<number>,
): Promise<{ readonly code: number; readonly blockedOnOpen: boolean }> {
  const fifoPath = path.join(scratch, `${relName}.fifo`);
  const markerPath = path.join(scratch, `${relName}.blocked`);
  const targetPath = path.join(scratch, relName);
  execFileSync("mkfifo", [fifoPath]);
  fs.writeFileSync(targetPath, "{}");
  const origStatSync = fs.statSync.bind(fs);
  let unblocker: ChildProcess | undefined;
  const spy = vi.spyOn(fs, "statSync").mockImplementation((target: fs.PathLike) => {
    const stats = origStatSync(target);
    if (path.resolve(String(target)) === targetPath && unblocker === undefined) {
      fs.unlinkSync(targetPath);
      fs.symlinkSync(fifoPath, targetPath);
      unblocker = spawn(
        process.execPath,
        [
          "-e",
          'const fs = require("node:fs"); setTimeout(() => { fs.writeFileSync(process.argv[2], "1"); const fd = fs.openSync(process.argv[1], "w"); fs.closeSync(fd); }, 600);',
          fifoPath,
          markerPath,
        ],
        { stdio: "ignore" },
      );
    }
    return stats;
  });
  try {
    const code = await invoke();
    return { code, blockedOnOpen: fs.existsSync(markerPath) };
  } finally {
    spy.mockRestore();
    unblocker?.kill("SIGKILL");
  }
}

function buildMinimalSeasonFixtures() {
  const emptyShard = "[]";
  const emptyShardHash = sha256Hex(emptyShard);
  const seasonsFile = {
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
      shards: Array.from({ length: 16 }, (_, idx) => ({
        path: `/data/points/${idx.toString(16)}.json`,
        sha256: emptyShardHash,
        count: 0,
      })),
    },
    "/data/leaderboard.json": leaderboardFile,
    ...Object.fromEntries(Array.from({ length: 16 }, (_, idx) => [`/data/points/${idx.toString(16)}.json`, []])),
  };
  return { seasonsFile, leaderboardFile, routes };
}

function buildMinimalTreasuryFixtures() {
  const registryFile = {
    schemaVersion: "1",
    firstMonth: null,
    treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
    teamWallets: [],
    pools: [],
  };
  const routes: Readonly<Record<string, unknown>> = {
    "/treasury-pools.json": registryFile,
    "/api/v1/pool-funding": { schema: "slop-pool-funding-v1", projects: [] },
    "/data/cycles/index.json": { generatedAt: "2027-03-02T00:00:00.000Z", cycles: [] },
  };
  return { registryFile, routes };
}

const verifyLiveRoutes: Readonly<Record<string, unknown>> = {
  "/": "ok",
  "/SKILL.md": "ok",
  "/.well-known/agent-skills/index.json": "ok",
  "/api/v1/project-session": { session: null },
};

async function startCountingServer(routes: Readonly<Record<string, unknown>>): Promise<{
  readonly baseUrl: string;
  readonly requests: () => number;
  readonly resetRequests: () => void;
  readonly close: () => Promise<void>;
}> {
  let count = 0;
  const server: Server = createServer((req, res) => {
    count += 1;
    const [pathname = ""] = (req.url ?? "").split("?");
    const payload = routes[pathname];
    if (payload === undefined) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end("null");
      return;
    }
    res.writeHead(200, { "content-type": "application/json", "x-content-type-options": "nosniff", "cache-control": "no-store" });
    res.end(JSON.stringify(payload));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl,
    requests: () => count,
    resetRequests: () => {
      count = 0;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe("season-table, treasury-report and verify-live positional and local file path validation", () => {
  test("season-table refuses unexpected positional arguments with exit code 2 before hitting the network", async () => {
    const { routes } = buildMinimalSeasonFixtures();
    const srv = await startCountingServer(routes);
    try {
      for (const [argv, unexpected] of [
        [["season-table", "--season", "season-0", "--url", srv.baseUrl, "extra", "--json"], "extra"],
        [["season-table", "season-0", "--url", srv.baseUrl, "--json"], "season-0"],
        [["season-table", "--season", "season-0", "--url", srv.baseUrl, "", "--json"], ""],
        [["season-table", "--season", "season-0", "--url", srv.baseUrl, "--json", "--", "--not-a-flag"], "--not-a-flag"],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({ argv: [...argv], commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "season-table",
          error: `Unexpected positional argument "${unexpected}". Pass --season <id> instead.`,
        });
      }

      const textRec = createRecorder();
      const textCode = await runCli({
        argv: ["season-table", "--season", "season-0", "--url", srv.baseUrl, "extra"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: textRec.io,
      });
      expect(textCode).toBe(2);
      expect(textRec.out()).toBe("");
      expect(textRec.err()).toBe('error: Unexpected positional argument "extra". Pass --season <id> instead.\n');
      expect(srv.requests()).toBe(0);
    } finally {
      await srv.close();
    }
  });

  test("treasury-report refuses unexpected positional arguments with exit code 2 before hitting the network", async () => {
    const { routes } = buildMinimalTreasuryFixtures();
    const srv = await startCountingServer(routes);
    try {
      for (const [argv, unexpected] of [
        [["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "extra", "--json"], "extra"],
        [["treasury-report", "2027-02", "--url", srv.baseUrl, "--json"], "2027-02"],
        [["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "", "--json"], ""],
        [["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "--json", "--", "--not-a-flag"], "--not-a-flag"],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({ argv: [...argv], commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "treasury-report",
          error: `Unexpected positional argument "${unexpected}". Pass --month <YYYY-MM> instead.`,
        });
      }

      const textRec = createRecorder();
      const textCode = await runCli({
        argv: ["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "extra"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: textRec.io,
      });
      expect(textCode).toBe(2);
      expect(textRec.out()).toBe("");
      expect(textRec.err()).toBe('error: Unexpected positional argument "extra". Pass --month <YYYY-MM> instead.\n');
      expect(srv.requests()).toBe(0);
    } finally {
      await srv.close();
    }
  });

  test("season-table refuses directories, non-regular files, and missing paths on --seasons and --leaderboard with exit code 2 without leaking host paths", async () => {
    const { routes } = buildMinimalSeasonFixtures();
    const srv = await startCountingServer(routes);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-season-"));
    try {
      const subDir = path.join(scratch, "sub-dir");
      fs.mkdirSync(subDir);
      fs.symlinkSync(subDir, path.join(scratch, "dir-link"));
      fs.symlinkSync(path.join(scratch, "does-not-exist.json"), path.join(scratch, "broken-link.json"));
      fs.writeFileSync(path.join(scratch, "regular.json"), "{}");

      const cases: readonly (readonly [readonly string[], string])[] = [
        [["--seasons", "./sub-dir"], '--seasons path "./sub-dir" is not a file.'],
        [["--seasons", "./dir-link"], '--seasons path "./dir-link" is not a file.'],
        [["--leaderboard", "./sub-dir"], '--leaderboard path "./sub-dir" is not a file.'],
        [["--leaderboard", "./dir-link"], '--leaderboard path "./dir-link" is not a file.'],
        [["--seasons", "./missing.json"], '--seasons path "./missing.json" was not found.'],
        [["--seasons", "./broken-link.json"], '--seasons path "./broken-link.json" was not found.'],
        [["--leaderboard", "./missing.json"], '--leaderboard path "./missing.json" was not found.'],
        [["--leaderboard", "./regular.json/child.json"], '--leaderboard path "./regular.json/child.json" was not found.'],
        ...(process.platform === "win32"
          ? []
          : ([
              [["--seasons", "/dev/null"], '--seasons path "/dev/null" is not a file.'],
              [["--leaderboard", "/dev/null"], '--leaderboard path "/dev/null" is not a file.'],
            ] as const)),
      ];

      for (const [extra, expectedError] of cases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["season-table", "--season", "season-0", "--url", srv.baseUrl, ...extra, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string; readonly error: string };
        expect(payload).toEqual({
          ok: false,
          command: "season-table",
          error: expectedError,
        });
        expect(payload.error.includes(scratch)).toBe(false);
        expect(payload.error.includes("EISDIR")).toBe(false);
        expect(payload.error.includes("ENOENT")).toBe(false);
      }

      if (process.platform !== "win32") {
        for (const [flag, relName] of [
          ["--seasons", "swapped-seasons.json"],
          ["--leaderboard", "swapped-leaderboard.json"],
        ] as const) {
          const rec = createRecorder();
          const swapped = await runSwappedFifoCase(scratch, relName, () =>
            runCli({
              argv: ["season-table", "--season", "season-0", "--url", srv.baseUrl, flag, `./${relName}`, "--json"],
              commands,
              rootDir: scratch,
              cwd: scratch,
              io: rec.io,
            }),
          );
          expect(swapped.blockedOnOpen).toBe(false);
          expect(swapped.code).toBe(2);
          expect(JSON.parse(rec.out()) as unknown).toEqual({
            ok: false,
            command: "season-table",
            error: `${flag} path "./${relName}" is not a file.`,
          });
        }
      }
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("treasury-report refuses directories, non-regular files, and missing paths on --registry with exit code 2 without leaking host paths", async () => {
    const { routes } = buildMinimalTreasuryFixtures();
    const srv = await startCountingServer(routes);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-treasury-"));
    try {
      const subDir = path.join(scratch, "sub-dir");
      fs.mkdirSync(subDir);
      fs.symlinkSync(subDir, path.join(scratch, "dir-link"));
      fs.symlinkSync(path.join(scratch, "does-not-exist.json"), path.join(scratch, "broken-link.json"));
      fs.writeFileSync(path.join(scratch, "regular.json"), "{}");

      const cases: readonly (readonly [string, string])[] = [
        ["./sub-dir", '--registry path "./sub-dir" is not a file.'],
        ["./dir-link", '--registry path "./dir-link" is not a file.'],
        ["./missing.json", '--registry path "./missing.json" was not found.'],
        ["./broken-link.json", '--registry path "./broken-link.json" was not found.'],
        ["./regular.json/child.json", '--registry path "./regular.json/child.json" was not found.'],
        ...(process.platform === "win32" ? [] : ([["/dev/null", '--registry path "/dev/null" is not a file.']] as const)),
      ];

      for (const [registryArg, expectedError] of cases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "--registry", registryArg, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string; readonly error: string };
        expect(payload).toEqual({
          ok: false,
          command: "treasury-report",
          error: expectedError,
        });
        expect(payload.error.includes(scratch)).toBe(false);
        expect(payload.error.includes("EISDIR")).toBe(false);
        expect(payload.error.includes("ENOENT")).toBe(false);
      }

      if (process.platform !== "win32") {
        const rec = createRecorder();
        const swapped = await runSwappedFifoCase(scratch, "swapped-registry.json", () =>
          runCli({
            argv: [
              "treasury-report",
              "--month",
              "2027-02",
              "--url",
              srv.baseUrl,
              "--registry",
              "./swapped-registry.json",
              "--json",
            ],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        );
        expect(swapped.blockedOnOpen).toBe(false);
        expect(swapped.code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "treasury-report",
          error: '--registry path "./swapped-registry.json" is not a file.',
        });
      }
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("preserves untrimmed trailing spaces in local --seasons, --leaderboard, and --registry paths", async () => {
    const seasonFixtures = buildMinimalSeasonFixtures();
    const treasuryFixtures = buildMinimalTreasuryFixtures();
    const srv = await startCountingServer({ ...seasonFixtures.routes, ...treasuryFixtures.routes });
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-trailing-space-"));
    try {
      fs.mkdirSync(path.join(scratch, "dir "));
      const dirRec = createRecorder();
      const dirCode = await runCli({
        argv: ["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "--registry", "dir ", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: dirRec.io,
      });
      expect(dirCode).toBe(2);
      expect(JSON.parse(dirRec.out()) as unknown).toEqual({
        ok: false,
        command: "treasury-report",
        error: '--registry path "dir " is not a file.',
      });
      expect(srv.requests()).toBe(0);

      fs.writeFileSync(path.join(scratch, "seasons.json"), "{ invalid-without-space");
      fs.writeFileSync(path.join(scratch, "seasons.json "), JSON.stringify(seasonFixtures.seasonsFile));
      fs.writeFileSync(path.join(scratch, "leaderboard.json"), "{ invalid-without-space");
      fs.writeFileSync(path.join(scratch, "leaderboard.json "), JSON.stringify(seasonFixtures.leaderboardFile));
      fs.writeFileSync(path.join(scratch, "treasury-pools.json"), "{ invalid-without-space");
      fs.writeFileSync(path.join(scratch, "treasury-pools.json "), JSON.stringify(treasuryFixtures.registryFile));

      const seasonRec = createRecorder();
      const seasonCode = await runCli({
        argv: [
          "season-table",
          "--season",
          "season-0",
          "--url",
          srv.baseUrl,
          "--seasons",
          "seasons.json ",
          "--leaderboard",
          "leaderboard.json ",
          "--json",
        ],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: seasonRec.io,
      });
      expect(seasonCode).toBe(0);
      expect((JSON.parse(seasonRec.out()) as { readonly ok: boolean }).ok).toBe(true);

      const treasuryRec = createRecorder();
      const treasuryCode = await runCli({
        argv: ["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "--registry", "treasury-pools.json ", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: treasuryRec.io,
      });
      expect(treasuryCode).toBe(0);
      expect((JSON.parse(treasuryRec.out()) as { readonly ok: boolean }).ok).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("refuses trailing-separator and dot-segment local file paths with exit code 2 without hitting the network", async () => {
    const seasonFixtures = buildMinimalSeasonFixtures();
    const treasuryFixtures = buildMinimalTreasuryFixtures();
    const srv = await startCountingServer({ ...seasonFixtures.routes, ...treasuryFixtures.routes });
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-trailing-slash-"));
    try {
      const seasonsPath = path.join(scratch, "seasons.json");
      const leaderboardPath = path.join(scratch, "leaderboard.json");
      const registryPath = path.join(scratch, "treasury-pools.json");
      fs.writeFileSync(seasonsPath, JSON.stringify(seasonFixtures.seasonsFile));
      fs.writeFileSync(leaderboardPath, JSON.stringify(seasonFixtures.leaderboardFile));
      fs.writeFileSync(registryPath, JSON.stringify(treasuryFixtures.registryFile));
      fs.symlinkSync(seasonsPath, path.join(scratch, "seasons-link.json"));
      fs.mkdirSync(path.join(scratch, "sub-dir"));

      const seasonBadCases: readonly (readonly [string, string, string])[] = [
        ["--seasons", "seasons.json/", '--seasons path "seasons.json/" was not found.'],
        ["--seasons", "./seasons.json/", '--seasons path "./seasons.json/" was not found.'],
        ["--seasons", "seasons.json//", '--seasons path "seasons.json//" was not found.'],
        ["--seasons", `${seasonsPath}/`, `--seasons path "${seasonsPath}/" was not found.`],
        ["--seasons", "seasons.json/.", '--seasons path "seasons.json/." was not found.'],
        ["--seasons", "seasons.json/../seasons.json", '--seasons path "seasons.json/../seasons.json" was not found.'],
        ["--seasons", "seasons-link.json/", '--seasons path "seasons-link.json/" was not found.'],
        ["--seasons", "./sub-dir/", '--seasons path "./sub-dir/" is not a file.'],
        ["--leaderboard", "leaderboard.json/", '--leaderboard path "leaderboard.json/" was not found.'],
        ["--leaderboard", "./leaderboard.json/", '--leaderboard path "./leaderboard.json/" was not found.'],
        ["--leaderboard", `${leaderboardPath}/`, `--leaderboard path "${leaderboardPath}/" was not found.`],
        ["--leaderboard", "leaderboard.json/.", '--leaderboard path "leaderboard.json/." was not found.'],
      ];

      for (const [flag, badPath, expectedError] of seasonBadCases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["season-table", "--season", "season-0", "--url", srv.baseUrl, flag, badPath, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "season-table",
          error: expectedError,
        });
      }

      const registryBadCases: readonly (readonly [string, string])[] = [
        ["treasury-pools.json/", '--registry path "treasury-pools.json/" was not found.'],
        ["./treasury-pools.json/", '--registry path "./treasury-pools.json/" was not found.'],
        [`${registryPath}/`, `--registry path "${registryPath}/" was not found.`],
        ["treasury-pools.json/.", '--registry path "treasury-pools.json/." was not found.'],
        ["treasury-pools.json/../treasury-pools.json", '--registry path "treasury-pools.json/../treasury-pools.json" was not found.'],
        ["./sub-dir/", '--registry path "./sub-dir/" is not a file.'],
      ];

      for (const [badPath, expectedError] of registryBadCases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["treasury-report", "--month", "2027-02", "--url", srv.baseUrl, "--registry", badPath, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "treasury-report",
          error: expectedError,
        });
      }

      expect(srv.requests()).toBe(0);

      const linkRec = createRecorder();
      const linkCode = await runCli({
        argv: [
          "season-table",
          "--season",
          "season-0",
          "--url",
          srv.baseUrl,
          "--seasons",
          "./seasons-link.json",
          "--leaderboard",
          leaderboardPath,
          "--json",
        ],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: linkRec.io,
      });
      expect(linkCode).toBe(0);
      expect((JSON.parse(linkRec.out()) as { readonly ok: boolean }).ok).toBe(true);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("verify-live refuses directories, non-regular files, and missing paths on --manifest with exit code 2 without leaking host paths", async () => {
    const srv = await startCountingServer(verifyLiveRoutes);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-verify-live-"));
    try {
      const subDir = path.join(scratch, "sub-dir");
      fs.mkdirSync(subDir);
      fs.symlinkSync(subDir, path.join(scratch, "dir-link"));
      fs.symlinkSync(path.join(scratch, "does-not-exist.json"), path.join(scratch, "broken-link.json"));
      fs.writeFileSync(path.join(scratch, "regular.json"), "{}");
      if (process.platform !== "win32") execFileSync("mkfifo", [path.join(scratch, "manifest.fifo")]);

      const cases: readonly (readonly [string, string])[] = [
        ["./sub-dir", '--manifest path "./sub-dir" is not a file.'],
        ["./dir-link", '--manifest path "./dir-link" is not a file.'],
        ["./missing.json", '--manifest path "./missing.json" was not found.'],
        ["./broken-link.json", '--manifest path "./broken-link.json" was not found.'],
        ["./regular.json/child.json", '--manifest path "./regular.json/child.json" was not found.'],
        ...(process.platform === "win32"
          ? []
          : ([
              ["/dev/null", '--manifest path "/dev/null" is not a file.'],
              ["./manifest.fifo", '--manifest path "./manifest.fifo" is not a file.'],
            ] as const)),
      ];

      for (const [manifestArg, expectedError] of cases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["verify-live", "--url", srv.baseUrl, "--manifest", manifestArg, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        const payload = JSON.parse(rec.out()) as { readonly ok: boolean; readonly command: string; readonly error: string };
        expect(payload).toEqual({
          ok: false,
          command: "verify-live",
          error: expectedError,
        });
        expect(payload.error.includes(scratch)).toBe(false);
      }

      if (process.platform !== "win32") {
        const rec = createRecorder();
        const swapped = await runSwappedFifoCase(scratch, "swapped-manifest.json", () =>
          runCli({
            argv: ["verify-live", "--url", srv.baseUrl, "--manifest", "./swapped-manifest.json", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        );
        expect(swapped.blockedOnOpen).toBe(false);
        expect(swapped.code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "verify-live",
          error: '--manifest path "./swapped-manifest.json" is not a file.',
        });
      }
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("verify-live records the sha256 of a manifest's raw bytes, invalid UTF-8 included", async () => {
    const srv = await startCountingServer(verifyLiveRoutes);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-verify-live-manifest-"));
    try {
      const manifests = [
        ["manifest.json", Buffer.from('﻿{"schemaVersion":"1","id":"x"}\r\n', "utf8")],
        ["invalid-utf8.json", Buffer.from([0x7b, 0x22, 0x69, 0x64, 0x22, 0x3a, 0x22, 0xff, 0xfe, 0xc3, 0x28, 0x22, 0x7d, 0x0a])],
      ] as const;
      for (const [name, bytes] of manifests) {
        fs.writeFileSync(path.join(scratch, name), bytes);
        const rec = createRecorder();
        const code = await runCli({
          argv: ["verify-live", "--url", srv.baseUrl, "--manifest", `./${name}`, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(0);
        const payload = JSON.parse(rec.out()) as {
          readonly ok: boolean;
          readonly data: { readonly manifestSha256: string; readonly siteReceipt: { readonly assetHash?: string } };
        };
        expect(payload.ok).toBe(true);
        expect(payload.data.manifestSha256).toBe(sha256Hex(bytes));
        expect(payload.data.siteReceipt.assetHash).toBe(sha256Hex(bytes));
      }
      expect(sha256Hex(manifests[1][1])).not.toBe(sha256Hex(manifests[1][1].toString("utf8")));
      expect(srv.requests()).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });
});
