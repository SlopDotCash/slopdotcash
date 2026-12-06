import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { createSkillRegistryEmulator } from "@repo/platform/testing/emulate/skillRegistry";
import { commands, defineCommand, runCli, type CliIo } from "../src/index.ts";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";

const templateRoot = path.resolve(import.meta.dirname, "../../..");
const mainPath = path.resolve(import.meta.dirname, "../src/main.ts");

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

function parseJson(raw: string): unknown {
  return JSON.parse(raw) as unknown;
}

describe("project CLI", () => {
  test("lists registered commands in human and JSON help output", async () => {
    const human = createRecorder();
    expect(await runCli({ argv: ["--help"], commands, rootDir: templateRoot, cwd: templateRoot, io: human.io })).toBe(0);
    expect(human.out()).toContain("Usage: pnpm cli <command> [options]");
    expect(human.out()).toContain("status");

    const structured = createRecorder();
    expect(await runCli({ argv: ["help", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: structured.io })).toBe(0);
    const helpPayload = parseJson(structured.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: { readonly commands: readonly { readonly name: string }[] };
    };
    expect(helpPayload.ok).toBe(true);
    expect(helpPayload.command).toBe("help");
    expect(helpPayload.data.commands.map((cmd) => cmd.name)).toEqual(["status", "deploy", "device", "verify-live", "publish-skill", "test-fingerprint", "treasury-report", "emulate", "qa"]);

    const single = createRecorder();
    expect(await runCli({ argv: ["status", "--help", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: single.io })).toBe(0);
    expect(parseJson(single.out())).toEqual({
      ok: true,
      command: "help",
      data: {
        name: "status",
        summary: "Inspect workspace packages, specs, and generated outputs",
        usage: "pnpm cli status [--package <name|path>] [--json]",
        flags: {
          package: {
            kind: "string",
            short: "p",
            description: "Filter to one workspace package by name or relative path",
          },
        },
      },
    });
  });

  test("status inspects workspace packages and specs and supports filtering", async () => {
    const all = createRecorder();
    expect(await runCli({ argv: ["status", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: all.io })).toBe(0);
    const parsed = parseJson(all.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly project: string;
        readonly specs: readonly string[];
        readonly packages: readonly { readonly name: string; readonly path: string }[];
      };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("status");
    expect(parsed.data.specs).toContain("spec/index.md");
    expect(parsed.data.packages.map((pkg) => pkg.name)).toEqual(expect.arrayContaining(["@repo/app", "@repo/backend", "@repo/cli", "@repo/design-system", "@repo/frontend", "@repo/ui"]));

    const filtered = createRecorder();
    expect(await runCli({ argv: ["status", "-p", "@repo/app", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: filtered.io })).toBe(0);
    const filteredParsed = parseJson(filtered.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly packages: readonly { readonly name: string; readonly path: string }[];
      };
    };
    expect(filteredParsed.ok).toBe(true);
    expect(filteredParsed.command).toBe("status");
    expect(filteredParsed.data.packages.map((pkg) => ({ name: pkg.name, path: pkg.path }))).toEqual([
      { name: "@repo/app", path: "apps/app" },
    ]);

    const missing = createRecorder();
    expect(await runCli({ argv: ["status", "--package", "@repo/missing", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: missing.io })).toBe(1);
    const missingParsed = parseJson(missing.out()) as { readonly ok: boolean; readonly command: string; readonly error: string };
    expect(missingParsed.ok).toBe(false);
    expect(missingParsed.command).toBe("status");
    expect(missingParsed.error).toContain("@repo/missing");
  });

  test("returns exit code 2 on unknown commands and unknown flags", async () => {
    const unknownCmd = createRecorder();
    expect(await runCli({ argv: ["nope"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownCmd.io })).toBe(2);
    expect(unknownCmd.err()).toContain('Unknown command "nope"');

    const unknownFlag = createRecorder();
    expect(await runCli({ argv: ["status", "--bogus", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownFlag.io })).toBe(2);
    expect(parseJson(unknownFlag.out())).toMatchObject({
      ok: false,
      command: "status",
    });

    const failing = defineCommand({
      name: "boom",
      summary: "Throws at runtime",
      run: () => {
        throw new Error("corrupt state");
      },
    });

    const textFailure = createRecorder();
    expect(await runCli({ argv: ["boom"], commands: [failing], rootDir: templateRoot, cwd: templateRoot, io: textFailure.io })).toBe(1);
    expect(textFailure.err()).toBe("error: corrupt state\n");

    const jsonFailure = createRecorder();
    expect(await runCli({ argv: ["boom", "--json"], commands: [failing], rootDir: templateRoot, cwd: templateRoot, io: jsonFailure.io })).toBe(1);
    expect(parseJson(jsonFailure.out())).toEqual({
      ok: false,
      command: "boom",
      error: "corrupt state",
    });
  });

  test("defineCommand parses typed flags and positionals for custom levers", async () => {
    const custom = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        upper: { kind: "boolean", short: "u", description: "Uppercase output" },
        prefix: { kind: "string", description: "Prefix text" },
      },
      run: ({ flags, positionals }) => {
        const joined = positionals.join(" ");
        const body = flags.upper ? joined.toUpperCase() : joined;
        const text = flags.prefix ? `${flags.prefix}:${body}` : body;
        return { ok: true, data: { text }, lines: [text] };
      },
    });

    const recorded = createRecorder();
    expect(await runCli({
      argv: ["echo", "-u", "--prefix", "ok", "hello", "world"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: recorded.io,
    })).toBe(0);
    expect(recorded.out()).toBe("ok:HELLO WORLD\n");

    const jsonAmbiguous = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix", "--json", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: jsonAmbiguous.io,
    })).toBe(2);
    expect(jsonAmbiguous.out()).toBe("");
    expect(jsonAmbiguous.err()).toContain("ambiguous");

    const helpAmbiguous = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix", "--help", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: helpAmbiguous.io,
    })).toBe(2);
    expect(helpAmbiguous.out()).toBe("");
    expect(helpAmbiguous.err()).toContain("ambiguous");

    const jsonLiteral = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix=--json", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: jsonLiteral.io,
    })).toBe(0);
    expect(jsonLiteral.out()).toBe("--json:hello\n");
  });

  test("test-fingerprint keys a package's tests by what they read, its declared testReads included", async () => {
    const fingerprint = async () => {
      const declared = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "packages/cli", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: declared.io })).toBe(0);
      return (parseJson(declared.out()) as { readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string } }).data;
    };
    const before = await fingerprint();
    expect({ ...before, fingerprint: /^[0-9a-f]{64}$/.test(before.fingerprint) }).toEqual({
      package: "packages/cli",
      fingerprint: true,
      receipt: "packages/cli/.cache/test-result-normal.json",
    });
    const read = path.join(templateRoot, "spec", "test-fingerprint-probe.qnt");
    fs.writeFileSync(read, "module probe {}\n");
    try {
      expect((await fingerprint()).fingerprint).not.toBe(before.fingerprint);
    } finally {
      fs.rmSync(read);
    }

    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "test-fingerprint-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: scratch });
      fs.mkdirSync(path.join(scratch, "pkg"));
      fs.writeFileSync(path.join(scratch, "pkg", "package.json"), JSON.stringify({ name: "pkg", testReads: ["../outside"] }));
      const refused = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "pkg", "--json"], commands, rootDir: scratch, cwd: scratch, io: refused.io })).toBe(1);
      expect(parseJson(refused.out())).toEqual({
        ok: false,
        command: "test-fingerprint",
        error: "pkg/package.json: testReads names no file or directory of the repository: ../outside.",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }

    const named = fs.mkdtempSync(path.join(templateRoot, ".tmp-test-fingerprint-"));
    const readsDir = fs.mkdtempSync(path.join(templateRoot, ".tmp-test-fingerprint-data-"));
    try {
      const pkg = path.relative(templateRoot, named);
      const readsRel = path.relative(templateRoot, readsDir);
      fs.writeFileSync(path.join(named, "package.json"), JSON.stringify({ name: "probe-pkg", testReads: [`${readsRel}/ignored.txt`, `${readsRel}/visible.txt`] }));
      fs.writeFileSync(path.join(readsDir, ".gitignore"), "ignored.txt\n");
      fs.writeFileSync(path.join(readsDir, "ignored.txt"), "ignored-v1\n");
      fs.writeFileSync(path.join(readsDir, "visible.txt"), "visible-v1\n");
      const fingerprintOf = async () => {
        const recorder = createRecorder();
        expect(await runCli({ argv: ["test-fingerprint", pkg, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io })).toBe(0);
        return (parseJson(recorder.out()) as { readonly data: { readonly fingerprint: string } }).data.fingerprint;
      };
      const first = await fingerprintOf();
      fs.writeFileSync(path.join(readsDir, "ignored.txt"), "ignored-v2\n");
      const second = await fingerprintOf();
      expect(second).not.toBe(first);
      fs.writeFileSync(path.join(readsDir, "visible.txt"), "visible-v2\n");
      expect(await fingerprintOf()).not.toBe(second);
    } finally {
      fs.rmSync(named, { recursive: true, force: true });
      fs.rmSync(readsDir, { recursive: true, force: true });
    }
  });

  test("executes directly on Node 26 via src/main.ts", () => {
    const stdout = execFileSync(process.execPath, [mainPath, "status", "--json"], {
      cwd: templateRoot,
      encoding: "utf8",
    });
    const parsed = parseJson(stdout) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly packages: readonly { readonly name: string }[];
      };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("status");
    expect(parsed.data.packages.map((pkg) => pkg.name)).toContain("@repo/cli");
  });

  test("deploy rejects incompatible flags and verify-live probes live endpoints with JSON receipts", async () => {
    const conflict = createRecorder();
    expect(
      await runCli({
        argv: ["deploy", "--dry-run", "--destroy", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: conflict.io,
      }),
    ).toBe(2);

    for (const argv of [
      ["deploy", "--verify", "--destroy", "--json"],
      ["deploy", "--verify", "--url", "https://example.invalid", "--destroy", "--json"],
      ["deploy", "--verify", "--dry-run", "--json"],
      ["deploy", "--verify", "--dry-run", "--url", "https://example.invalid", "--json"],
    ]) {
      const recorder = createRecorder();
      expect(
        await runCli({ argv, commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io }),
      ).toBe(2);
      expect(parseJson(recorder.out())).toMatchObject({
        ok: false,
        command: "deploy",
        error: "Cannot combine --verify with --dry-run or --destroy.",
      });
    }

    for (const [argv, message] of [
      [["deploy", "--url", "https://example.invalid", "--json"], "--url only takes effect with --verify."],
      [["deploy", "--destroy", "--url", "https://example.invalid", "--json"], "--url cannot be combined with --destroy or --dry-run."],
      [["deploy", "--dry-run", "--url", "https://example.invalid", "--json"], "--url cannot be combined with --destroy or --dry-run."],
      [["deploy", "--dry-run", "--url=", "--json"], "--url must not be empty."],
      [["deploy", "--verify", "--url=", "--json"], "--url must not be empty."],
      [["deploy", "--verify", "--url", "   ", "--json"], "--url must not be empty."],
    ] as const) {
      const recorder = createRecorder();
      expect(
        await runCli({ argv: [...argv], commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io }),
      ).toBe(2);
      expect(parseJson(recorder.out())).toEqual({
        ok: false,
        command: "deploy",
        error: message,
      });
    }

    const missingUrl = createRecorder();
    expect(
      await runCli({
        argv: ["verify-live", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: missingUrl.io,
      }),
    ).toBe(2);

    for (const [flag, message] of [
      ["--stage=", "--stage must not be empty."],
      ["--identity-url=", "--identity-url must not be empty."],
      ["--manifest=", "--manifest must not be empty."],
    ] as const) {
      const emptyFlag = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", "https://example.invalid", flag, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: emptyFlag.io,
        }),
      ).toBe(2);
      expect(parseJson(emptyFlag.out())).toEqual({
        ok: false,
        command: "verify-live",
        error: message,
      });
    }

    let identityAnswer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> } = {
      status: 400,
      body: { error: "invalid_request", message: "Invalid authorization link" },
      headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" },
    };
    let sessionAnswer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> } = {
      status: 200,
      body: { session: null },
      headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" },
    };
    const server = createServer((req, res) => {
      if (req.url === "/v1/oauth/authorize") {
        res.writeHead(identityAnswer.status, { "content-type": "application/json", ...identityAnswer.headers });
        res.end(JSON.stringify(identityAnswer.body));
        return;
      }
      if (req.url === "/api/v1/project-session") {
        res.writeHead(sessionAnswer.status, { "content-type": "application/json", ...sessionAnswer.headers });
        res.end(JSON.stringify(sessionAnswer.body));
        return;
      }
      if (req.url === "/" || req.url === "/SKILL.md") {
        res.writeHead(200, { "content-type": "text/plain", "x-content-type-options": "nosniff" });
        res.end("slop.cash ok");
        return;
      }
      if (req.url === "/.well-known/agent-skills/index.json") {
        res.writeHead(200, { "content-type": "application/json", "x-content-type-options": "nosniff" });
        res.end(JSON.stringify({ skills: [] }));
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${String(address.port)}`;

    try {
      const verifyDeploy = createRecorder();
      expect(
        await runCli({
          argv: ["deploy", "--verify", "--url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: verifyDeploy.io,
        }),
      ).toBe(0);
      const deployParsed = parseJson(verifyDeploy.out()) as {
        readonly ok: boolean;
        readonly data: { readonly receipt: { readonly ok: boolean; readonly probes: readonly unknown[] } };
      };
      expect(deployParsed.ok).toBe(true);
      expect(deployParsed.data.receipt.ok).toBe(true);
      expect(deployParsed.data.receipt.probes).toHaveLength(4);

      const verifyLive = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: verifyLive.io,
        }),
      ).toBe(0);
      const liveParsed = parseJson(verifyLive.out()) as {
        readonly ok: boolean;
        readonly data: { readonly siteReceipt: { readonly ok: boolean }; readonly identityReceipt: { readonly ok: boolean } };
      };
      expect(liveParsed.ok).toBe(true);
      expect(liveParsed.data.siteReceipt.ok).toBe(true);
      expect(liveParsed.data.identityReceipt.ok).toBe(true);

      const verifyLiveWith = async (answer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> }) => {
        identityAnswer = { headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" }, ...answer };
        const recorder = createRecorder();
        const exitCode = await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: recorder.io,
        });
        const parsed = parseJson(recorder.out()) as {
          readonly ok: boolean;
          readonly data: {
            readonly siteReceipt: { readonly ok: boolean };
            readonly identityReceipt: { readonly ok: boolean; readonly probes: readonly { readonly ok: boolean; readonly error?: string }[] };
          };
        };
        return { exitCode, parsed };
      };

      const wrongService = await verifyLiveWith({ status: 400, body: { error: "bad_request", message: "another service" } });
      expect(wrongService.exitCode).toBe(1);
      expect(wrongService.parsed.data.siteReceipt.ok).toBe(true);
      expect(wrongService.parsed.data.identityReceipt.ok).toBe(false);
      expect(wrongService.parsed.data.identityReceipt.probes[0]?.error).toContain("identity refusal");

      const unrouted = await verifyLiveWith({ status: 404, body: { error: "not_found" } });
      expect(unrouted.exitCode).toBe(1);
      expect(unrouted.parsed.data.siteReceipt.ok).toBe(true);
      expect(unrouted.parsed.data.identityReceipt.ok).toBe(false);
      expect(unrouted.parsed.data.identityReceipt.probes[0]?.error).toContain("expected HTTP 400, got 404");

      identityAnswer = { status: 400, body: { error: "invalid_request" }, headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" } };
      sessionAnswer = { status: 200, body: { session: null }, headers: { "x-content-type-options": "nosniff", "cache-control": "public, max-age=60" } };
      const badCache = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: badCache.io,
        }),
      ).toBe(1);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test('treasury-report rebuilds a month from the public record (spec/settlement/treasuryPools.md, "Story: Fund sponsored pools from the treasury under seven rules"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it")', async () => {
    const treasury = "0x96028De971a9D37404F5030F6284b40640E2D1a2";
    const outsider = "0x1111111111111111111111111111111111111111";
    const maintainer = "0x2222222222222222222222222222222222222222";
    const teamWallet = "0x3333333333333333333333333333333333333333";
    const usdg = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
    const otherToken = "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c";
    let transactions = 0;
    const deposit = (depositor: string, usd: number, depositedAt: string, asset = usdg) => {
      transactions += 1;
      const transactionId = `0x${transactions.toString(16).padStart(64, "0")}`;
      return { id: `robinhood-mainnet:${transactionId}:0`, network: "robinhood-mainnet", depositor, amountBase: String(usd * 1_000_000), assetAddress: asset, assetDecimals: 6, depositedAt };
    };
    const smallOutsiders = Array.from({ length: 60 }, (_, index) => deposit(outsider, 1, new Date(Date.parse("2027-01-12T00:00:00.000Z") + index * 60_000).toISOString()));
    const depositsOf: Readonly<Record<string, ReadonlyArray<ReturnType<typeof deposit>>>> = {
      alpha: [
        deposit(treasury, 3, "2027-06-10T12:00:00.000Z", otherToken),
        deposit(treasury.toLowerCase(), 10_000, "2027-01-25T12:00:00.000Z"),
        ...smallOutsiders,
        deposit(outsider, 9_940, "2027-01-10T12:00:00.000Z"),
        deposit(maintainer, 5_000, "2027-01-08T12:00:00.000Z"),
        deposit(treasury, 10_000, "2026-12-20T12:00:00.000Z"),
      ],
      beta: [deposit(treasury, 5_000, "2027-01-03T12:00:00.000Z"), deposit(outsider, 7, "2027-01-02T12:00:00.000Z", otherToken)],
      gamma: [deposit(treasury, 100, "2027-01-05T12:00:00.000Z")],
      delta: [
        deposit(treasury, 1_000, "2027-05-10T12:00:00.000Z"),
        deposit(teamWallet, 5_000, "2027-04-10T12:00:00.000Z"),
        deposit(outsider, 400, "2027-03-10T12:00:00.000Z"),
        deposit(outsider, 100, "2027-01-20T12:00:00.000Z"),
        deposit(treasury, 1_000, "2027-01-15T12:00:00.000Z"),
        deposit(treasury, 1_000, "2026-12-15T12:00:00.000Z"),
      ],
    };
    const record: Readonly<Record<string, unknown>> = {
      "/treasury-pools.json": {
        schemaVersion: "1",
        firstMonth: "2027-01",
        treasury: [treasury],
        teamWallets: [teamWallet],
        pools: [
          { projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [maintainer] },
          { projectId: "beta", team: true, basis: "task-licensing-consent", fromMonth: "2027-01", throughMonth: "2027-01", insiders: [] },
          { projectId: "delta", team: false, basis: "treasury-share", fromMonth: "2027-01", throughMonth: null, insiders: [] },
        ],
      },
      "/api/v1/pool-funding": { schema: "slop-pool-funding-v1", projects: [{ projectId: "alpha" }, { projectId: "gamma" }] },
      "/data/cycles/index.json": {
        schemaVersion: "1",
        generatedAt: "2027-02-10T00:00:00.000Z",
        cycles: [
          { projectId: "alpha", cycleId: "2027-01", kind: "monthly-pool", approvedAt: "2027-02-03T00:00:00.000Z", reward: { approvedMinor: "9800000000", paidMinor: "8330000000" } },
          { projectId: "alpha", cycleId: "2027-02", kind: "monthly-pool", approvedAt: null, reward: { approvedMinor: "0", paidMinor: "0" } },
        ],
      },
    };
    const depositReads: string[] = [];
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const project = /^\/api\/v1\/payments\/projects\/([a-z]+)\/deposits$/u.exec(url.pathname)?.[1];
      const listed = project === undefined ? undefined : depositsOf[project] ?? [];
      const before = url.searchParams.get("before");
      const start = listed === undefined || before === null ? 0 : listed.findIndex((row) => row.id === before) + 1;
      if (project !== undefined) depositReads.push(`${project}${before === null ? "" : "+"}`);
      const body = listed === undefined ? record[req.url ?? ""] : { projectId: project, deposits: listed.slice(start, start + 50), total: listed.length };
      res.writeHead(body === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(body ?? { error: "not_found" }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-treasury-"));
    const reportFor = async (month: string) => {
      const report = createRecorder();
      const code = await runCli({ argv: ["treasury-report", "--month", month, "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: report.io });
      return { code, payload: parseJson(report.out()) as { readonly data: Record<string, unknown> } };
    };
    try {
      const february = await reportFor("2027-02");
      expect(february.code).toBe(0);
      expect(february.payload).toEqual({
        ok: true,
        command: "treasury-report",
        data: {
          month: "2027-02",
          firstMonth: "2027-01",
          programmeMonth: 2,
          complete: true,
          unpricedTreasury: 0,
          pools: [
            { project: "alpha", team: false, basis: "OutsideMatch", inRotation: true, treasuryMicro: 10_000_000_000, outsideMicro: 10_000_000_000, insiderMicro: 5_000_000_000, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: true, matchKept: true },
            { project: "beta", team: true, basis: "TaskLicensingConsent", inRotation: false, treasuryMicro: 5_000_000_000, outsideMicro: 0, insiderMicro: 0, unpriced: 1, awardedMicro: 0, claimedMicro: 0, rotationKept: false, matchKept: true },
            { project: "delta", team: false, basis: "TreasuryShare", inRotation: true, treasuryMicro: 1_000_000_000, outsideMicro: 100_000_000, insiderMicro: 0, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: true, matchKept: true },
          ],
          treasuryMicro: 16_100_000_000,
          outsideMicro: 10_100_000_000,
          awardedMicro: 0,
          claimedMicro: 0,
          strayMicro: 100_000_000,
          treasuryToDateMicro: 27_100_000_000,
          outsideToDateMicro: 10_100_000_000,
          awardedToDateMicro: 9_800_000_000,
          claimedToDateMicro: 8_330_000_000,
          teamToDateMicro: 5_000_000_000,
          budget: "Broken",
          teamShare: "Kept",
          rules: "Broken",
          verdict: "Pending",
          cyclesGeneratedAt: "2027-02-10T00:00:00.000Z",
        },
      });
      expect(depositReads.toSorted()).toEqual(["alpha", "alpha+", "beta", "delta", "gamma"]);

      const june = await reportFor("2027-06");
      expect(june.code).toBe(0);
      expect(june.payload.data).toMatchObject({
        programmeMonth: 6,
        complete: true,
        treasuryMicro: 1_000_000_000,
        treasuryToDateMicro: 28_100_000_000,
        outsideToDateMicro: 10_500_000_000,
        budget: "Kept",
        teamShare: "Kept",
        rules: "Broken",
        verdict: "Failed",
      });
      expect(june.payload.data.pools).toContainEqual({ project: "delta", team: false, basis: "TreasuryShare", inRotation: true, treasuryMicro: 1_000_000_000, outsideMicro: 0, insiderMicro: 0, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: false, matchKept: true });

      const july = await reportFor("2027-07");
      expect(july.code).toBe(0);
      expect(july.payload.data).toMatchObject({ programmeMonth: 7, complete: false, unpricedTreasury: 1, treasuryMicro: 0, budget: "Unknown", teamShare: "Unknown", verdict: "Pending" });

      const refused = createRecorder();
      const badRegistry = path.join(scratch, "treasury-pools.json");
      fs.writeFileSync(badRegistry, JSON.stringify({ schemaVersion: "1", firstMonth: null, treasury: [treasury], teamWallets: [], pools: [{ projectId: "alpha", team: false, basis: "none", fromMonth: "2027-01", throughMonth: null, insiders: [] }] }));
      expect(await runCli({ argv: ["treasury-report", "--month", "2027-02", "--url", baseUrl, "--registry", badRegistry, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: refused.io })).toBe(1);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test("deploy enables --adopt by default for staging and production stages when --adopt is omitted", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-"));
    try {
      const binDir = path.join(tmpRoot, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, "alchemy.run.ts"), "export default {};\n", "utf8");
      const argsLog = path.join(tmpRoot, "args.json");
      const stubScript = path.join(tmpRoot, "alchemy-stub.cjs");
      fs.writeFileSync(
        stubScript,
        `const fs = require("node:fs");\nfs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdout.write("{}");\n`,
        "utf8",
      );
      if (process.platform === "win32") {
        fs.writeFileSync(
          path.join(binDir, "alchemy.cmd"),
          `@echo off\r\n"${process.execPath}" "${stubScript}" %*\r\n`,
          "utf8",
        );
      } else {
        fs.writeFileSync(
          path.join(binDir, "alchemy"),
          `#!/bin/sh\nexec "${process.execPath}" "${stubScript}" "$@"\n`,
          { mode: 0o755 },
        );
      }

      for (const [stage, expectedAdopt] of [
        ["staging", true],
        ["production", true],
        ["pr-42", false],
      ] as const) {
        const rec = createRecorder();
        const exitCode = await runCli({
          argv: ["deploy", "--stage", stage, "--dry-run", "--json"],
          commands,
          rootDir: tmpRoot,
          cwd: tmpRoot,
          io: rec.io,
        });
        expect(exitCode).toBe(0);
        const parsed = parseJson(rec.out()) as {
          readonly ok: boolean;
          readonly data: { readonly adopt: boolean; readonly stage: string };
        };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.adopt).toBe(expectedAdopt);
        const invokedArgs = JSON.parse(fs.readFileSync(argsLog, "utf8")) as string[];
        expect(invokedArgs.includes("--adopt")).toBe(expectedAdopt);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("deploy refuses an empty --stage instead of running alchemy on the worktree dev stage", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-empty-stage-"));
    try {
      const binDir = path.join(tmpRoot, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, "alchemy.run.ts"), "export default {};\n", "utf8");
      const argsLog = path.join(tmpRoot, "args.json");
      const stubScript = path.join(tmpRoot, "alchemy-stub.cjs");
      fs.writeFileSync(stubScript, `require("node:fs").writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));\n`, "utf8");
      if (process.platform === "win32") {
        fs.writeFileSync(path.join(binDir, "alchemy.cmd"), `@echo off\r\n"${process.execPath}" "${stubScript}" %*\r\n`, "utf8");
      } else {
        fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stubScript}" "$@"\n`, { mode: 0o755 });
      }

      for (const argv of [
        ["deploy", "--stage=", "--destroy"],
        ["deploy", "--stage", "", "--dry-run"],
        ["deploy", "-s", "   "],
      ]) {
        const recorder = createRecorder();
        expect(await runCli({ argv: [...argv, "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: recorder.io })).toBe(2);
        expect(parseJson(recorder.out())).toEqual({ ok: false, command: "deploy", error: "--stage must not be empty." });
      }
      expect(fs.existsSync(argsLog)).toBe(false);

      const named = createRecorder();
      expect(await runCli({ argv: ["deploy", "--stage", "pr-42", "--dry-run", "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: named.io })).toBe(0);
      expect(JSON.parse(fs.readFileSync(argsLog, "utf8")) as string[]).toContain("pr-42");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("publish-skill validates, packages, dry-runs, and publishes global skills to registries offline", async () => {
    const validated = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "validate", "--skill", "all", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: validated.io,
      }),
    ).toBe(0);
    const validatedPayload = parseJson(validated.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly action: string;
        readonly commit: string;
        readonly skills: readonly {
          readonly name: string;
          readonly digest: string;
          readonly canonicalUrl: string;
          readonly revisionStatus: string;
        }[];
      };
    };
    expect(validatedPayload.ok).toBe(true);
    expect(validatedPayload.command).toBe("publish-skill");
    expect(validatedPayload.data.action).toBe("validate");
    expect(validatedPayload.data.commit).toMatch(/^[0-9a-f]{40}$/u);
    expect(validatedPayload.data.skills.map((skill) => skill.name)).toEqual(["slop", "slop-contributor", "slop-maintainer"]);
    expect(validatedPayload.data.skills.every((skill) => skill.digest.startsWith("sha256:"))).toBe(true);

    const dryRun = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "publish", "--skill", "slop-contributor", "--registry", "clawhub", "--dry-run", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: dryRun.io,
      }),
    ).toBe(0);
    const dryRunPayload = parseJson(dryRun.out()) as {
      readonly ok: boolean;
      readonly data: {
        readonly dryRun: boolean;
        readonly registry: string;
        readonly endpoint: string;
        readonly tokenEnv: string;
        readonly receipts: readonly {
          readonly name: string;
          readonly published: boolean;
          readonly installCommand: string;
        }[];
      };
    };
    expect(dryRunPayload.ok).toBe(true);
    expect(dryRunPayload.data.dryRun).toBe(true);
    expect(dryRunPayload.data.registry).toBe("clawhub");
    expect(dryRunPayload.data.endpoint).toBe("https://clawhub.ai/api/v1/skills");
    expect(dryRunPayload.data.tokenEnv).toBe("CLAWHUB_TOKEN");
    expect(dryRunPayload.data.receipts).toHaveLength(1);
    expect(dryRunPayload.data.receipts[0]?.name).toBe("slop-contributor");
    expect(dryRunPayload.data.receipts[0]?.published).toBe(false);
    expect(dryRunPayload.data.receipts[0]?.installCommand).toBe("clawhub install slop-contributor");

    const insecure = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "publish", "--registry", "http://example.org/v1/skills", "--dry-run", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: insecure.io,
      }),
    ).toBe(2);

    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-skill-pkg-"));
    const registry = await createSkillRegistryEmulator();
    registry.allowToken("test-registry-secret");
    const registryOrigin = registry.origin;
    const prevBase = process.env.CLAWHUB_BASE_URL;
    const prevToken = process.env.SLOP_TEST_REGISTRY_TOKEN;

    try {
      const packaged = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", outDir, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: packaged.io,
        }),
      ).toBe(0);
      const packagedPayload = parseJson(packaged.out()) as {
        readonly ok: boolean;
        readonly data: { readonly files: readonly string[] };
      };
      expect(packagedPayload.ok).toBe(true);
      expect(packagedPayload.data.files).toEqual([
        "index.json",
        "slop-contributor.skill.json",
        "slop-contributor/PROVENANCE.json",
        "slop-contributor/SKILL.md",
      ]);

      delete process.env.SLOP_TEST_REGISTRY_TOKEN;
      process.env.CLAWHUB_BASE_URL = registryOrigin;
      const missingToken = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: missingToken.io,
        }),
      ).toBe(1);
      expect(missingToken.out()).toContain("SLOP_TEST_REGISTRY_TOKEN");

      process.env.SLOP_TEST_REGISTRY_TOKEN = "test-registry-secret";
      const published = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: published.io,
        }),
      ).toBe(0);
      expect(published.out()).not.toContain("test-registry-secret");
      const publishedPayload = parseJson(published.out()) as {
        readonly ok: boolean;
        readonly data: {
          readonly receipts: readonly { readonly name: string; readonly published: boolean; readonly httpStatus: number }[];
        };
      };
      expect(publishedPayload.ok).toBe(true);
      expect(publishedPayload.data.receipts[0]?.published).toBe(true);
      expect(publishedPayload.data.receipts[0]?.httpStatus).toBe(201);
      expect(registry.requests.list({ method: "POST", path: "/api/v1/skills" })[0]?.headers.authorization).toBe(
        "Bearer test-registry-secret",
      );
      const fetched = await fetch(`${registryOrigin}/api/v1/skills/slop-contributor`);
      expect(fetched.status).toBe(200);
      const stored = (await fetched.json()) as { readonly name: string; readonly canonicalUrl: string };
      expect(stored.name).toBe("slop-contributor");
      expect(stored.canonicalUrl).toBe("https://slop.cash/contribute/SKILL.md");

      registry.setRejectStatus(500);
      const serverFailed = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: serverFailed.io,
        }),
      ).toBe(1);

      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-skill-repo-"));
      try {
        execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
        execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
        execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
        fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
        );
        execFileSync("git", ["add", "-A"], { cwd: scratch });
        execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          '---\nname: slop-contributor\ndescription: "Modified working-tree skill"\n---\n\n# Slop\n',
        );
        registry.setRejectStatus(null);
        const refusedWorkingTree = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "publish", "--registry", `${registryOrigin}/api/v1/skills`, "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: refusedWorkingTree.io,
          }),
        ).toBe(1);
        expect(refusedWorkingTree.out()).toContain("working-tree");

        fs.writeFileSync(path.join(scratch, "skills", "slop-contributor", "extra.txt"), "stray\n");
        const refusedExtra = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "validate", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: refusedExtra.io,
          }),
        ).toBe(1);
        expect(refusedExtra.out()).toContain("must contain only SKILL.md");
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    } finally {
      if (prevBase === undefined) delete process.env.CLAWHUB_BASE_URL;
      else process.env.CLAWHUB_BASE_URL = prevBase;
      if (prevToken === undefined) delete process.env.SLOP_TEST_REGISTRY_TOKEN;
      else process.env.SLOP_TEST_REGISTRY_TOKEN = prevToken;
      await registry.stop();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  test("device validates flags, reuses a running server, and drives iOS and Android targets", async () => {
    const httpsIos = createRecorder();
    expect(await runCli({ argv: ["device", "--https", "--ios", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: httpsIos.io })).toBe(2);
    expect(parseJson(httpsIos.out())).toMatchObject({ ok: false, command: "device" });

    const badPort = createRecorder();
    expect(await runCli({ argv: ["device", "--port", "99999", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: badPort.io })).toBe(2);

    const ctx = { rootDir: templateRoot, cwd: templateRoot, json: true, io: createRecorder().io };
    const appRealPath = fs.realpathSync(path.join(templateRoot, "apps/app"));
    const reversedCalls: Array<readonly [string, number]> = [];
    const openedAndroid: Array<readonly [string, string]> = [];
    const openedIos: Array<readonly [string, string]> = [];

    const makeOps = (overrides: Partial<DeviceOps> = {}): DeviceOps => ({
      platform: "darwin",
      lanAddresses: () => ["192.168.1.42"],
      probeAppDir: () => Promise.resolve(undefined),
      listAndroidDevices: () => ["emulator-5554"],
      adbReverse: (serial, port) => {
        reversedCalls.push([serial, port]);
        return { ok: true };
      },
      openAndroidUrl: (serial, url) => {
        openedAndroid.push([serial, url]);
        return { ok: true };
      },
      openIosUrl: (target, url) => {
        openedIos.push([target, url]);
        return { ok: true };
      },
      startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      ...overrides,
    });

    const lanResult = await runDeviceWith(
      { flags: { app: undefined, host: undefined, port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": false } },
      ctx,
      makeOps(),
    );
    expect(lanResult.ok).toBe(true);
    expect(lanResult.data).toMatchObject({
      app: "apps/app",
      protocol: "http",
      port: 5173,
      localUrl: "http://127.0.0.1:5173/",
      networkUrls: ["http://192.168.1.42:5173/"],
      reused: false,
      adbReversed: ["emulator-5554"],
    });
    expect(reversedCalls).toEqual([["emulator-5554", 5173]]);

    const multiAndroid = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: false, android: true, target: undefined, "dry-run": false } },
      ctx,
      makeOps({ listAndroidDevices: () => ["emulator-5554", "emulator-5556"], probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(multiAndroid.ok).toBe(false);
    if (!multiAndroid.ok) {
      expect(multiAndroid.exitCode).toBe(2);
      expect(multiAndroid.message).toContain("--target");
    }

    const targetedAndroid = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: false, android: true, target: "emulator-5556", "dry-run": false } },
      ctx,
      makeOps({ listAndroidDevices: () => ["emulator-5554", "emulator-5556"], probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(targetedAndroid.ok).toBe(true);
    expect(targetedAndroid.data).toMatchObject({ reused: true, openedOn: "android", target: "emulator-5556" });
    expect(openedAndroid).toEqual([["emulator-5556", "http://127.0.0.1:5173/"]]);

    const iosResult = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: undefined, "dry-run": false } },
      ctx,
      makeOps({ probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(iosResult.ok).toBe(true);
    expect(iosResult.data).toMatchObject({ reused: true, openedOn: "ios", target: "booted" });
    expect(openedIos).toEqual([["booted", "http://127.0.0.1:5173/"]]);

    const badHostFlag = await runDeviceWith(
      { flags: { app: undefined, host: "--config=/tmp/evil.js", port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badHostFlag.ok).toBe(false);
    if (!badHostFlag.ok) expect(badHostFlag.exitCode).toBe(2);

    const badTargetFlag = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "-malicious", "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badTargetFlag.ok).toBe(false);
    if (!badTargetFlag.ok) expect(badTargetFlag.exitCode).toBe(2);

    const badIosTarget = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "not-a-udid", "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badIosTarget.ok).toBe(false);
    if (!badIosTarget.ok) expect(badIosTarget.exitCode).toBe(2);

    let stopped = false;
    const failedOpen = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "booted", "dry-run": false } },
      ctx,
      makeOps({
        startServer: ({ port }) => Promise.resolve({ ok: true, port, stop: () => { stopped = true; } }),
        openIosUrl: () => ({ ok: false, error: "simulator unavailable" }),
      }),
    );
    expect(failedOpen.ok).toBe(false);
    expect(stopped).toBe(true);

    const symlinkRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-root-"));
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-out-"));
    try {
      fs.writeFileSync(path.join(outsideDir, "package.json"), "{}\n", "utf8");
      fs.symlinkSync(outsideDir, path.join(symlinkRoot, "escaped-app"));
      const escaped = await runDeviceWith(
        { flags: { app: "escaped-app", host: "127.0.0.1", port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
        { ...ctx, rootDir: symlinkRoot, cwd: symlinkRoot },
        makeOps(),
      );
      expect(escaped.ok).toBe(false);
      if (!escaped.ok) expect(escaped.message).toContain("inside the workspace root");
    } finally {
      fs.rmSync(symlinkRoot, { recursive: true, force: true });
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  test("emulate and qa commands delegate structured JSON output cleanly", async () => {
    const emulateStatus = createRecorder();
    expect(await runCli({ argv: ["emulate", "status", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: emulateStatus.io })).toBe(0);
    const emulateParsed = parseJson(emulateStatus.out()) as { readonly ok: boolean; readonly command: string };
    expect(emulateParsed.ok).toBe(true);
    expect(emulateParsed.command).toBe("emulate");

    const qaStatus = createRecorder();
    expect(await runCli({ argv: ["qa", "status", "--summary", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: qaStatus.io })).toBe(0);
    const qaParsed = parseJson(qaStatus.out()) as { readonly ok: boolean; readonly command: string };
    expect(qaParsed.ok).toBe(true);
    expect(qaParsed.command).toBe("qa");
  });
});
