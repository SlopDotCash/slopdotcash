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

describe("shellWrites 7z commands", () => {
  it("counts the archive an add, update, delete, or rename command writes", () => {
    expect(shellWrites("7z a gen/x.7z src", "/repo")).toEqual(["/repo/gen/x.7z"]);
    expect(shellWrites("7z u -tzip gen/x.zip src", "/repo")).toEqual(["/repo/gen/x.zip"]);
    expect(shellWrites("7za d gen/x.7z member", "/repo")).toEqual(["/repo/gen/x.7z"]);
    expect(shellWrites("7zz rn gen/x.7z old new", "/repo")).toEqual(["/repo/gen/x.7z"]);
    expect(shellWrites("7z a -- -gen.7z src", "/repo")).toEqual(["/repo/-gen.7z"]);
  });
  it("counts extraction members under the output directory", () => {
    expect(shellWrites("7z x /tmp/a.7z -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("7z x /tmp/a.7z spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("7z x /tmp/a.7z -ospec lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("7z e /tmp/a.7z -ospec nested/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("7z x /tmp/a.7z -i!spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("7z x /tmp/a.7z ../spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });
  it("does not count listing, testing, or stdout extraction", () => {
    expect(shellWrites("7z l /tmp/a.7z", "/repo")).toEqual([]);
    expect(shellWrites("7z t /tmp/a.7z", "/repo")).toEqual([]);
    expect(shellWrites("7z a -so -si < src", "/repo")).toEqual([]);
    expect(shellWrites("7z x /tmp/a.7z -so > out.txt", "/repo")).toEqual(["/repo/out.txt"]);
  });
});
