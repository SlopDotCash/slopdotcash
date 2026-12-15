import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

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

describe("shellWrites git restore and checkout paths", () => {
  it("counts restore worktree pathspecs as writes", () => {
    expect(shellWrites("git restore gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git restore --source=HEAD~1 -- gen/f.ts src/a.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/src/a.ts"]);
    expect(shellWrites("git restore -s HEAD gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git -C sub restore gen/f.ts", "/repo")).toEqual(["/repo/sub/gen/f.ts"]);
    expect(shellWrites("git restore --staged --worktree gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git restore --stag --workt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git restore ':(exclude)gen/f.ts' src/a.ts", "/repo")).toEqual(["/repo/src/a.ts"]);
  });
  it("does not count a staged-only restore as a write", () => {
    expect(shellWrites("git restore --staged gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("git restore -S gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("git restore --staged --pathspec-from-file=list.txt", "/repo")).toEqual([]);
  });
  it("counts checkout pathspecs, not a branch switch", () => {
    expect(shellWrites("git checkout HEAD -- gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git checkout -- gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git checkout HEAD gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("git checkout main", "/repo")).toEqual([]);
    expect(shellWrites("git checkout -b feature", "/repo")).toEqual([]);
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
