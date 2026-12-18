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

describe("shellWrites re2c", () => {
  it("counts the output, header and depfile a re2c run writes", () => {
    expect(shellWrites("re2c -o gen/lex.c lex.re", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("re2c --output=gen/lex.c lex.re", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("re2c -c -t gen/lex.h -o gen/lex.c lex.re", "/repo")).toEqual(["/repo/gen/lex.c", "/repo/gen/lex.h"]);
    expect(shellWrites("re2c --depfile gen/lex.d -o gen/lex.c lex.re", "/repo")).toEqual(["/repo/gen/lex.c", "/repo/gen/lex.d"]);
  });

  it("counts re2go and re2rust outputs", () => {
    expect(shellWrites("re2go -o gen/lex.go lex.re", "/repo")).toEqual(["/repo/gen/lex.go"]);
    expect(shellWrites("re2rust -o gen/lex.rs lex.re", "/repo")).toEqual(["/repo/gen/lex.rs"]);
  });

  it("sees re2c behind a runner, in the directory cd names", () => {
    expect(shellWrites("npx re2c -o gen/lex.c lex.re", "/repo")).toEqual(["/repo/gen/lex.c"]);
    expect(shellWrites("cd gen && re2c -o lex.c ../lex.re", "/repo")).toEqual(["/repo/gen/lex.c"]);
  });

  it("counts nothing without an output, for help or unknown options, or for the wrong inputs", () => {
    expect(shellWrites("re2c lex.re", "/repo")).toEqual([]);
    expect(shellWrites("re2c --help", "/repo")).toEqual([]);
    expect(shellWrites("re2c --bogus -o gen/lex.c lex.re", "/repo")).toEqual([]);
    expect(shellWrites("re2c -o gen/lex.c a.re b.re", "/repo")).toEqual([]);
    expect(shellWrites("re2c --depfile gen/lex.d lex.re", "/repo")).toEqual([]);
    expect(shellWrites("echo re2c -o x", "/repo")).toEqual([]);
    expect(shellWrites("re2c -o /dev/null lex.re", "/repo")).toEqual([]);
  });
});
