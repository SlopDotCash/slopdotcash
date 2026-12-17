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

describe("shellWrites antlr4", () => {
  it("counts the output directories an antlr4 run writes", () => {
    expect(shellWrites("antlr4 -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o test/traces Grammar.g4", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("antlr4 Grammar.g4 -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o gen sub/Grammar.g4", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("antlr4 -Xexact-output-dir -o gen sub/Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o gen /abs/Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o gen ../Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 gen/Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && antlr4 Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && antlr4 -o ../test/traces Grammar.g4", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("antlr4 -o gen/ Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o /abs/gen Grammar.g4", "/repo")).toEqual(["/abs/gen"]);
    expect(shellWrites("antlr4 -o first -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o gen Grammar.g4 Other.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o gen a/Grammar.g4 b/Other.g4", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("antlr4 a/Grammar.g4 b/Other.g4", "/repo")).toEqual(["/repo/a", "/repo/b"]);
    expect(shellWrites("antlr4 Grammar.g4 Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -Dlanguage=TypeScript -visitor -no-listener -package com.example -lib imports -encoding UTF-8 -message-format gnu -Werror -Xforce-atn -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -atn -long-messages -listener -no-visitor -XdbgST -XdbgSTWait -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -o -visitor Grammar.g4", "/repo")).toEqual(["/repo/-visitor"]);
    expect(shellWrites("antlr4 -package -o Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -lib -o Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -o '' sub/Grammar.g4", "/repo")).toEqual(["/repo/sub"]);
    expect(shellWrites("antlr4 -o '' Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("npx antlr4 -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec antlr4 -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("/usr/bin/antlr4 -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("antlr4 -Xlog -o gen Grammar.g4", "/repo")).toEqual(["/repo/gen", "/repo"]);
    expect(shellWrites("antlr4 -Xlog Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -depend -Xlog -o gen Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -Xlog", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -bogus -Xlog -o gen Grammar.g4", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("antlr4 -Dlanguage -Xlog -o gen Grammar.g4", "/repo")).toEqual(["/repo"]);
  });

  it("does not count an antlr4 run that generates nothing", () => {
    expect(shellWrites("antlr4 -depend -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o gen", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 --help -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -help -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 --output gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -ogen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o=gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -bogus -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -Xlog -o", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -lib", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -Dlanguage -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -Dlanguage= -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -D=Java -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o /dev/null Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o /dev/stdout Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 -o /dev/stderr/ Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr4 '' -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("echo antlr4 -o gen Grammar.g4", "/repo")).toEqual([]);
    expect(shellWrites("antlr -o gen Grammar.g4", "/repo")).toEqual([]);
  });
});
