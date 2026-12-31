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

describe("xargs and flock wrappers", () => {
  it("counts deletes and writes run through xargs", () => {
    expect(shellDeletes("xargs rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("xargs -0 -n 1 rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("xargs tee gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("xargs --replace rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("xargs --eof rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("xargs echo test/a.test.ts", "/repo")).toEqual([]);
  });

  it("counts deletes and writes run through flock's lock file", () => {
    expect(shellDeletes("flock /tmp/lock rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("flock -x -w 5 /tmp/lock rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("flock -- /tmp/lock tee gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("flock 200", "/repo")).toEqual([]);
    expect(shellDeletes("flock /tmp/lock -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("flock /tmp/lock --command 'tee gen/f'", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("flock -x /tmp/lock -c 'echo ok'", "/repo")).toEqual([]);
  });
});
