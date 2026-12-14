import { fileURLToPath } from "node:url";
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

describe("command wrappers", () => {
  it("reads the command flock, taskset, doas and pkexec run, past their options and operands", () => {
    const deletes = (command: string) => shellDeletes(command, "/repo");
    expect(deletes("doas rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("doas -u root rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("doas -C /etc/doas.conf -n rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("pkexec rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("pkexec --user root rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock /tmp/x.lock rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock -w 5 /tmp/x.lock rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock --timeout 5 -- /tmp/x.lock rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("taskset 0x1 rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("taskset -c 0,3 rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("doas flock /tmp/x.lock rm test/a.test.ts")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("pkexec tee gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("reads the command string flock -c and --command run through the shell", () => {
    const deletes = (command: string) => shellDeletes(command, "/repo");
    expect(deletes("flock -c 'rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock /tmp/x.lock -c 'rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock /tmp/x.lock --command 'rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock --command 'rm test/a.test.ts' /tmp/x.lock")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock /tmp/x.lock --command='rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock --command='rm test/a.test.ts' /tmp/x.lock")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("flock -w 5 /tmp/x.lock -c 'rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(deletes("doas flock /tmp/x.lock -c 'rm test/a.test.ts'")).toEqual(["/repo/test/a.test.ts"]);
    expect(shellWrites("flock /tmp/x.lock -c 'tee spec/lock.json'", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("flock /tmp/x.lock -c 'echo x > spec/lock.json'", "/repo")).toEqual(["/repo/spec/lock.json"]);
    const root = fileURLToPath(new URL("../../../", import.meta.url));
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
    expect(kind("flock /tmp/x.lock -c 'rm test/a.test.ts'")).toBe("ask");
    expect(kind("flock /tmp/x.lock -c 'tee spec/lock.json'")).toBe("deny");
    expect(kind("flock /tmp/x.lock -c 'ls -la'")).toBe("allow");
    expect(kind("flock -c 'ls -la'")).toBe("allow");
    expect(kind("flock -c")).toBe("allow");
    expect(kind("flock /tmp/x.lock -c")).toBe("allow");
    expect(kind("flock /tmp/x.lock echo -c 'rm test/a.test.ts'")).toBe("allow");
  });

  it("leaves a wrapper with no command, or a benign one, alone", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    expect(kind("doas ls -la")).toBe("allow");
    expect(kind("pkexec ls")).toBe("allow");
    expect(kind("flock /tmp/x.lock ls")).toBe("allow");
    expect(kind("flock -x 200")).toBe("allow");
    expect(kind("taskset -p 123")).toBe("allow");
    expect(kind("taskset -pc 0,3 123")).toBe("allow");
    expect(kind("taskset -c 0 ls")).toBe("allow");
  });
});
