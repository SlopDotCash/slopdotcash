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
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-response-limit-"));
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

describe("publish-skill registry response size limit", () => {
  test("bounds an oversized registry response in the receipt without failing the publish", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_PUBLISH_RESPONSE_LIMIT_TOKEN;
    const server = createServer((req, res) => {
      if ((req.url ?? "").startsWith("/small")) {
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ published: true }));
        return;
      }
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, pad: "x".repeat(1_100_000), tail: "TAIL-MARKER" }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_LIMIT_TOKEN = "test-token";
      const publish = async (registryPath: string) => {
        const rec = createRecorder();
        const code = await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "slop-contributor",
            "--registry",
            `http://127.0.0.1:${String(address.port)}${registryPath}`,
            "--token-env",
            "SLOP_TEST_PUBLISH_RESPONSE_LIMIT_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        return { code, rec };
      };

      const huge = await publish("/v1/skills");
      expect(huge.code).toBe(0);
      expect(huge.rec.out()).not.toContain("TAIL-MARKER");
      expect(huge.rec.out().length).toBeLessThan(20_000);
      const hugePayload = JSON.parse(huge.rec.out()) as {
        readonly ok: boolean;
        readonly data: {
          readonly receipts: readonly {
            readonly published: boolean;
            readonly httpStatus: number;
            readonly response: { readonly truncated: boolean; readonly preview: string };
          }[];
        };
      };
      expect(hugePayload.ok).toBe(true);
      expect(hugePayload.data.receipts[0]?.published).toBe(true);
      expect(hugePayload.data.receipts[0]?.httpStatus).toBe(201);
      expect(hugePayload.data.receipts[0]?.response.truncated).toBe(true);
      expect(hugePayload.data.receipts[0]?.response.preview.length).toBeLessThanOrEqual(500);

      const small = await publish("/small/skills");
      expect(small.code).toBe(0);
      const smallPayload = JSON.parse(small.rec.out()) as {
        readonly data: { readonly receipts: readonly { readonly response: unknown }[] };
      };
      expect(smallPayload.data.receipts[0]?.response).toEqual({ published: true });
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_RESPONSE_LIMIT_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_RESPONSE_LIMIT_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
