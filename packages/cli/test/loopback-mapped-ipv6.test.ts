import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";
import { commands, runCli, type CliIo } from "../src/index.ts";
import type { CliContext } from "../src/runner.ts";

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

describe("IPv4-mapped IPv6 loopback classification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("device reports ::ffff:7f and ::ffff:7f00 as network hosts, not loopback", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-loopback-"));
    try {
      fs.mkdirSync(path.join(scratch, "apps", "app"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ name: "probe-root" }));
      fs.writeFileSync(path.join(scratch, "apps", "app", "package.json"), JSON.stringify({ name: "@repo/app" }));
      const ctx: CliContext = {
        rootDir: scratch,
        cwd: scratch,
        json: true,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      };
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => Promise.resolve(undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      };
      for (const host of ["::ffff:7f", "::ffff:7f00"]) {
        const result = await runDeviceWith(
          {
            flags: {
              app: undefined,
              host,
              port: "5173",
              https: false,
              ios: false,
              android: false,
              target: undefined,
              "dry-run": true,
            },
          },
          ctx,
          ops,
        );
        expect(result.ok).toBe(true);
        expect(result.data).toMatchObject({
          networkUrls: [`http://[${host}]:5173/`],
        });
        expect(result.data).toHaveProperty("exposureWarning");
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("usd-invoice refuses http://[::ffff:7f] and http://[::ffff:7f00] before transmitting the cookie", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    for (const url of ["http://[::ffff:7f]", "http://[::ffff:7f00]"]) {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["usd-invoice", "list", "--url", url, "--cookie", "slop_session=probe", "--json"],
          commands,
          rootDir: os.tmpdir(),
          cwd: os.tmpdir(),
          io: rec.io,
        }),
      ).toBe(2);
      expect(rec.out()).toContain("allowed only for loopback");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
