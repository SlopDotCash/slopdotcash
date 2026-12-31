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

  it("resolves a chdir-wrapped command's operands where it runs", () => {
    expect(shellWrites("env -C gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env --chdir=gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("env --chdir gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellDeletes("sudo -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellWrites("env -C gen echo x > f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("env -iC gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env -iCgen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("sudo -nD gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellDeletes("sudo -nu root -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellWrites("env -uC tee f", "/repo")).toEqual(["/repo/f"]);
    expect(shellDeletes("sudo -uD rm x.test.ts", "/repo")).toEqual(["/repo/x.test.ts"]);
    expect(shellDeletes("env -C gen -C test/traces rm x.test.ts", "/repo")).toEqual(["/repo/test/traces/x.test.ts"]);
    expect(shellWrites("env --chdir=gen --chdir test tee f", "/repo")).toEqual(["/repo/test/f"]);
    expect(shellDeletes("sudo -D gen -D test rm x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellWrites("env --chd gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env --chd=gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env --c gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("env --uns FOO -C gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellWrites("sudo --chd gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sudo --chd=gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env --ignore-signal tee f", "/repo")).toEqual(["/repo/f"]);
    expect(shellDeletes("env -C gen --block-signal rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellWrites("env --ignore-signal=PIPE tee f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("env --ignore-s tee f", "/repo")).toEqual(["/repo/f"]);
    expect(shellWrites("env --default-signal tee f", "/repo")).toEqual(["/repo/f"]);
    expect(shellDeletes("sudo -R /chroot -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellDeletes("sudo -a askpass -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellDeletes("sudo -c class -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
    expect(shellDeletes("sudo -T 30 -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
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

describe("nested wrappers", () => {
  it("resolves operands where the innermost env or sudo chdirs, relative to the outer one", () => {
    expect(shellWrites("env -C gen env -C sub tee f", "/repo")).toEqual(["/repo/gen/sub/f"]);
    expect(shellWrites("env -C gen sudo -D sub tee f", "/repo")).toEqual(["/repo/gen/sub/f"]);
    expect(shellDeletes("sudo -D gen env -C sub rm x.test.ts", "/repo")).toEqual(["/repo/gen/sub/x.test.ts"]);
    expect(shellWrites("env -C gen env tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("env -C gen env -C /elsewhere tee f", "/repo")).toEqual(["/elsewhere/f"]);
    expect(shellWrites("nice env -C gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("nice -n 5 env -C gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("command env -C gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("exec -a name env -C gen tee f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellDeletes("nohup sudo -D gen rm x.test.ts", "/repo")).toEqual(["/repo/gen/x.test.ts"]);
  });
});
