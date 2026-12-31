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

describe("shellDeletes privilege wrappers", () => {
  it("counts the command gosu, su-exec, setpriv and chpst run after them", () => {
    expect(shellDeletes("gosu root rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("su-exec root rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("setpriv --reuid=0 --clear-groups rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("setpriv --reuid 0 rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("chpst -u root rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("chpst -L /tmp/lock rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("chpst -b argv0 rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("chpst -C /tmp rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("chpst -n 5 rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("gosu root echo ok", "/repo")).toEqual([]);
  });
});
