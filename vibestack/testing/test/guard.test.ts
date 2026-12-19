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

describe("shellWrites astyle", () => {
  it("counts the files an astyle run formats in place and their backups", () => {
    expect(shellWrites("astyle gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle gen/a.cpp gen/b.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig", "/repo/gen/b.cpp", "/repo/gen/b.cpp.orig"]);
    expect(shellWrites("astyle --style=allman gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle -n gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp"]);
    expect(shellWrites("astyle --suffix=none gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp"]);
    expect(shellWrites("astyle --suffix=.bak gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.bak"]);
    expect(shellWrites("astyle --options=none --project=none gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle --mode=java --indent=spaces=4 gen/A.java", "/repo")).toEqual(["/repo/gen/A.java", "/repo/gen/A.java.orig"]);
    expect(shellWrites("astyle --stdin=src/a.cpp --stdout=gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp"]);
    expect(shellWrites("astyle --stdout=gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp"]);
    expect(shellWrites("npx astyle gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("pnpm exec astyle -n gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp"]);
    expect(shellWrites("/usr/bin/astyle gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("cd gen && astyle a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle gen/a.cpp --style=kr", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle -bps4 gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
    expect(shellWrites("astyle --verbose --lineend=linux gen/a.cpp", "/repo")).toEqual(["/repo/gen/a.cpp", "/repo/gen/a.cpp.orig"]);
  });

  it("does not count astyle runs that write nothing it can name", () => {
    expect(shellWrites("astyle", "/repo")).toEqual([]);
    expect(shellWrites("astyle --dry-run gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --dry-run --error-on-changes gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --error-on-changes gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --help gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --version", "/repo")).toEqual([]);
    expect(shellWrites("astyle -V", "/repo")).toEqual([]);
    expect(shellWrites("astyle -h", "/repo")).toEqual([]);
    expect(shellWrites("astyle --recursive gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle -R gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle gen/*.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --exclude=gen gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --options=opts.txt gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --project gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --project=custom.rc gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --stdin=src/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --stdout=gen/a.cpp src/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --bogus gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --style=bogus gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --style gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --suffix= gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --mode=bogus gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --lineend=bogus gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("echo astyle gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --include=*.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle -z9 gen/a.cpp", "/repo")).toEqual([]);
    expect(shellWrites("astyle --html", "/repo")).toEqual([]);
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
