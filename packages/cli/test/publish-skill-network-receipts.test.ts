import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("publish-skill network failure receipts", () => {
  test("a dropped connection mid-publish still returns receipts of skills already published", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-network-"));
    const prevToken = process.env.SLOP_TEST_PUBLISH_NETWORK_TOKEN;
    let posts = 0;
    const server = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        posts += 1;
        if (posts === 1) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        req.socket.destroy();
      });
    });
    try {
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      for (const name of ["slop", "slop-contributor", "slop-maintainer"]) {
        fs.mkdirSync(path.join(scratch, "skills", name), { recursive: true });
        fs.writeFileSync(
          path.join(scratch, "skills", name, "SKILL.md"),
          `---\nname: ${name}\ndescription: "Valid ${name} skill"\n---\n\n# ${name}\n`,
        );
      }
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });

      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
      const registryUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/publish`;
      process.env.SLOP_TEST_PUBLISH_NETWORK_TOKEN = "test-token";
      const rec = createRecorder();
      expect(
        await runCli({
          argv: [
            "publish-skill",
            "publish",
            "--skill",
            "all",
            "--registry",
            registryUrl,
            "--token-env",
            "SLOP_TEST_PUBLISH_NETWORK_TOKEN",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(1);
      const parsed = JSON.parse(rec.out()) as {
        ok: boolean;
        error: string;
        data: { receipts: readonly { name: string; published: boolean }[] };
      };
      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain("slop-contributor");
      expect(parsed.data.receipts).toHaveLength(1);
      expect(parsed.data.receipts[0]).toMatchObject({ name: "slop", published: true });
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_NETWORK_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_NETWORK_TOKEN = prevToken;
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
