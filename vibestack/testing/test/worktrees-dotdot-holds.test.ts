import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { worktreesCommand } from "../../worktrees.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function git(cwd: string, args: string[]): void {
  execFileSync("git", args, { cwd, stdio: "ignore" });
}

describe("worktree holds", () => {
  it("keeps a parent whose nested worktree sits under a ..foo directory", async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-worktrees-dotdot-")));
    tempDirs.push(root);
    const main = path.join(root, "main");
    fs.mkdirSync(main);
    git(main, ["init", "-b", "main"]);
    git(main, ["config", "user.email", "test@example.com"]);
    git(main, ["config", "user.name", "Test"]);
    fs.writeFileSync(path.join(main, ".gitignore"), "..foo/\n");
    fs.writeFileSync(path.join(main, "file.txt"), "one\n");
    git(main, ["add", "."]);
    git(main, ["commit", "-m", "one"]);
    const parent = path.join(root, "parent");
    git(main, ["worktree", "add", "-b", "parent", parent]);
    fs.mkdirSync(path.join(parent, "..foo"));
    git(main, ["worktree", "add", "-b", "inner", path.join(parent, "..foo", "inner")]);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await worktreesCommand(main, ["--json"]);
      const report = JSON.parse(String(log.mock.calls[0]?.[0])) as { worktrees: { branch?: string; class: string }[] };
      expect(report.worktrees.find((worktree) => worktree.branch === "parent")?.class).toBe("holds");
    } finally {
      log.mockRestore();
    }
  });
});
