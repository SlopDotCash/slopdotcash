import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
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

async function allocateFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

function cleanupTrackedPids(rootDir: string): void {
  const pidDir = path.join(rootDir, ".spec-cache", "emulate", "pids");
  if (!fs.existsSync(pidDir)) return;
  for (const entry of fs.readdirSync(pidDir)) {
    if (!entry.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(pidDir, entry), "utf8")) as { readonly pid?: unknown };
      if (typeof parsed.pid === "number" && Number.isInteger(parsed.pid) && parsed.pid > 0) {
        process.kill(parsed.pid, "SIGKILL");
      }
    } catch {
      continue;
    }
  }
}

describe("emulate --timeout flag and lifecycle subcommands", () => {
  test("exposes start, stop, ps, and --timeout in emulate help output", async () => {
    const structured = createRecorder();
    expect(
      await runCli({
        argv: ["emulate", "--help", "--json"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: structured.io,
      }),
    ).toBe(0);
    const helpPayload = JSON.parse(structured.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly name: string;
        readonly usage: string;
        readonly flags: Readonly<Record<string, { readonly kind: string; readonly description: string }>>;
      };
    };
    expect(helpPayload.ok).toBe(true);
    expect(helpPayload.command).toBe("help");
    expect(helpPayload.data.usage).toBe("pnpm cli emulate <audit|status|capture|verify|start|stop|ps> [options] [--json] | pnpm cli emulate twins [site ...] [--run <name>] [--browse] [--tasks] [--json]");
    expect(helpPayload.data.flags.tasks).toEqual({
      kind: "boolean",
      description: "Show browser practice prompts and progress for this run",
    });
    expect(helpPayload.data.flags.timeout).toEqual({
      kind: "string",
      description: "Readiness or shutdown timeout in milliseconds for start or stop",
    });

    const human = createRecorder();
    expect(
      await runCli({
        argv: ["emulate", "--help"],
        commands,
        rootDir: process.cwd(),
        cwd: process.cwd(),
        io: human.io,
      }),
    ).toBe(0);
    expect(human.out()).toContain("<audit|status|capture|verify|start|stop|ps>");
    expect(human.out()).toContain("--timeout <value>");
    expect(human.out()).toContain("--browse");
    expect(human.out()).toContain("--tasks");
  });

  test('website checks refuse live API capture arguments in either direction (spec/governance.md, "Story: Complete the approved MVP with auditable evidence")', async () => {
    for (const [argv, message] of [
      [["emulate", "twins", "x", "--url", "https://example.invalid"], "--url is unavailable for website twins."],
      [["emulate", "twins", "x", "--run", "local", "--header", "x-test: private"], "--header is unavailable for website twins."],
      [["emulate", "capture", "--browse"], "--run and --browse require emulate twins."],
      [["emulate", "capture", "--tasks"], "--tasks requires emulate twins."],
      [["emulate", "twins", "gmail", "--tasks", "--url", "https://example.invalid"], "--url is unavailable for website twins."],
    ] as const) {
      const rec = createRecorder();
      expect(await runCli({ argv: [...argv, "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: rec.io })).toBe(2);
      const result: unknown = JSON.parse(rec.out());
      expect(result).toMatchObject({ ok: false, command: "emulate" });
      expect(result).toHaveProperty("error", expect.stringContaining(message));
      expect(rec.out()).not.toContain("private");
    }
  });

  test("rejects empty, whitespace, non-integer, and non-positive --timeout values with exit code 2", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-timeout-invalid-"));
    try {
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));

      for (const argv of [
        ["emulate", "start", "--timeout", "", "--json"],
        ["emulate", "start", "--timeout=", "--json"],
        ["emulate", "stop", "--timeout", "   ", "--json"],
        ["emulate", "stop", "--timeout", "\t", "--json"],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "emulate",
          error: "--timeout must not be empty.",
        });
      }

      const humanEmpty = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "start", "--timeout", ""],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: humanEmpty.io,
        }),
      ).toBe(2);
      expect(humanEmpty.err()).toBe("error: --timeout must not be empty.\n");
      expect(humanEmpty.out()).toBe("");

      for (const bad of ["0", "-5", "1.5", "1e3", "500ms", "abc", "9007199254740992"] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: ["emulate", "start", `--timeout=${bad}`, "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "emulate",
          error: `--timeout must be a positive integer (got ${bad})`,
        });
      }
    } finally {
      cleanupTrackedPids(scratch);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("forwards --timeout to emulate start and stop and enforces readiness timeout", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-timeout-run-"));
    try {
      const readyPort = await allocateFreePort();
      const unhealthyPort = await allocateFreePort();
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.mkdirSync(path.join(scratch, "emulators"), { recursive: true });

      const readyScript = path.join(scratch, "ready-emulator.mjs");
      fs.writeFileSync(
        readyScript,
        [
          'import http from "node:http";',
          "const port = Number(process.env.PORT);",
          "const server = http.createServer((_req, res) => { res.writeHead(200); res.end('ok'); });",
          'server.listen(port, "127.0.0.1");',
          'process.on("SIGTERM", () => { server.close(() => process.exit(0)); });',
        ].join("\n"),
        "utf8",
      );

      const unhealthyScript = path.join(scratch, "unhealthy-emulator.mjs");
      fs.writeFileSync(
        unhealthyScript,
        [
          'import http from "node:http";',
          "const port = Number(process.env.PORT);",
          "const server = http.createServer((_req, res) => { res.writeHead(503); res.end('starting'); });",
          'server.listen(port, "127.0.0.1");',
          'process.on("SIGTERM", () => { server.close(() => process.exit(0)); });',
        ].join("\n"),
        "utf8",
      );

      const slowHealthPort = await allocateFreePort();
      const slowHealthScript = path.join(scratch, "slow-health-emulator.mjs");
      fs.writeFileSync(
        slowHealthScript,
        [
          'import http from "node:http";',
          "const port = Number(process.env.PORT);",
          "const server = http.createServer((_req, res) => { setTimeout(() => { res.writeHead(200); res.end('ok'); }, 250); });",
          'server.listen(port, "127.0.0.1");',
          'process.on("SIGTERM", () => { server.close(() => process.exit(0)); });',
        ].join("\n"),
        "utf8",
      );

      fs.writeFileSync(
        path.join(scratch, "emulators", "manifest.json"),
        JSON.stringify(
          {
            version: 1,
            entries: [
              {
                service: "ready-api",
                kind: "http",
                provider: "vibestack-custom",
                baseUrlEnv: "READY_API_BASE_URL",
                files: [],
                status: "unverified",
                contractHash: "",
                startCommand: `${JSON.stringify(process.execPath)} ${JSON.stringify(readyScript)}`,
                port: readyPort,
                healthPath: "/health",
              },
              {
                service: "unhealthy-api",
                kind: "http",
                provider: "vibestack-custom",
                baseUrlEnv: "UNHEALTHY_API_BASE_URL",
                files: [],
                status: "unverified",
                contractHash: "",
                startCommand: `${JSON.stringify(process.execPath)} ${JSON.stringify(unhealthyScript)}`,
                port: unhealthyPort,
                healthPath: "/health",
              },
              {
                service: "slow-health-api",
                kind: "http",
                provider: "vibestack-custom",
                baseUrlEnv: "SLOW_HEALTH_API_BASE_URL",
                files: [],
                status: "unverified",
                contractHash: "",
                startCommand: `${JSON.stringify(process.execPath)} ${JSON.stringify(slowHealthScript)}`,
                port: slowHealthPort,
                healthPath: "/health",
              },
            ],
          },
          null,
          2,
        ),
        "utf8",
      );

      const boundaryTimedOut = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "start", "--service", "ready-api", "--timeout", "1", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: boundaryTimedOut.io,
        }),
      ).toBe(1);
      const boundaryTimedOutPayload = JSON.parse(boundaryTimedOut.out()) as {
        readonly ok: boolean;
        readonly command: string;
        readonly error: string;
      };
      expect(boundaryTimedOutPayload.ok).toBe(false);
      expect(boundaryTimedOutPayload.command).toBe("emulate");
      expect(boundaryTimedOutPayload.error).toContain('Timed out after 1ms waiting for emulator "ready-api"');

      const slowProbeTimedOut = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "start", "--service", "slow-health-api", "--timeout", "120", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: slowProbeTimedOut.io,
        }),
      ).toBe(1);
      const slowProbePayload = JSON.parse(slowProbeTimedOut.out()) as {
        readonly ok: boolean;
        readonly command: string;
        readonly error: string;
      };
      expect(slowProbePayload.ok).toBe(false);
      expect(slowProbePayload.error).toContain('Timed out after 120ms waiting for emulator "slow-health-api"');

      const started = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "start", "--service", "ready-api", "--timeout", "4000", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: started.io,
        }),
      ).toBe(0);
      const startedPayload = JSON.parse(started.out()) as {
        readonly ok: boolean;
        readonly command: string;
        readonly data: {
          readonly ok: boolean;
          readonly started: readonly { readonly service: string; readonly running: boolean; readonly healthy: boolean }[];
        };
      };
      expect(startedPayload.ok).toBe(true);
      expect(startedPayload.command).toBe("emulate");
      expect(startedPayload.data.started).toMatchObject([{ service: "ready-api", running: true, healthy: true }]);

      const listed = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "ps", "--service", "ready-api", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: listed.io,
        }),
      ).toBe(0);
      const listedPayload = JSON.parse(listed.out()) as {
        readonly ok: boolean;
        readonly data: { readonly total: number };
      };
      expect(listedPayload.ok).toBe(true);
      expect(listedPayload.data.total).toBe(1);

      const stopped = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "stop", "--service", "ready-api", "--timeout=2000", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: stopped.io,
        }),
      ).toBe(0);
      const stoppedPayload = JSON.parse(stopped.out()) as {
        readonly ok: boolean;
        readonly data: {
          readonly stopped: readonly { readonly service: string; readonly stopped: boolean; readonly wasRunning: boolean }[];
        };
      };
      expect(stoppedPayload.ok).toBe(true);
      expect(stoppedPayload.data.stopped).toMatchObject([{ service: "ready-api", stopped: true, wasRunning: true }]);

      const timedOut = createRecorder();
      expect(
        await runCli({
          argv: ["emulate", "start", "--service", "unhealthy-api", "--timeout", "250", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: timedOut.io,
        }),
      ).toBe(1);
      const timedOutPayload = JSON.parse(timedOut.out()) as {
        readonly ok: boolean;
        readonly command: string;
        readonly error: string;
      };
      expect(timedOutPayload.ok).toBe(false);
      expect(timedOutPayload.command).toBe("emulate");
      expect(timedOutPayload.error).toContain('Timed out after 250ms waiting for emulator "unhealthy-api"');
    } finally {
      cleanupTrackedPids(scratch);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
