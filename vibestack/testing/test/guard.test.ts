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

describe("shellWrites flex", () => {
  it("counts the scanner a flex run writes", () => {
    expect(shellWrites("flex scan.l", "/repo")).toEqual(["/repo/lex.yy.c"]);
    expect(shellWrites("flex -o gen/scan.c scan.l", "/repo")).toEqual(["/repo/gen/scan.c"]);
    expect(shellWrites("flex --outfile gen/scan.c scan.l", "/repo")).toEqual(["/repo/gen/scan.c"]);
    expect(shellWrites("flex --outfile=gen/scan.c scan.l", "/repo")).toEqual(["/repo/gen/scan.c"]);
    expect(shellWrites("flex -Pfoo scan.l", "/repo")).toEqual(["/repo/lex.foo.c"]);
    expect(shellWrites("flex --prefix=foo scan.l", "/repo")).toEqual(["/repo/lex.foo.c"]);
  });

  it("counts C++ scanners with a .cc name", () => {
    expect(shellWrites("flex -+ scan.l", "/repo")).toEqual(["/repo/lex.yy.cc"]);
    expect(shellWrites("flex --c++ scan.l", "/repo")).toEqual(["/repo/lex.yy.cc"]);
    expect(shellWrites("flex++ scan.l", "/repo")).toEqual(["/repo/lex.yy.cc"]);
  });

  it("counts header, backup and tables files", () => {
    expect(shellWrites("flex --header-file=gen/scan.h scan.l", "/repo")).toEqual(["/repo/lex.yy.c", "/repo/gen/scan.h"]);
    expect(shellWrites("flex -b scan.l", "/repo")).toEqual(["/repo/lex.yy.c", "/repo/lex.backup"]);
    expect(shellWrites("flex --backup scan.l", "/repo")).toEqual(["/repo/lex.yy.c", "/repo/lex.backup"]);
    expect(shellWrites("flex --tables-file scan.l", "/repo")).toEqual(["/repo/lex.yy.c", "/repo/lex.yy.tables"]);
  });

  it("counts no scanner on stdout, but still counts a header", () => {
    expect(shellWrites("flex -t scan.l", "/repo")).toEqual([]);
    expect(shellWrites("flex --stdout scan.l", "/repo")).toEqual([]);
    expect(shellWrites("flex --stdout --header-file=gen/scan.h scan.l", "/repo")).toEqual(["/repo/gen/scan.h"]);
  });

  it("counts no default scanner for another emit target", () => {
    expect(shellWrites("flex --emit=go scan.l", "/repo")).toEqual([]);
  });

  it("sees flex behind a runner or a path, in the directory cd names", () => {
    expect(shellWrites("npx flex scan.l", "/repo")).toEqual(["/repo/lex.yy.c"]);
    expect(shellWrites("/usr/bin/flex scan.l", "/repo")).toEqual(["/repo/lex.yy.c"]);
    expect(shellWrites("cd gen && flex scan.l", "/repo")).toEqual(["/repo/gen/lex.yy.c"]);
  });

  it("counts nothing for help, version, unknown options or a missing value", () => {
    expect(shellWrites("flex --help", "/repo")).toEqual([]);
    expect(shellWrites("flex --version", "/repo")).toEqual([]);
    expect(shellWrites("flex --bogus scan.l", "/repo")).toEqual([]);
    expect(shellWrites("flex -Z scan.l", "/repo")).toEqual([]);
    expect(shellWrites("flex -o", "/repo")).toEqual([]);
    expect(shellWrites("echo flex", "/repo")).toEqual([]);
  });
});
