import { execFileSync } from "node:child_process";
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

function makeCommittedSkillRepo(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-sec-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill redirect and credential hardening", () => {
  test("refuses HTTP redirects without following them or forwarding the bearer token", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_PUBLISH_REDIRECT_TOKEN;
    let redirectTargetHits = 0;
    const server = createServer((req, res) => {
      if (req.url === "/v1/skills") {
        res.writeHead(307, { location: "/redirected-target" });
        res.end();
        return;
      }
      if (req.url === "/redirected-target") {
        redirectTargetHits += 1;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "hijacked" }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      process.env.SLOP_TEST_PUBLISH_REDIRECT_TOKEN = "test-redirect-secret";
      const rec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            `http://127.0.0.1:${String(address.port)}/v1/skills`,
            "--token-env",
            "SLOP_TEST_PUBLISH_REDIRECT_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(1);
      expect(redirectTargetHits).toBe(0);
      expect(rec.out()).toContain("HTTP 307");
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_REDIRECT_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_REDIRECT_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("bounds an oversized registry response instead of echoing it whole in the receipt", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_PUBLISH_BIG_TOKEN;
    const server = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "published", pad: "a".repeat(2 * 1024 * 1024) }));
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      process.env.SLOP_TEST_PUBLISH_BIG_TOKEN = "test-big-secret";
      const rec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            `http://127.0.0.1:${String(address.port)}/v1/skills`,
            "--token-env",
            "SLOP_TEST_PUBLISH_BIG_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      expect(rec.out()).toContain('"published": true');
      expect(rec.out()).toContain("truncated");
      expect(rec.out().length).toBeLessThan(20_000);
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_BIG_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_BIG_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("rejects registry URLs with embedded credentials without echoing secrets", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevBase = process.env.CLAWHUB_BASE_URL;
    try {
      const customRec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "https://user:secret-pass@registry.example.com/v1/skills",
            "--dry-run",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: customRec.io,
        }),
      ).toBe(2);
      expect(customRec.out()).toContain("embedded credentials");
      expect(customRec.out()).not.toContain("secret-pass");
      expect(customRec.err()).not.toContain("secret-pass");

      process.env.CLAWHUB_BASE_URL = "https://user:env-secret@clawhub.example.com";
      const envRec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "clawhub",
            "--dry-run",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: envRec.io,
        }),
      ).toBe(2);
      expect(envRec.out()).toContain("CLAWHUB_BASE_URL");
      expect(envRec.out()).not.toContain("env-secret");
      expect(envRec.err()).not.toContain("env-secret");
    } finally {
      if (prevBase === undefined) delete process.env.CLAWHUB_BASE_URL;
      else process.env.CLAWHUB_BASE_URL = prevBase;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
