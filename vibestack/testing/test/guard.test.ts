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

describe("shellDeletes namespace wrappers", () => {
  it("counts the command unshare and nsenter run after them", () => {
    expect(shellDeletes("unshare -rm rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("unshare --map-root-user rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("unshare --propagation private -m rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("nsenter -t 1 -m rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("nsenter --target=1 --all rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("nsenter -t 1 -W rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("nsenter -t 1 --wdns rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("unshare --map-user 0 rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("unshare --map-groups 0,1000,1 --boottime 5 rm test/x.test.ts", "/repo")).toEqual(["/repo/test/x.test.ts"]);
    expect(shellDeletes("unshare -rm echo ok", "/repo")).toEqual([]);
  });
});
