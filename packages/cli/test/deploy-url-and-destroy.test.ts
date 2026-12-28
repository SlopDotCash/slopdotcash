import fs from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

interface DeployPayload {
  readonly ok: boolean;
  readonly command: string;
  readonly error?: string;
  readonly data?: {
    readonly action: "plan" | "deploy" | "destroy";
    readonly stage: string;
    readonly stageKind: string;
    readonly config: string;
    readonly adopt: boolean;
    readonly exitCode: number;
    readonly url?: string;
    readonly receipt?: {
      readonly ok: boolean;
      readonly baseUrl: string;
      readonly probes: readonly { readonly url: string; readonly ok: boolean; readonly status: number }[];
    };
  };
}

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

async function startSiteServer(host = "127.0.0.1"): Promise<{ readonly server: Server; readonly baseUrl: string }> {
  const server = createServer((req, res) => {
    const requestPath = req.url?.replace(/^\/deployment(?=\/|$)/u, "") || "/";
    if (requestPath === "/" || requestPath === "/SKILL.md") {
      res.writeHead(200, { "content-type": "text/plain", "x-content-type-options": "nosniff" });
      res.end("slop ok");
      return;
    }
    if (requestPath === "/.well-known/agent-skills/index.json") {
      res.writeHead(200, { "content-type": "application/json", "x-content-type-options": "nosniff" });
      res.end(JSON.stringify({ skills: [] }));
      return;
    }
    if (requestPath === "/api/v1/project-session") {
      res.writeHead(200, {
        "content-type": "application/json",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ session: null }));
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise<void>((resolve) => {
    server.listen(0, host, () => {
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  const hostLiteral = host.includes(":") ? `[${host}]` : host;
  return { server, baseUrl: `http://${hostLiteral}:${String(address.port)}` };
}

async function startIdentityOnlyServer(): Promise<{ readonly server: Server; readonly baseUrl: string }> {
  const server = createServer((req, res) => {
    if (req.url === "/v1/oauth/authorize") {
      res.writeHead(400, {
        "content-type": "application/json",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ error: "invalid_request" }));
      return;
    }
    res.writeHead(404);
    res.end("identity worker only");
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${String(address.port)}` };
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
}

function writeFakeAlchemy(scratch: string, scriptBody: string): string {
  fs.writeFileSync(path.join(scratch, "alchemy.run.ts"), "export default {};\n");
  const binDir = path.join(scratch, "node_modules", ".bin");
  fs.mkdirSync(binDir, { recursive: true });
  const stubMjs = path.join(binDir, "alchemy-stub.mjs");
  fs.writeFileSync(stubMjs, `${scriptBody}\n`);
  const binPath = path.join(binDir, "alchemy");
  fs.writeFileSync(
    binPath,
    `#!/bin/sh\nexec "${process.execPath}" "${stubMjs}" "$@"\n`,
    { mode: 0o755 },
  );
  return binPath;
}

describe("deploy URL extraction and destroy flag handling", () => {
  test("prefers stack site url over trailing identityUrl, slopbotUrl, identityReceipt.baseUrl, and subpath links during --verify", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-stack-url-"));
    const site = await startSiteServer();
    const identity = await startIdentityOnlyServer();
    try {
      const stackOutput = {
        stage: "dev_probe",
        environment: "staging",
        url: `${site.baseUrl}/`,
        identityUrl: identity.baseUrl,
        slopbotUrl: identity.baseUrl,
        verification: {
          verified: true,
          siteReceipt: {
            ok: true,
            baseUrl: site.baseUrl,
            probes: [{ url: `${site.baseUrl}/`, method: "GET" }],
          },
          identityReceipt: {
            ok: true,
            baseUrl: identity.baseUrl,
            probes: [{ url: `${identity.baseUrl}/v1/oauth/authorize`, method: "GET" }],
          },
        },
      };
      writeFakeAlchemy(
        scratch,
        [
          `process.stdout.write(${JSON.stringify(JSON.stringify(stackOutput))} + "\\n");`,
          `process.stderr.write(${JSON.stringify(`Reference docs: ${identity.baseUrl}/docs/wrangler\n`)});`,
        ].join("\n"),
      );

      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_probe", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });

      expect(code).toBe(0);
      const parsed = JSON.parse(recorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.url).toBe(site.baseUrl);
      expect(parsed.data?.receipt?.ok).toBe(true);
      expect(parsed.data?.receipt?.baseUrl).toBe(site.baseUrl);
      expect(parsed.data?.receipt?.probes.map((probe) => probe.url)).toEqual([
        `${site.baseUrl}/`,
        `${site.baseUrl}/SKILL.md`,
        `${site.baseUrl}/.well-known/agent-skills/index.json`,
        `${site.baseUrl}/api/v1/project-session`,
      ]);
    } finally {
      await closeServer(site.server);
      await closeServer(identity.server);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("strips ANSI escape codes, JSON log escapes, and bracket wrappers when extracting deployed origin for --verify", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-ansi-url-"));
    const site = await startSiteServer();
    try {
      const ansiLine = `Deployed worker [\u{1b}[36m${site.baseUrl}/\u{1b}[0m]`;
      writeFakeAlchemy(scratch, `process.stdout.write(${JSON.stringify(`${ansiLine}\n`)});`);

      const textRecorder = createRecorder();
      const textCode = await runCli({
        argv: ["deploy", "--stage", "dev_ansi", "--verify"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: textRecorder.io,
      });

      expect(textCode).toBe(0);
      expect(textRecorder.out()).toContain(site.baseUrl);
      expect(textRecorder.out()).toContain(`(${site.baseUrl})`);

      const jsonLogLine = JSON.stringify({
        level: "info",
        msg: `Live at [\u{1b}[32m${site.baseUrl}/\u{1b}[0m]\n`,
      }).replaceAll("/", "\\/");
      writeFakeAlchemy(scratch, `process.stdout.write(${JSON.stringify(`${jsonLogLine}\n`)});`);

      const jsonRecorder = createRecorder();
      const jsonCode = await runCli({
        argv: ["deploy", "--stage", "dev_json", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: jsonRecorder.io,
      });

      expect(jsonCode).toBe(0);
      const parsed = JSON.parse(jsonRecorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.url).toBe(site.baseUrl);
      expect(parsed.data?.receipt?.ok).toBe(true);
    } finally {
      await closeServer(site.server);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("verifies the origin when deployment output contains only a URL with a non-root path while keeping --url strict", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-path-url-"));
    const site = await startSiteServer();
    const identity = await startIdentityOnlyServer();
    try {
      const output = `Deployed worker ${site.baseUrl}/deployment`;
      writeFakeAlchemy(scratch, `process.stdout.write(${JSON.stringify(`${output}\n`)});`);

      const textRecorder = createRecorder();
      const textCode = await runCli({
        argv: ["deploy", "--stage", "dev_path", "--verify"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: textRecorder.io,
      });

      expect(textCode, textRecorder.err()).toBe(0);
      expect(textRecorder.out()).toContain(site.baseUrl);

      writeFakeAlchemy(
        scratch,
        `process.stdout.write(${JSON.stringify(`Deployed worker (${site.baseUrl}/deployment?stage=dev).\n`)});`,
      );
      const wrappedRecorder = createRecorder();
      const wrappedCode = await runCli({
        argv: ["deploy", "--stage", "dev_path_wrapped", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: wrappedRecorder.io,
      });

      expect(wrappedCode).toBe(0);
      const wrappedParsed = JSON.parse(wrappedRecorder.out()) as DeployPayload;
      expect(wrappedParsed.ok).toBe(true);
      expect(wrappedParsed.data?.url).toBe(site.baseUrl);
      expect(wrappedParsed.data?.receipt?.baseUrl).toBe(site.baseUrl);

      const keyedSubpath = {
        stage: "dev_keyed_path",
        url: `${site.baseUrl}/deployment`,
        identityUrl: `${identity.baseUrl}/v1/oauth/authorize`,
      };
      writeFakeAlchemy(scratch, `process.stdout.write(${JSON.stringify(`${JSON.stringify(keyedSubpath)}\n`)});`);
      const keyedRecorder = createRecorder();
      const keyedCode = await runCli({
        argv: ["deploy", "--stage", "dev_keyed_path", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: keyedRecorder.io,
      });

      expect(keyedCode).toBe(0);
      const keyedParsed = JSON.parse(keyedRecorder.out()) as DeployPayload;
      expect(keyedParsed.ok).toBe(true);
      expect(keyedParsed.data?.url).toBe(site.baseUrl);

      writeFakeAlchemy(
        scratch,
        [
          `process.stdout.write(${JSON.stringify(`url: ${identity.baseUrl}/docs/reference\n`)});`,
          `process.stdout.write(${JSON.stringify(`Deployed worker ${site.baseUrl}\n`)});`,
        ].join("\n"),
      );
      const bareWinsRecorder = createRecorder();
      const bareWinsCode = await runCli({
        argv: ["deploy", "--stage", "dev_bare_over_keyed_subpath", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: bareWinsRecorder.io,
      });

      expect(bareWinsCode).toBe(0);
      const bareWinsParsed = JSON.parse(bareWinsRecorder.out()) as DeployPayload;
      expect(bareWinsParsed.ok).toBe(true);
      expect(bareWinsParsed.data?.url).toBe(site.baseUrl);

      const sitePort = new URL(site.baseUrl).port;
      writeFakeAlchemy(
        scratch,
        [
          'process.stdout.write("Docs: https://developers.cloudflare.com/workers/wrangler/\\n");',
          `process.stdout.write(${JSON.stringify(`Credentialed: http://user:pass@127.0.0.1:${sitePort}/deployment\n`)});`,
        ].join("\n"),
      );
      const ignoredRecorder = createRecorder();
      const ignoredCode = await runCli({
        argv: ["deploy", "--stage", "dev_ignored_paths", "--verify", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: ignoredRecorder.io,
      });
      expect(ignoredCode).toBe(1);
      const ignoredParsed = JSON.parse(ignoredRecorder.out()) as DeployPayload;
      expect(ignoredParsed.ok).toBe(false);
      expect(ignoredParsed.error).toContain("no deployed URL was detected");

      const explicitFlagRecorder = createRecorder();
      const explicitFlagCode = await runCli({
        argv: ["deploy", "--verify", "--url", `${site.baseUrl}/deployment`, "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: explicitFlagRecorder.io,
      });
      expect(explicitFlagCode).toBe(2);
      const explicitFlagParsed = JSON.parse(explicitFlagRecorder.out()) as DeployPayload;
      expect(explicitFlagParsed.ok).toBe(false);
    } finally {
      await closeServer(site.server);
      await closeServer(identity.server);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("rejects --destroy combined with --adopt with exit code 2 before invoking alchemy", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-destroy-adopt-"));
    try {
      const argsLog = path.join(scratch, "alchemy-args.json");
      writeFakeAlchemy(
        scratch,
        `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));`,
      );

      for (const argv of [
        ["deploy", "--destroy", "--adopt", "--json"],
        ["deploy", "--adopt", "--destroy", "--stage", "staging", "--json"],
      ]) {
        const conflict = createRecorder();
        const conflictCode = await runCli({
          argv,
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: conflict.io,
        });
        expect(conflictCode).toBe(2);
        expect(JSON.parse(conflict.out()) as DeployPayload).toEqual({
          ok: false,
          command: "deploy",
          error: "Cannot combine --adopt with --destroy.",
        });
      }
      expect(fs.existsSync(argsLog)).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("refuses --destroy without an explicit --stage even when ALCHEMY_STAGE names production", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-destroy-stage-"));
    const previousStage = process.env["ALCHEMY_STAGE"];
    try {
      const argsLog = path.join(scratch, "alchemy-args.json");
      writeFakeAlchemy(
        scratch,
        `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));`,
      );
      process.env["ALCHEMY_STAGE"] = "production";

      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--destroy", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });

      expect(code).toBe(2);
      expect(JSON.parse(recorder.out()) as DeployPayload).toEqual({
        ok: false,
        command: "deploy",
        error: "--destroy requires an explicit --stage <name>; the destroyed stage is never taken from the environment or the dev default.",
      });
      expect(fs.existsSync(argsLog)).toBe(false);
    } finally {
      if (previousStage === undefined) delete process.env["ALCHEMY_STAGE"];
      else process.env["ALCHEMY_STAGE"] = previousStage;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("omits adopt and deployed url from destroy summaries even on staging and production stages", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-destroy-summary-"));
    try {
      const argsLog = path.join(scratch, "alchemy-args.json");
      writeFakeAlchemy(
        scratch,
        [
          `import fs from "node:fs";`,
          `fs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));`,
          'process.stdout.write("Destroyed https://old-worker.example.invalid\\n");',
        ].join("\n"),
      );

      const destroyRecorder = createRecorder();
      const destroyCode = await runCli({
        argv: ["deploy", "--destroy", "--stage", "staging", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: destroyRecorder.io,
      });

      expect(destroyCode).toBe(0);
      const recordedArgs = JSON.parse(fs.readFileSync(argsLog, "utf8")) as readonly string[];
      expect(recordedArgs).not.toContain("--adopt");
      expect(recordedArgs).toContain("destroy");

      const parsed = JSON.parse(destroyRecorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.action).toBe("destroy");
      expect(parsed.data?.stage).toBe("staging");
      expect(parsed.data?.adopt).toBe(false);
      expect(parsed.data?.url).toBeUndefined();
      expect("url" in (parsed.data ?? {})).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("captures alchemy output past the default spawn buffer when --json captures it", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-large-output-"));
    try {
      writeFakeAlchemy(
        scratch,
        [
          'process.stdout.write("x".repeat(2 * 1024 * 1024));',
          'process.stdout.write("\\nDeployed https://worker.example.invalid\\n");',
        ].join("\n"),
      );
      const recorder = createRecorder();
      const code = await runCli({
        argv: ["deploy", "--stage", "dev_large_output", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: recorder.io,
      });
      expect(code).toBe(0);
      const parsed = JSON.parse(recorder.out()) as DeployPayload;
      expect(parsed.ok).toBe(true);
      expect(parsed.data?.url).toBe("https://worker.example.invalid");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
