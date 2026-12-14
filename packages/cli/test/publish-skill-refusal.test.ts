import { execFileSync } from "node:child_process";
import fs from "node:fs";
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

describe("publish-skill refusal side effects", () => {
  test("does not write --out packages when live publish refuses for missing token or working-tree edits", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-refusal-"));
    const prevToken = process.env.SLOP_TEST_PUBLISH_REFUSAL_TOKEN;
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

      delete process.env.SLOP_TEST_PUBLISH_REFUSAL_TOKEN;
      const missingTokenOut = path.join(scratch, "out-missing-token");
      const missingToken = createRecorder();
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
            "SLOP_TEST_PUBLISH_REFUSAL_TOKEN",
            "--out",
            missingTokenOut,
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: missingToken.io,
        }),
      ).toBe(1);
      expect(missingToken.out()).toContain("SLOP_TEST_PUBLISH_REFUSAL_TOKEN");
      expect(fs.existsSync(missingTokenOut)).toBe(false);

      fs.writeFileSync(
        path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
        '---\nname: slop-contributor\ndescription: "Modified working-tree skill"\n---\n\n# Slop\n',
      );
      process.env.SLOP_TEST_PUBLISH_REFUSAL_TOKEN = "test-registry-secret";
      const workingTreeOut = path.join(scratch, "out-working-tree");
      const workingTree = createRecorder();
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
            "SLOP_TEST_PUBLISH_REFUSAL_TOKEN",
            "--out",
            workingTreeOut,
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: workingTree.io,
        }),
      ).toBe(1);
      expect(workingTree.out()).toContain("working-tree");
      expect(fs.existsSync(workingTreeOut)).toBe(false);
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_REFUSAL_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_REFUSAL_TOKEN = prevToken;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
  test("refuses duplicate frontmatter keys instead of taking the last value", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-duplicate-"));
    try {
      fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
        "---\nname: not-the-skill\nname: slop-contributor\ndescription: \"Valid contributor skill\"\n---\n\n# Slop\n",
      );
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
      const recorder = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: recorder.io,
        }),
      ).not.toBe(0);
      expect(recorder.out() + recorder.err()).toContain("Duplicate key in SKILL.md frontmatter: name");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
  test("refuses a plain frontmatter scalar YAML would not read as that string", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-plain-"));
    try {
      fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
      execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
      fs.writeFileSync(
        path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
        "---\nname: slop-contributor\ndescription: \"Valid contributor skill\"\n---\n\n# Slop\n",
      );
      execFileSync("git", ["add", "-A"], { cwd: scratch });
      execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
      for (const description of ["Use: this skill", "Use:\tthis skill", "[draft] skill", "*alias", "true", "123", "0123", "-01", "1.5", "1.", ".5", "null", "~"]) {
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          `---\nname: slop-contributor\ndescription: ${description}\n---\n\n# Slop\n`,
        );
        const recorder = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: recorder.io,
          }),
        ).not.toBe(0);
        expect(recorder.out() + recorder.err()).toContain("Invalid frontmatter value");
      }
      for (const description of ["\"Use: this skill\"", ".", "+.", "-."]) {
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          `---\nname: slop-contributor\ndescription: ${description}\n---\n\n# Slop\n`,
        );
        const recorder = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "validate", "--skill", "slop-contributor", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: recorder.io,
          }),
        ).toBe(0);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

});
