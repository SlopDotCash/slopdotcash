import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decide, shellDeletes, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("version-control restores", () => {
  it("counts the paths a restore or checkout names as writes, in every tool's spelling", () => {
    const writes = shellWrites;
    const cases: [string, string[]][] = [
      ["git checkout -- gen/f", ["/repo/gen/f"]],
      ["git checkout HEAD -- gen/f spec/lock.json", ["/repo/gen/f", "/repo/spec/lock.json"]],
      ["git -C sub checkout -- ../gen/f", ["/repo/gen/f"]],
      ["git restore --source=HEAD~1 gen/f", ["/repo/gen/f"]],
      ["git restore -s HEAD gen/f", ["/repo/gen/f"]],
      ["git restore --worktree --staged gen/f", ["/repo/gen/f"]],
      ["git restore ':(top)gen/f'", ["/repo/gen/f"]],
      ["git checkout-index --force --prefix=out/ gen/f", ["/repo/out/gen/f"]],
      ["git stash push -m wip -- gen/f", ["/repo/gen/f"]],
      ["git submodule update --init -- sub", ["/repo/sub"]],
      ["hg revert --no-backup gen/f", ["/repo/gen/f"]],
      ["hg revert -I gen/f", ["/repo/gen/f"]],
      ["hg shelve --name wip gen/f", ["/repo/gen/f"]],
      ["svn revert -R gen", ["/repo/gen"]],
      ["svn up -r 42 gen/f", ["/repo/gen/f"]],
      ["svn switch https://example.com/repo/trunk gen", ["/repo/gen"]],
      ["svn resolve --accept theirs-full gen/f", ["/repo/gen/f"]],
      ["jj restore --from @- gen/f", ["/repo/gen/f"]],
      ["darcs revert gen/f", ["/repo/gen/f"]],
    ];
    for (const [command, expected] of cases) expect(writes(command, "/repo")).toEqual(expected);
  });

  it("counts the paths a version-control removal names as deletes", () => {
    const deletes = shellDeletes;
    expect(deletes("git worktree remove --force test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(deletes("hg purge test", "/repo")).toEqual(["/repo/test"]);
    expect(deletes("svn cleanup --remove-unversioned test", "/repo")).toEqual(["/repo/test"]);
    expect(deletes("git --git-dir=.git rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
  });

  it("does not count whole-tree, index-only or dry-run spellings", () => {
    const writes = shellWrites, deletes = shellDeletes;
    for (const command of [
      "git checkout main", "git checkout -b feature/x", "git switch -f main",
      "git restore --staged gen/f", "git restore -S gen/f", "git reset --hard HEAD",
      "git status -- gen/f", "git stash pop", "git pull",
      "git checkout-index --temp -- gen/f", "git restore ':!gen/f'",
      "hg revert --dry-run gen/f", "hg update -C tip", "svn cleanup gen",
      "svn resolve --accept working gen/f", "jj undo",
    ]) expect(writes(command, "/repo")).toEqual([]);
    for (const command of ["hg purge --print test", "git rm --cached test/x.test.ts", "git rm -n test/x.test.ts", "git worktree list"]) {
      expect(deletes(command, "/repo")).toEqual([]);
    }
  });

  it("refuses a restore of an owned file and asks before one over recorded evidence", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-vcs-"));
    for (const dir of [".git", "gen", "spec", "test/traces"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
    for (const file of ["package.json", "gen/package.json", "spec/lock.json"]) fs.writeFileSync(path.join(root, file), "x");
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
    expect(kind("git restore spec/lock.json")).toBe("deny");
    expect(kind("git checkout HEAD -- gen/f")).toBe("deny");
    expect(kind("hg revert spec/lock.json")).toBe("deny");
    expect(kind("svn update test/traces/run.json")).toBe("ask");
    expect(kind("git worktree remove test/traces")).toBe("ask");
    expect(kind("git restore src/ok.txt")).toBe("allow");
    expect(kind("git checkout main")).toBe("allow");
    expect(kind("git restore --staged spec/lock.json")).toBe("allow");
  });
});
