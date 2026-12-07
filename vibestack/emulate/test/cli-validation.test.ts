import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runEmulateCommand } from "../cli.ts";
import { saveManifest } from "../registry.ts";
import { createEmulatorServer, type RunningEmulator, sendJson } from "../server.ts";

const tempDirs: string[] = [];
const runningServers: RunningEmulator<unknown>[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runCliAt(
  root: string,
  args: readonly string[],
  fetchImpl?: typeof fetch,
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await runEmulateCommand(args, root, {
    stdout: (chunk) => stdout.push(chunk),
    stderr: (chunk) => stderr.push(chunk),
    ...(fetchImpl ? { fetchImpl } : {}),
  });
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

afterEach(async () => {
  while (runningServers.length > 0) {
    const srv = runningServers.pop();
    if (srv) await srv.stop();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("emulate/cli input and target validation", () => {
  it("refuses unexpected positional arguments across audit, status, capture, and verify with exit 2 before I/O", async () => {
    const root = makeTempDir("vs-emu-pos-");
    let fetchCalls = 0;
    const trackingFetch: typeof fetch = () => {
      fetchCalls += 1;
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    };

    const cases: readonly (readonly string[])[] = [
      ["audit", "stripe", "--json"],
      ["status", "stripe", "--json"],
      ["capture", "--service", "stripe", "--url", "http://127.0.0.1:9/v1", "extra", "--json"],
      ["verify", "--service", "stripe", "--capture", "cap.json", "--emulator-url", "http://127.0.0.1:9", "extra", "--json"],
    ];

    for (const argv of cases) {
      const res = await runCliAt(root, argv, trackingFetch);
      expect(res.code, argv.join(" ")).toBe(2);
      const parsed = JSON.parse(res.stdout) as { ok: boolean; error: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toMatch(/unexpected positional/i);
    }
    expect(fetchCalls).toBe(0);
  });

  it("refuses extra, blank, or conflicting positional service arguments on start, stop, and ps with exit 2", async () => {
    const root = makeTempDir("vs-emu-svc-pos-");
    const cases: readonly (readonly string[])[] = [
      ["start", "svc1", "svc2", "--json"],
      ["stop", "svc1", "svc2", "--json"],
      ["ps", "svc1", "svc2", "--json"],
      ["start", "--service", "svc1", "svc2", "--json"],
      ["stop", "--service", "svc1", "svc2", "--json"],
      ["ps", "--service", "svc1", "svc2", "--json"],
      ["start", "   ", "--json"],
      ["stop", "", "--json"],
      ["ps", "   ", "--json"],
    ];

    for (const argv of cases) {
      const res = await runCliAt(root, argv);
      expect(res.code, argv.join(" ")).toBe(2);
      const parsed = JSON.parse(res.stdout) as { ok: boolean; error: string };
      expect(parsed.ok).toBe(false);
    }
  });

  it("rejects non-integer and trailing-garbage --timeout values on start and stop with exit 2", async () => {
    const root = makeTempDir("vs-emu-timeout-");
    for (const subcommand of ["start", "stop"] as const) {
      for (const badTimeout of ["500ms", "1.5", "10abc", "0", "-5", "   ", "999999999999999999999"]) {
        const res = await runCliAt(root, [subcommand, "--timeout", badTimeout, "--json"]);
        expect(res.code, `${subcommand} --timeout ${badTimeout}`).toBe(2);
        const parsed = JSON.parse(res.stdout) as { ok: boolean; error: string };
        expect(parsed.ok).toBe(false);
        expect(parsed.error).toMatch(/--timeout/);
      }
    }
  });

  it("refuses empty/whitespace flags and directory --manifest or --out before network calls without leaking host paths", async () => {
    const root = makeTempDir("vs-emu-paths-");
    fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
    let fetchCalls = 0;
    const trackingFetch: typeof fetch = () => {
      fetchCalls += 1;
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    };

    const blankCases: readonly (readonly string[])[] = [
      ["status", "--manifest", "", "--json"],
      ["audit", "--manifest", "   ", "--json"],
      ["capture", "--service", "   ", "--url", "http://127.0.0.1:9/v1", "--json"],
      ["capture", "--service", "stripe", "--url", "   ", "--json"],
      ["capture", "--service", "stripe", "--url", "http://127.0.0.1:9/v1", "--method", "  ", "--json"],
      ["capture", "--service", "stripe", "--url", "http://127.0.0.1:9/v1", "--out", "", "--json"],
      ["verify", "--service", "  ", "--capture", "a.json", "--emulator-url", "http://127.0.0.1:9", "--json"],
      ["verify", "--service", "stripe", "--capture", "   ", "--emulator-url", "http://127.0.0.1:9", "--json"],
      ["verify", "--service", "stripe", "--capture", "a.json", "--emulator-url", "  ", "--json"],
      ["verify", "--service", "stripe", "--capture", "a.json", "--emulator-url", "http://127.0.0.1:9", "--path", "  ", "--json"],
      ["start", "--service", "  ", "--json"],
    ];

    for (const argv of blankCases) {
      const res = await runCliAt(root, argv, trackingFetch);
      expect(res.code, argv.join(" ")).toBe(2);
      const parsed = JSON.parse(res.stdout) as { ok: boolean; error: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).not.toContain("EISDIR");
      expect(parsed.error).not.toContain(root);
    }

    const dirCases: readonly (readonly string[])[] = [
      ["status", "--manifest", "emulators", "--json"],
      ["audit", "--manifest", "emulators", "--json"],
      ["start", "--manifest", "emulators", "--json"],
      ["verify", "--service", "stripe", "--capture", "emulators", "--emulator-url", "http://127.0.0.1:9", "--manifest", "emulators", "--json"],
      ["capture", "--service", "stripe", "--url", "http://127.0.0.1:9/v1", "--out", "emulators", "--json"],
    ];

    for (const argv of dirCases) {
      const res = await runCliAt(root, argv, trackingFetch);
      expect(res.code, argv.join(" ")).toBe(2);
      const parsed = JSON.parse(res.stdout) as { ok: boolean; error: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toMatch(/not a file/i);
      expect(parsed.error).not.toContain("EISDIR");
      expect(parsed.error).not.toContain(root);
    }

    expect(fetchCalls).toBe(0);
    expect(fs.readdirSync(root).filter((entry) => entry.includes(".tmp-"))).toEqual([]);
    expect(fs.readdirSync(path.join(root, "emulators"))).toEqual([]);
  });

  it("preserves trailing spaces in valid --manifest, --out, and --capture paths even when a sibling without space exists", async () => {
    const root = makeTempDir("vs-emu-trailing-space-");
    fs.mkdirSync(path.join(root, "dir"), { recursive: true });
    fs.mkdirSync(path.join(root, "dir "), { recursive: true });
    fs.writeFileSync(path.join(root, "dir", "manifest.json"), JSON.stringify({ version: 1, entries: [] }));
    fs.writeFileSync(path.join(root, "dir ", "svc.ts"), "export const ok = true;\n");
    saveManifest(
      root,
      {
        version: 1,
        entries: [
          {
            service: "spaced",
            kind: "http",
            provider: "vibestack-custom",
            baseUrlEnv: "SPACED_BASE_URL",
            files: ["dir /svc.ts"],
            status: "unverified",
            contractHash: "",
          },
        ],
      },
      "dir /manifest.json",
    );

    const statusRes = await runCliAt(root, ["status", "--manifest", "dir /manifest.json", "--json"]);
    expect(statusRes.code).toBe(0);
    const statusJson = JSON.parse(statusRes.stdout) as { entries: Array<{ service: string }> };
    expect(statusJson.entries.map((e) => e.service)).toEqual(["spaced"]);

    const srv = await createEmulatorServer<Record<string, never>>({
      createInitial: () => ({}),
      onRequest: (_req, res) => {
        sendJson(res, 200, { ok: true });
      },
    });
    runningServers.push(srv);

    const capRes = await runCliAt(root, [
      "capture",
      "--service",
      "spaced",
      "--url",
      `${srv.origin}/v1/ping`,
      "--out",
      "dir /cap.json ",
      "--json",
    ]);
    expect(capRes.code).toBe(0);
    expect(fs.existsSync(path.join(root, "dir ", "cap.json "))).toBe(true);

    const verRes = await runCliAt(root, [
      "verify",
      "--service",
      "spaced",
      "--capture",
      "dir /cap.json ",
      "--emulator-url",
      srv.origin,
      "--manifest",
      "dir /manifest.json",
      "--json",
    ]);
    expect(verRes.code).toBe(0);
    const verJson = JSON.parse(verRes.stdout) as { ok: boolean; manifestEntry?: { status: string } };
    expect(verJson.ok).toBe(true);
    expect(verJson.manifestEntry?.status).toBe("verified");
  });

  it("preserves root query strings on --emulator-url in verify instead of falling back to captureUrl", async () => {
    const root = makeTempDir("vs-emu-root-query-");
    const seenPaths: string[] = [];
    const srv = await createEmulatorServer<Record<string, never>>({
      createInitial: () => ({}),
      onRequest: (req, res) => {
        seenPaths.push(`${req.url.pathname}${req.url.search}`);
        if (req.url.pathname === "/" && req.url.search === "?api-version=2026") {
          sendJson(res, 200, { version: "2026" });
          return;
        }
        if (req.url.pathname === "/v1/original") {
          sendJson(res, 200, { version: "2026" });
          return;
        }
        sendJson(res, 404, { error: "wrong_path" });
      },
    });
    runningServers.push(srv);

    const capRes = await runCliAt(root, [
      "capture",
      "--service",
      "rootq",
      "--url",
      `${srv.origin}/v1/original`,
      "--out",
      "emulators/captures/rootq.json",
      "--json",
    ]);
    expect(capRes.code).toBe(0);
    seenPaths.length = 0;

    const verRes = await runCliAt(root, [
      "verify",
      "--service",
      "rootq",
      "--capture",
      "emulators/captures/rootq.json",
      "--emulator-url",
      `${srv.origin}/?api-version=2026`,
      "--json",
    ]);
    expect(verRes.code).toBe(0);
    expect(seenPaths).toEqual(["/?api-version=2026"]);
    const verJson = JSON.parse(verRes.stdout) as { ok: boolean; emulatorUrl: string };
    expect(verJson.ok).toBe(true);
    expect(verJson.emulatorUrl).toBe(`${srv.origin}/?api-version=2026`);
  });

  it("uses the final manifest override and rejects blank effective final values", async () => {
    const root = makeTempDir("emulate-override-");
    saveManifest(root, { version: 1, entries: [] }, "fixture.json");
    saveManifest(root, { version: 1, entries: [] }, "spaced.json ");

    const res = await runCliAt(root, ["status", "--manifest=", "--manifest", "fixture.json", "--json"]);
    expect(res.code, "valid final manifest override").toBe(0);

    const spacedRes = await runCliAt(root, ["status", "--manifest=", "--manifest", "spaced.json ", "--json"]);
    expect(spacedRes.code, "valid final manifest override with trailing space").toBe(0);

    const blankFinal = await runCliAt(root, ["status", "--manifest", "fixture.json", "--manifest=", "--json"]);
    expect(blankFinal.code, "blank final manifest override").toBe(2);
    const parsed = JSON.parse(blankFinal.stdout) as { ok: boolean; error: string };
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toMatch(/--manifest must not be empty/);
  });
});
