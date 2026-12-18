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


describe("shellWrites ragel", () => {
  it("counts the file a ragel run writes", () => {
    expect(shellWrites("ragel -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel -ogen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel -C -T0 -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel -xL -o gen/lex.xml lex.rl", "/repo")).toEqual(["/repo/gen/lex.xml"]);
    expect(shellWrites("ragel -V -o gen/lex.dot lex.rl", "/repo")).toEqual(["/repo/gen/lex.dot"]);
    expect(shellWrites("ragel -Vp -ogen/lex.dot lex.rl", "/repo")).toEqual(["/repo/gen/lex.dot"]);
    expect(shellWrites("ragel -I include -S spec -M machine -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel -Iinclude -Sspec -Mmachine -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel --error-format=msvc --nfa-conds-depth=3 -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel --asm -o gen/lex.s lex.rl", "/repo")).toEqual(["/repo/gen/lex.s"]);
    expect(shellWrites("ragel gen/lex.rh", "/repo")).toEqual(["/repo/gen/lex.h"]);
    expect(shellWrites("ragel -L gen/lex.rh", "/repo")).toEqual(["/repo/gen/lex.h"]);
    expect(shellWrites("npx ragel -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("pnpm exec ragel -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("/usr/bin/ragel -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("cd gen && ragel -o lex.c ../lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("ragel -o first.c -o gen/lex.c lex.rl", "/repo")).toEqual(["/repo/gen/lex.c"]);
  });

  it("counts nothing when ragel writes to stdout or the command is not a generation run", () => {
    expect(shellWrites("ragel lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -V lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -V gen/lex.rh", "/repo")).toEqual([]);
    expect(shellWrites("ragel -o /dev/null lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -o - lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel --help lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -h", "/repo")).toEqual([]);
    expect(shellWrites("ragel -v", "/repo")).toEqual([]);
    expect(shellWrites("ragel --bogus -o gen/lex.c lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -Q -o gen/lex.c lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel -o", "/repo")).toEqual([]);
    expect(shellWrites("ragel -o gen/lex.c", "/repo")).toEqual([]);
    expect(shellWrites("ragel -o gen/lex.c a.rl b.rl", "/repo")).toEqual([]);
    expect(shellWrites("ragel --error-format=bogus -o gen/lex.c lex.rl", "/repo")).toEqual([]);
    expect(shellWrites("echo ragel -o gen/lex.c lex.rl", "/repo")).toEqual([]);
  });
});
