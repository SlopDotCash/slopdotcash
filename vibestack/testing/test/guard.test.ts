import { describe, expect, it } from "vitest";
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

describe("git global options", () => {
  it("does not let a global option's value hide the subcommand", () => {
    expect(shellDeletes("git --git-dir /repo/.git rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("git --work-tree /other rm test/x.test.ts", "/repo")).toEqual(["/other/test/x.test.ts"]);
    expect(shellDeletes("git --work-tree=/other rm test/x.test.ts", "/repo")).toEqual(["/other/test/x.test.ts"]);
    expect(shellDeletes("git -C sub --work-tree rel rm test/x.test.ts", "/repo")).toEqual(["/repo/sub/rel/test/x.test.ts"]);
    expect(shellDeletes("git --work-tree rel -C sub rm test/x.test.ts", "/repo")).toEqual(["/repo/sub/rel/test/x.test.ts"]);
    expect(shellDeletes("git --namespace ns -c user.name=x rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("git --git-dir=/repo/.git rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("git -C sub rm test/x.test.ts", "/repo")).toEqual(["/repo/sub/test/x.test.ts"]);
    expect(shellDeletes("git -Csub rm test/x.test.ts", "/repo")).toEqual(["/repo/sub/test/x.test.ts"]);
    expect(shellDeletes("git --git-dir /repo/.git status", "/repo")).toEqual([]);
  });

  it("asks before a temporary worktree behind a global option", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    expect(kind("git --git-dir /repo/.git worktree add /tmp/wt")).toBe("deny");
    expect(kind("git --work-tree /other worktree add /tmp/wt")).toBe("deny");
  });
});
