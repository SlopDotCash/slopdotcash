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

describe("shellWrites ar", () => {
  it("counts the archive an ar command creates or rewrites in place", () => {
    expect(shellWrites("ar rcs gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar -rcs gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar q gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar d gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar m gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar s gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar ra member.o gen/lib.a other.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar dN 1 gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar --plugin foo rcs gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar rcs --plugin foo gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar rcs -l deptext gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar rcsl deptext gen/lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("cd gen && ar rcs lib.a member.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
  });

  it("counts the members an ar extraction writes, and where", () => {
    expect(shellWrites("ar x lib.a member.o", "/repo")).toEqual(["/repo/member.o"]);
    expect(shellWrites("ar x --output=gen lib.a member.o", "/repo")).toEqual(["/repo/gen/member.o"]);
    expect(shellWrites("ar x lib.a --output gen member.o", "/repo")).toEqual(["/repo/gen/member.o"]);
    expect(shellWrites("ar x --output=gen lib.a", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count ar reading an archive", () => {
    expect(shellWrites("ar t gen/lib.a", "/repo")).toEqual([]);
    expect(shellWrites("ar p gen/lib.a member.o", "/repo")).toEqual([]);
    expect(shellWrites("ar ts gen/lib.a", "/repo")).toEqual([]);
    expect(shellWrites("ar --help", "/repo")).toEqual([]);
    expect(shellWrites("ar -M", "/repo")).toEqual([]);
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
