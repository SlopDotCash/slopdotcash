import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { createSkillRegistryEmulator } from "@repo/platform/testing/emulate/skillRegistry";
import { commands, defineCommand, runCli, type CliIo } from "../src/index.ts";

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
    expect(helpPayload.data.commands.map((cmd) => cmd.name)).toEqual(["status", "deploy", "verify-live", "publish-skill", "test-fingerprint", "emulate", "qa"]);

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

    let identityAnswer: { readonly status: number; readonly body: unknown } = {
      status: 400,
      body: { error: "invalid_request", message: "Invalid authorization link" },
    };
    const server = createServer((req, res) => {
      if (req.url === "/v1/oauth/authorize") {
        res.writeHead(identityAnswer.status, { "content-type": "application/json" });
        res.end(JSON.stringify(identityAnswer.body));
        return;
      }
      if (req.url === "/" || req.url === "/SKILL.md") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("slop.cash ok");
        return;
      }
      if (req.url === "/.well-known/agent-skills/index.json") {
        res.writeHead(200, { "content-type": "application/json" });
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
      expect(deployParsed.data.receipt.probes).toHaveLength(2);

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

      const verifyLiveWith = async (answer: { readonly status: number; readonly body: unknown }) => {
        identityAnswer = answer;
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
    } finally {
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
});
