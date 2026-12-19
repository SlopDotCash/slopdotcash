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

describe("shellDeletes destructive verbs", () => {
  it("counts every verb that deletes or empties a file, past its value options", () => {
    const cases: [string, string[]][] = [
      ["rm -rf test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["unlink test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["rmdir test/empty", ["/repo/test/empty"]],
      ["shred test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["shred -n 3 -z -u test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["shred --iterations=2 --size 4096 test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["truncate -s 0 test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["truncate --size=0 test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["truncate -r reference.txt test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["dd if=/dev/zero of=test/a.test.ts bs=1 count=1", ["/repo/test/a.test.ts"]],
      ["find test -name '*.test.ts' -delete", ["/repo/test"]],
      ["find test -type f -exec rm {} +", ["/repo/test"]],
      ["find -L test -delete", ["/repo/test"]],
      ["git clean -fd test", ["/repo/test"]],
      ["git clean --force -d -- test", ["/repo/test"]],
      ["git clean -fdx -e keep.txt test", ["/repo/test"]],
      ["find test -type f -exec truncate -s 0 {} +", ["/repo/test"]],
      ["find test -type d -execdir rmdir {} +", ["/repo/test"]],
      ["find test -type f -exec dd if=/dev/zero of={} bs=1 count=1 +", ["/repo/test"]],
      ["find test -type f -exec sudo rm {} +", ["/repo/test"]],
      ["find test -type f -exec sudo -n shred {} +", ["/repo/test"]],
      ["git clean --forc -d test", ["/repo/test"]],
      ["git clean --f -d test", ["/repo/test"]],
      ["git clean --forc --exc keep.txt test", ["/repo/test"]],
      // -e takes the next word as its pattern even when that was meant as the pathspec, so
      // git deletes under "." and the guard conservatively counts the whole tree.
      ["git clean -f -e test", ["/repo"]],
      ["sudo shred test/a.test.ts", ["/repo/test/a.test.ts"]],
      ["cd test && shred a.test.ts", ["/repo/test/a.test.ts"]],
    ];
    for (const [command, expected] of cases) expect(shellDeletes(command, "/repo")).toEqual(expected);
  });

  it("counts nothing for a verb that only reads, lists or dry-runs", () => {
    const cases = [
      "find test -name '*.test.ts'",
      "find test -type f -exec cat {} +",
      "git clean -n test",
      "git clean -fdn test",
      "git clean test",
      "git clean --forc --dry test",
      "git clean --force --dry-r test",
      "git clean --forceful -d test",
      "find test -type f -exec dd if={} of=/tmp/x +",
      "dd if=test/a.test.ts of=/tmp/x",
      "echo shred test/a.test.ts",
    ];
    for (const command of cases) expect(shellDeletes(command, "/repo")).toEqual([]);
  });
});
