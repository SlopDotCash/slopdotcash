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

describe("shellWrites rzip", () => {
  it("counts the files an rzip run writes", () => {
    expect(shellWrites("rzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -9 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -0 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -f gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -k -P gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -fk9 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("rzip -d gen/a.txt.rz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("runzip gen/a.txt.rz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("rzip -o gen/out.rz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.rz"]);
    expect(shellWrites("rzip -ogen/out.rz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.rz"]);
    expect(shellWrites("rzip -d -o gen/out.txt gen/a.txt.rz", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("rzip gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz", "/repo/gen/b.txt.rz"]);
    expect(shellWrites("rzip -d gen/a.txt.rz gen/b.txt.rz", "/repo")).toEqual(["/repo/gen/a.txt", "/repo/gen/b.txt"]);
    expect(shellWrites("rzip -S .rzx gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rzx"]);
    expect(shellWrites("rzip -S.rzx gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rzx"]);
    expect(shellWrites("rzip -d -S .rzx gen/a.txt.rz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("rzip gen/a.txt -f", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("npx rzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("pnpm exec rzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("/usr/bin/rzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
    expect(shellWrites("cd gen && rzip a.txt", "/repo")).toEqual(["/repo/gen/a.txt.rz"]);
  });

  it("does not count rzip runs that write no named file", () => {
    expect(shellWrites("rzip", "/repo")).toEqual([]);
    expect(shellWrites("rzip -", "/repo")).toEqual([]);
    expect(shellWrites("rzip -h gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -V", "/repo")).toEqual([]);
    expect(shellWrites("rzip -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -- gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -o gen/out.rz gen/a.txt gen/b.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -o - gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("rzip -o", "/repo")).toEqual([]);
    expect(shellWrites("rzip -S", "/repo")).toEqual([]);
    expect(shellWrites("rzip -S a/b gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo rzip gen/a.txt", "/repo")).toEqual([]);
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
