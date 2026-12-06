import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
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
  };
}

describe("publish-skill empty --out validation", () => {
  test("rejects empty and whitespace-only --out values with exit code 2 before writing or publishing", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-empty-out-"));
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
      const before = fs.readdirSync(scratch).sort();

      for (const argv of [
        ["publish-skill", "package", "--skill", "slop-contributor", "--out", "", "--json"],
        ["publish-skill", "package", "--skill", "slop-contributor", "--out=", "--json"],
        ["publish-skill", "package", "--skill", "slop-contributor", "-o", "", "--json"],
        ["publish-skill", "package", "--skill", "slop-contributor", "--out", "   ", "--json"],
        ["publish-skill", "package", "--skill", "slop-contributor", "--out", "", "--dry-run", "--json"],
        [
          "publish-skill",
          "publish",
          "--skill",
          "slop-contributor",
          "--registry",
          "clawhub",
          "--token-env",
          "SLOP_TEST_PUBLISH_EMPTY_OUT_TOKEN",
          "--out",
          "",
          "--json",
        ],
        [
          "publish-skill",
          "publish",
          "--skill",
          "slop-contributor",
          "--registry",
          "clawhub",
          "--token-env",
          "SLOP_TEST_PUBLISH_EMPTY_OUT_TOKEN",
          "--out",
          " ",
          "--dry-run",
          "--json",
        ],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "publish-skill",
          error: "--out must not be empty.",
        });
      }
      expect(fs.readdirSync(scratch).sort()).toEqual(before);

      const packaged = path.join(scratch, "packaged");
      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", packaged, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      expect(fs.readdirSync(packaged).length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
