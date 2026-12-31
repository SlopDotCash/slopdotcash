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

describe("shellDeletes wrappers", () => {
  it("counts a delete run through pkexec, runuser, busybox or toybox", () => {
    expect(shellDeletes("pkexec rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("pkexec --user root rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("runuser -u root -- rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("runuser --user root -g wheel rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("busybox rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("toybox rm test/a.test.ts", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("busybox tee gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("busybox echo ok", "/repo")).toEqual([]);
  });

  it("counts a delete in a runuser -c script, like the positional form", () => {
    expect(shellDeletes("runuser -u root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("runuser root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("runuser -l root --command 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("runuser -s /bin/bash -u root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("runuser -u root -c 'echo x > gen/f'", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("runuser -u root -c 'echo ok'", "/repo")).toEqual([]);
  });

  it("counts a delete in a su -c script, like the runuser form", () => {
    expect(shellDeletes("su -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("su root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("su - root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("su -l root --command='rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("su -s /bin/bash root -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellDeletes("sudo su -c 'rm test/a.test.ts'", "/repo")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("su root -c 'echo x > gen/f'", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("su root", "/repo")).toEqual([]);
    expect(shellDeletes("su -c 'echo ok'", "/repo")).toEqual([]);
  });
});
