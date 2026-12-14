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

describe("shellDeletes git clean", () => {
  it("counts the pathspecs of a forced git clean as deletes", () => {
    expect(shellDeletes("git clean -f apps/x/test/new.test.ts", "/repo")).toEqual(["/repo/apps/x/test/new.test.ts"]);
    expect(shellDeletes("git clean -fd apps/x/test", "/repo")).toEqual(["/repo/apps/x/test"]);
    expect(shellDeletes("git clean --force -e '*.log' -- apps/x/test/new.test.ts", "/repo")).toEqual(["/repo/apps/x/test/new.test.ts"]);
    expect(shellDeletes("git -C apps clean -f x/test/new.test.ts", "/repo")).toEqual(["/repo/apps/x/test/new.test.ts"]);
  });
  it("does not count a dry run or an unforced git clean as deletes", () => {
    expect(shellDeletes("git clean -n apps/x/test/new.test.ts", "/repo")).toEqual([]);
    expect(shellDeletes("git clean --dry-run -f apps/x/test/new.test.ts", "/repo")).toEqual([]);
    expect(shellDeletes("git clean apps/x/test/new.test.ts", "/repo")).toEqual([]);
  });
  it("asks before a forced git clean removes recorded evidence", () => {
    expect(decide({ tool: "Bash", command: "git clean -f apps/x/test/traces/run.json", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "git clean -n apps/x/test/traces/run.json", cwd: "/repo" }).kind).toBe("allow");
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
