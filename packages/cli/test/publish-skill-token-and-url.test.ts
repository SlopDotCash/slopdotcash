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

function makeCommittedSkillRepo(skillContent?: string): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-hardening-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    skillContent ?? '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill bearer token redaction, base URL routing, and frontmatter comments", () => {
  test("refuses malformed bearer tokens with exit code 2 without echoing secrets or writing --out files", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_PUBLISH_MALFORMED_TOKEN;
    let serverHits = 0;
    const server = createServer((_req, res) => {
      serverHits += 1;
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      for (const [rawToken, secretFragments] of [
        ["secret_lf_head\nsecret_lf_tail", ["secret_lf_head", "secret_lf_tail"]],
        ["secret_cr_head\rsecret_cr_tail", ["secret_cr_head", "secret_cr_tail"]],
        ["secret_ws_head secret_ws_tail", ["secret_ws_head", "secret_ws_tail"]],
        ["secret_latin1_\u00e9_tail", ["secret_latin1_", "_tail"]],
        ["secret_uni_head\u2028secret_uni_tail", ["secret_uni_head", "secret_uni_tail"]],
      ] as const) {
        process.env.SLOP_TEST_PUBLISH_MALFORMED_TOKEN = rawToken;
        const outDir = path.join(scratch, `out-${secretFragments[0]}`);
        const rec = createRecorder();
        const code = await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            `http://127.0.0.1:${String(address.port)}/v1/skills`,
            "--token-env",
            "SLOP_TEST_PUBLISH_MALFORMED_TOKEN",
            "--out",
            outDir,
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(serverHits).toBe(0);
        expect(fs.existsSync(outDir)).toBe(false);
        expect(rec.out()).toContain("SLOP_TEST_PUBLISH_MALFORMED_TOKEN");
        for (const fragment of secretFragments) {
          expect(rec.out()).not.toContain(fragment);
          expect(rec.err()).not.toContain(fragment);
        }
      }
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_MALFORMED_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_MALFORMED_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("preserves preset *_BASE_URL path prefixes, allows 127.0.0.0/8 and IPv4-mapped loopback, and redacts rejected URL secrets", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevBase = process.env.CLAWHUB_BASE_URL;
    const prevToken = process.env.SLOP_TEST_GATEWAY_TOKEN;
    const receivedPaths: string[] = [];
    const server = createServer((req, res) => {
      receivedPaths.push(req.url ?? "");
      if (req.url === "/gateway/clawhub/api/v1/skills") {
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ published: true }));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "wrong_path" }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      process.env.CLAWHUB_BASE_URL = `http://127.0.0.1:${String(address.port)}/gateway/clawhub/`;
      process.env.SLOP_TEST_GATEWAY_TOKEN = "valid-gateway-secret";
      const gatewayRec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "clawhub",
            "--token-env",
            "SLOP_TEST_GATEWAY_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: gatewayRec.io,
        }),
      ).toBe(0);
      expect(receivedPaths).toEqual(["/gateway/clawhub/api/v1/skills"]);
      expect(gatewayRec.out()).not.toContain("valid-gateway-secret");

      for (const loopbackRegistry of [
        "http://127.0.0.2:8787/v1/skills",
        "http://[::ffff:127.0.0.1]:8787/v1/skills",
      ]) {
        const loopRec = createRecorder();
        expect(
          await runCli({
            argv: [
              "publish-skill",
              "publish",
              "--skill",
              "slop-contributor",
              "--registry",
              loopbackRegistry,
              "--dry-run",
              "--json",
            ],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: loopRec.io,
          }),
        ).toBe(0);
      }

      process.env.CLAWHUB_BASE_URL = "https://gateway.example.com/clawhub?api_key=secret-base-query";
      const badQueryRec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--skill", "slop-contributor", "--registry", "clawhub", "--dry-run", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: badQueryRec.io,
        }),
      ).toBe(2);
      expect(badQueryRec.out()).not.toContain("secret-base-query");
      expect(badQueryRec.err()).not.toContain("secret-base-query");

      const insecureQueryRec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            "http://registry.example.com/v1/skills?token=secret-http-query#secret-frag",
            "--dry-run",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: insecureQueryRec.io,
        }),
      ).toBe(2);
      expect(insecureQueryRec.out()).not.toContain("secret-http-query");
      expect(insecureQueryRec.out()).not.toContain("secret-frag");
      expect(insecureQueryRec.err()).not.toContain("secret-http-query");

      for (const directRegistry of [
        "https://registry.example.com/v1/skills?api_key=secret-direct-query",
        "https://registry.example.com/v1/skills#secret-direct-frag",
        "http://127.0.0.1:8787/v1/skills?api_key=secret-loopback-query",
      ]) {
        const directRec = createRecorder();
        expect(
          await runCli({
            argv: [
              "publish-skill",
              "publish",
              "--skill",
              "slop-contributor",
              "--registry",
              directRegistry,
              "--dry-run",
              "--json",
            ],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: directRec.io,
          }),
        ).toBe(2);
        expect(directRec.out()).not.toContain("secret-direct-query");
        expect(directRec.out()).not.toContain("secret-direct-frag");
        expect(directRec.out()).not.toContain("secret-loopback-query");
        expect(directRec.err()).not.toContain("secret-direct-query");
        expect(directRec.err()).not.toContain("secret-direct-frag");
        expect(directRec.err()).not.toContain("secret-loopback-query");
      }
    } finally {
      if (prevBase === undefined) delete process.env.CLAWHUB_BASE_URL;
      else process.env.CLAWHUB_BASE_URL = prevBase;
      if (prevToken === undefined) delete process.env.SLOP_TEST_GATEWAY_TOKEN;
      else process.env.SLOP_TEST_GATEWAY_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("refuses a registry response larger than the receipt cap instead of buffering it whole", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_OVERSIZED_TOKEN;
    const server = createServer((_req, res) => {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ published: true, padding: "x".repeat(1024 * 1024), tail: "oversized-tail-marker" }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    try {
      process.env.SLOP_TEST_OVERSIZED_TOKEN = "valid-oversized-secret";
      const rec = createRecorder();
      const code = await runCli({
        argv: [
          "publish-skill",
          "publish",
          "--skill",
          "slop-contributor",
          "--registry",
          `http://127.0.0.1:${String(address.port)}/v1/skills`,
          "--token-env",
          "SLOP_TEST_OVERSIZED_TOKEN",
          "--json",
        ],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: rec.io,
      });
      expect(code).toBe(1);
      expect(rec.out()).toContain("exceeded 1048576 bytes");
      expect(rec.out()).not.toContain("oversized-tail-marker");
      expect(rec.out().length).toBeLessThan(100_000);
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_OVERSIZED_TOKEN;
      else process.env.SLOP_TEST_OVERSIZED_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("accepts UTF-8 BOM and inline YAML comments in SKILL.md frontmatter", async () => {
    const scratch = makeCommittedSkillRepo(
      [
        "\uFEFF---",
        "name: slop-contributor # global contributor skill",
        'description: "Valid contributor skill with # inside quotes" # summary comment',
        "metadata: # optional metadata block",
        "  author: slopdotcash # organization",
        "  version: '1.2.0' # semantic version",
        "---",
        "",
        "# Slop Contributor",
        "",
      ].join("\n"),
    );

    try {
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      const payload = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: {
          readonly skills: readonly {
            readonly name: string;
            readonly description: string;
            readonly author: string | null;
            readonly version: string | null;
          }[];
        };
      };
      expect(payload.ok).toBe(true);
      expect(payload.data.skills[0]).toMatchObject({
        name: "slop-contributor",
        description: "Valid contributor skill with # inside quotes",
        author: "slopdotcash",
        version: "1.2.0",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
