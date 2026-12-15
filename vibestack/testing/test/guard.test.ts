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

describe("shellWrites creation commands", () => {
  it("counts the entries mkdir, mkfifo and mknod create", () => {
    expect(shellWrites("mkdir -p gen/newdir", "/repo")).toEqual(["/repo/gen/newdir"]);
    expect(shellWrites("mkdir -pm755 gen/a test/traces/b", "/repo")).toEqual(["/repo/gen/a", "/repo/test/traces/b"]);
    expect(shellWrites("mkdir --par --mo=755 gen/a", "/repo")).toEqual(["/repo/gen/a"]);
    expect(shellWrites("mkdir gen/a -p", "/repo")).toEqual(["/repo/gen/a"]);
    expect(shellWrites("mkdir -- -p", "/repo")).toEqual(["/repo/-p"]);
    expect(shellWrites("mkfifo -m 600 test/traces/pipe", "/repo")).toEqual(["/repo/test/traces/pipe"]);
    expect(shellWrites("mknod gen/node p", "/repo")).toEqual(["/repo/gen/node"]);
    expect(shellWrites("mknod gen/node c 1 3", "/repo")).toEqual(["/repo/gen/node"]);
    expect(shellWrites("sudo mkdir gen/a", "/repo")).toEqual(["/repo/gen/a"]);
    expect(shellWrites("cd gen && mkdir a", "/repo")).toEqual(["/repo/gen/a"]);
  });

  it("counts the name mktemp creates", () => {
    expect(shellWrites("mktemp test/traces/run.XXXXXX", "/repo")).toEqual(["/repo/test/traces/run.XXXXXX"]);
    expect(shellWrites("mktemp -p gen run.XXXXXX", "/repo")).toEqual(["/repo/gen/run.XXXXXX"]);
    expect(shellWrites("mktemp --tmpdir=gen", "/repo")).toEqual(["/repo/gen/tmp.XXXXXXXXXX"]);
    expect(shellWrites("mktemp --suffix=.json gen/lock.XXX", "/repo")).toEqual(["/repo/gen/lock.XXX.json"]);
    expect(shellWrites("mktemp -d gen/dir.XXXXXX", "/repo")).toEqual(["/repo/gen/dir.XXXXXX"]);
  });

  it("does not count commands the tool would reject or a mktemp dry run", () => {
    expect(shellWrites("mkdir --bogus gen/a", "/repo")).toEqual([]);
    expect(shellWrites("mkdir --help", "/repo")).toEqual([]);
    expect(shellWrites("mknod gen/node x 1 2", "/repo")).toEqual([]);
    expect(shellWrites("mknod gen/node c 1", "/repo")).toEqual([]);
    expect(shellWrites("mktemp -u test/traces/run.XXXXXX", "/repo")).toEqual([]);
    expect(shellWrites("mktemp", "/repo")).toEqual([]);
    expect(shellWrites("mktemp spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("mktemp --tmpdir gen/run.XXXXXX", "/repo")).toEqual([]);
  });
});
