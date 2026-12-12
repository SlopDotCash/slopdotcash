import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { defaultDeviceOps, runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly appRealPath: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-host-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), JSON.stringify({ name: "probe-root" }));
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return {
    rootDir,
    appRealPath: fs.realpathSync(appDir),
    cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }),
  };
}

function makeCtx(rootDir: string): CliContext {
  return {
    rootDir,
    cwd: rootDir,
    json: true,
    io: { writeOut: () => undefined, writeErr: () => undefined },
  };
}

function makeOps(overrides: Partial<DeviceOps> = {}): DeviceOps {
  return {
    platform: "linux",
    lanAddresses: () => ["192.168.1.42", "10.0.0.5"],
    probeAppDir: () => Promise.resolve(undefined),
    listAndroidDevices: () => [],
    adbReverse: () => ({ ok: true }),
    openAndroidUrl: () => ({ ok: true }),
    openIosUrl: () => ({ ok: true }),
    startServer: ({ port }) => Promise.resolve({ ok: true, port }),
    ...overrides,
  };
}

describe("device host binding, loopback classification, and IPv6 probeAppDir", () => {
  test("defaultDeviceOps.probeAppDir probes a live IPv6 [::1] server without ENOTFOUND on bracketed hostnames", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/__vibestack/app-dir") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("/workspace/apps/app\n");
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const listened = await new Promise<boolean>((resolve) => {
      server.once("error", () => resolve(false));
      server.listen(0, "::1", () => resolve(true));
    });
    if (!listened) return;
    try {
      const address = server.address();
      if (address === null || typeof address === "string") throw new Error("expected tcp address");
      const probed = await defaultDeviceOps.probeAppDir(`http://[::1]:${String(address.port)}/`);
      expect(probed).toBe("/workspace/apps/app");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("treats ::1, [::1], expanded IPv6 loopback, dotted IPv4-mapped IPv6 loopback, 127.x, and case-insensitive localhost as loopback and unbrackets Vite bind host", async () => {
    const ws = makeWorkspace();
    try {
      const ctx = makeCtx(ws.rootDir);
      const probedUrls: string[] = [];
      const startedHosts: string[] = [];

      for (const rawHost of ["::1", "[::1]", "0:0:0:0:0:0:0:1", "::ffff:127.0.0.1", "[::ffff:127.0.0.1]"]) {
        probedUrls.length = 0;
        startedHosts.length = 0;
        const result = await runDeviceWith(
          {
            flags: {
              app: undefined,
              host: rawHost,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": false,
            },
          },
          ctx,
          makeOps({
            probeAppDir: (url) => {
              probedUrls.push(url);
              return Promise.resolve(undefined);
            },
            startServer: ({ host, port }) => {
              startedHosts.push(host);
              return Promise.resolve({ ok: true, port });
            },
          }),
        );
        expect(result.ok).toBe(true);
        expect(startedHosts).toEqual([rawHost.replace(/^\[|\]$/gu, "")]);
        const expectedUrl = `http://[${rawHost.replace(/^\[|\]$/gu, "")}]:5173/`;
        expect(probedUrls).toEqual([expectedUrl]);
        expect(result.data).toMatchObject({
          host: rawHost.replace(/^\[|\]$/gu, ""),
          localUrl: expectedUrl,
          networkUrls: [],
          reused: false,
        });
        expect(result.data).not.toHaveProperty("exposureWarning");
      }

      for (const loopbackHost of ["LOCALHOST", "127.0.0.2"]) {
        const result = await runDeviceWith(
          {
            flags: {
              app: undefined,
              host: loopbackHost,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": true,
            },
          },
          ctx,
          makeOps(),
        );
        expect(result.ok).toBe(true);
        expect(result.data).toMatchObject({
          networkUrls: [],
        });
        expect(result.data).not.toHaveProperty("exposureWarning");
      }
    } finally {
      ws.cleanup();
    }
  });

  test("probes and reports only the bound address when an explicit non-wildcard host is requested, and rejects malformed IPv6 literals", async () => {
    const ws = makeWorkspace();
    try {
      const ctx = makeCtx(ws.rootDir);
      const probedUrls: string[] = [];
      const explicit = await runDeviceWith(
        {
          flags: {
            app: undefined,
            host: "192.168.1.42",
            port: "5173",
            https: false,
            ios: false,
            android: false,
            target: undefined,
            "dry-run": false,
          },
        },
        ctx,
        makeOps({
          probeAppDir: (url) => {
            probedUrls.push(url);
            return Promise.resolve(ws.appRealPath);
          },
        }),
      );
      expect(explicit.ok).toBe(true);
      expect(probedUrls).toEqual(["http://192.168.1.42:5173/"]);
      expect(explicit.data).toMatchObject({
        host: "192.168.1.42",
        localUrl: "http://192.168.1.42:5173/",
        networkUrls: ["http://192.168.1.42:5173/"],
        reused: true,
      });

      for (const badHost of [":::", "[:::]", "[::1", "::1]", "::ffff:999.0.0.1", "[127.0.0.1]", ".1", "1..2"]) {
        const bad = await runDeviceWith(
          {
            flags: {
              app: undefined,
              host: badHost,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": true,
            },
          },
          ctx,
          makeOps(),
        );
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.exitCode).toBe(2);
      }
    } finally {
      ws.cleanup();
    }
  });

  test("defaultDeviceOps.probeAppDir reads the root from a JSON app-dir answer and refuses malformed JSON", async () => {
    let body = JSON.stringify({ root: "/workspace/apps/app", name: "app", lang: "python" });
    const server = http.createServer((req, res) => {
      if (req.url === "/__vibestack/app-dir") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(body);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const listened = await new Promise<boolean>((resolve) => {
      server.once("error", () => resolve(false));
      server.listen(0, "127.0.0.1", () => resolve(true));
    });
    if (!listened) return;
    try {
      const address = server.address();
      if (address === null || typeof address === "string") throw new Error("expected tcp address");
      const url = `http://127.0.0.1:${String(address.port)}/`;
      expect(await defaultDeviceOps.probeAppDir(url)).toBe("/workspace/apps/app");
      body = "{not json";
      expect(await defaultDeviceOps.probeAppDir(url)).toBeUndefined();
      body = JSON.stringify({ name: "missing-root" });
      expect(await defaultDeviceOps.probeAppDir(url)).toBeUndefined();
      body = JSON.stringify({ root: "  /workspace/apps/app  " });
      expect(await defaultDeviceOps.probeAppDir(url)).toBe("/workspace/apps/app");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("reuses a running server whose app-dir answer names the app through a symlink", async () => {
    const ws = makeWorkspace();
    try {
      const link = path.join(ws.rootDir, "app-link");
      fs.symlinkSync(path.join(ws.rootDir, "apps", "app"), link);
      let starts = 0;
      const result = await runDeviceWith(
        {
          flags: {
            app: undefined,
            host: "127.0.0.1",
            port: "5173",
            https: false,
            ios: false,
            android: false,
            target: undefined,
            "dry-run": false,
          },
        },
        makeCtx(ws.rootDir),
        makeOps({
          probeAppDir: () => Promise.resolve(link),
          startServer: ({ port }) => {
            starts += 1;
            return Promise.resolve({ ok: true, port });
          },
        }),
      );
      expect(result.ok).toBe(true);
      expect(starts).toBe(0);
      expect(result.data).toMatchObject({ reused: true });
    } finally {
      ws.cleanup();
    }
  });
});
