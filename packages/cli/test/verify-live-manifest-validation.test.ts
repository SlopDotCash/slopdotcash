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

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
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

async function startVerifyServer(): Promise<{
  readonly baseUrl: string;
  readonly requests: () => number;
  readonly close: () => Promise<void>;
}> {
  let count = 0;
  const server: Server = createServer((req, res) => {
    count += 1;
    const [pathname = ""] = (req.url ?? "").split("?");
    if (pathname === "/api/v1/project-session") {
      res.writeHead(200, {
        "content-type": "application/json",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ session: null }));
      return;
    }
    if (pathname === "/" || pathname === "/SKILL.md" || pathname === "/.well-known/agent-skills/index.json") {
      res.writeHead(200, { "content-type": "text/plain", "x-content-type-options": "nosniff" });
      res.end("ok");
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end("null");
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    baseUrl,
    requests: () => count,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe("verify-live --manifest local file validation", () => {
  test("verify-live refuses directories, non-regular files, and missing paths on --manifest with exit code 2 before hitting the network", async () => {
    const srv = await startVerifyServer();
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-verify-live-"));
    try {
      const subDir = path.join(scratch, "sub-dir");
      fs.mkdirSync(subDir);
      fs.symlinkSync(subDir, path.join(scratch, "dir-link"));
      fs.symlinkSync(path.join(scratch, "does-not-exist.json"), path.join(scratch, "broken-link.json"));
      fs.writeFileSync(path.join(scratch, "regular.json"), "{}");

      const cases: readonly (readonly [readonly string[], string])[] = [
        [["--manifest", "./sub-dir"], '--manifest path "./sub-dir" is not a file.'],
        [["--manifest", "./dir-link"], '--manifest path "./dir-link" is not a file.'],
        [["--manifest", "./missing.json"], '--manifest path "./missing.json" was not found.'],
        [["--manifest", "./broken-link.json"], '--manifest path "./broken-link.json" was not found.'],
        [["--manifest", "./regular.json/child.json"], '--manifest path "./regular.json/child.json" was not found.'],
        ...(process.platform === "win32"
          ? []
          : ([[["--manifest", "/dev/null"], '--manifest path "/dev/null" is not a file.']] as const)),
      ];

      for (const [extra, expectedError] of cases) {
        const rec = createRecorder();
        const code = await runCli({
          argv: ["verify-live", "--url", srv.baseUrl, ...extra, "--json"],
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
        expect(payload.error.includes("EISDIR")).toBe(false);
        expect(payload.error.includes("ENOENT")).toBe(false);
      }
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("verify-live refuses a FIFO passed as --manifest without blocking on open", async () => {
    if (process.platform === "win32") return;
    const srv = await startVerifyServer();
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-verify-live-fifo-"));
    try {
      execFileSync("mkfifo", [path.join(scratch, "manifest.fifo")]);
      const rec = createRecorder();
      const code = await runCli({
        argv: ["verify-live", "--url", srv.baseUrl, "--manifest", "./manifest.fifo", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      });
      expect(code).toBe(2);
      expect(JSON.parse(rec.out()) as unknown).toEqual({
        ok: false,
        command: "verify-live",
        error: '--manifest path "./manifest.fifo" is not a file.',
      });
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("verify-live refuses a manifest swapped for a FIFO between stat and open", async () => {
    if (process.platform === "win32") return;
    const srv = await startVerifyServer();
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-verify-live-swap-"));
    try {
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
      expect(srv.requests()).toBe(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });

  test("verify-live hashes a regular manifest file byte-for-byte and verifies the deployment", async () => {
    const srv = await startVerifyServer();
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-secret-host-verify-live-ok-"));
    try {
      const manifestPath = path.join(scratch, "manifest.json");
      const manifestText = '{"schemaVersion":"1","id":"x"}\n';
      fs.writeFileSync(manifestPath, manifestText);
      const rec = createRecorder();
      const code = await runCli({
        argv: ["verify-live", "--url", srv.baseUrl, "--manifest", "./manifest.json", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      });
      expect(code).toBe(0);
      const payload = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly manifestSha256: string };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.manifestSha256).toBe(sha256Hex(fs.readFileSync(manifestPath)));
      expect(srv.requests()).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await srv.close();
    }
  });
});
