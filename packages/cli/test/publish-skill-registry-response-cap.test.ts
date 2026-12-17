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
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-response-cap-"));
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
  return scratch;
}

async function publishAgainst(body: string): Promise<{ readonly code: number; readonly out: string }> {
  const scratch = makeCommittedSkillRepo();
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const previousToken = process.env.SLOP_TEST_REGISTRY_TOKEN;
  process.env.SLOP_TEST_REGISTRY_TOKEN = "test-token";
  try {
    const port = (server.address() as AddressInfo).port;
    const rec = createRecorder();
    const code = await runCli({
      argv: [
        "publish-skill",
        "publish",
        "--skill",
        "slop-contributor",
        "--registry",
        `http://127.0.0.1:${String(port)}/api`,
        "--token-env",
        "SLOP_TEST_REGISTRY_TOKEN",
        "--json",
      ],
      commands,
      rootDir: scratch,
      cwd: scratch,
      io: rec.io,
    });
    return { code, out: rec.out() };
  } finally {
    if (previousToken === undefined) delete process.env.SLOP_TEST_REGISTRY_TOKEN;
    else process.env.SLOP_TEST_REGISTRY_TOKEN = previousToken;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe("publish-skill registry response size", () => {
  test("a huge registry response is truncated in the receipt instead of echoed whole", async () => {
    const { code, out } = await publishAgainst(JSON.stringify({ ok: true, blob: "x".repeat(200_000) }));
    expect(code).toBe(0);
    expect(out.length).toBeLessThan(5_000);
    const payload = JSON.parse(out) as {
      readonly data: { readonly receipts: readonly { readonly published: boolean; readonly httpStatus: number; readonly response: unknown }[] };
    };
    expect(payload.data.receipts[0]?.published).toBe(true);
    expect(payload.data.receipts[0]?.httpStatus).toBe(200);
    expect(typeof payload.data.receipts[0]?.response).toBe("string");
    expect(String(payload.data.receipts[0]?.response)).toContain("truncated");
  });

  test("a small registry JSON response is still carried in the receipt as parsed JSON", async () => {
    const { code, out } = await publishAgainst(JSON.stringify({ ok: true, id: "skill-1" }));
    expect(code).toBe(0);
    const payload = JSON.parse(out) as {
      readonly data: { readonly receipts: readonly { readonly response: unknown }[] };
    };
    expect(payload.data.receipts[0]?.response).toEqual({ ok: true, id: "skill-1" });
  });
});
