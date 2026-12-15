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

  it("counts the file a compiler's -o writes", () => {
    expect(shellWrites("gcc -o gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -ogen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc --output=gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc --output gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("clang++ -o gen/f x.cc", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("x86_64-linux-gnu-gcc-13 -o gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -o a -o gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -o=f x.c", "/repo")).toEqual(["/repo/=f"]);
    expect(shellWrites("gcc -E -o gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -o gen/f -x c -", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -o gen/f -lm", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -I include -o gen/f x.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && gcc -o f ../x.c", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count a compiler -o that writes no file", () => {
    expect(shellWrites("gcc -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gcc -fsyntax-only -o gen/f x.c", "/repo")).toEqual([]);
    expect(shellWrites("gcc --help -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gcc --version -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gcc -dumpversion -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gcc -print-search-dirs -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gcc -### -o gen/f x.c", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o - x.c", "/repo")).toEqual([]);
    expect(shellWrites("gcc -- -o gen/f x.c", "/repo")).toEqual([]);
    expect(shellWrites("gcc -c -o gen/f x.c y.c", "/repo")).toEqual([]);
    expect(shellWrites("gcc x.c", "/repo")).toEqual([]);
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
