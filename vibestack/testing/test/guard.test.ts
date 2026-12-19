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

describe("shellWrites ctags", () => {
  it("counts the tag file a ctags or etags run writes", () => {
    expect(shellWrites("ctags src/main.c", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags -R", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags --recurse src", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags *.c", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags -f gen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("ctags -ogen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("ctags -f old/tags -o gen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("ctags -aR -f gen/tags", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("etags src/main.c", "/repo")).toEqual(["/repo/TAGS"]);
    expect(shellWrites("ctags -e src/main.c", "/repo")).toEqual(["/repo/TAGS"]);
    expect(shellWrites("ctags --output-format=etags src/main.c", "/repo")).toEqual(["/repo/TAGS"]);
    expect(shellWrites("etags --output-format=u-ctags src/main.c", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags --exclude=*.min.js --languages=C,Python --sort=foldcase --fields=+n src/main.c", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("ctags -I ARGDECL -h .h --totals --verbose src/main.c", "/repo")).toEqual(["/repo/tags"]);
    expect(shellWrites("npx ctags -f gen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("pnpm exec ctags -f gen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("/usr/bin/ctags -f gen/tags src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("cd gen && ctags ../src/main.c", "/repo")).toEqual(["/repo/gen/tags"]);
  });

  it("does not count ctags forms whose tag file is not certain", () => {
    for (const command of [
      "ctags",
      "ctags --recurse=no",
      "ctags -f gen/tags",
      "ctags -f - src/main.c",
      "ctags -x src/main.c",
      "ctags --output-format=xref src/main.c",
      "ctags --output-format=json src/main.c",
      "ctags --filter src/main.c",
      "ctags --list-languages",
      "ctags --help",
      "ctags -?",
      "ctags --version",
      "ctags --print-language src/main.c",
      "ctags -L files.txt",
      "ctags --options=opts.ctags src/main.c",
      "ctags --bogus src/main.c",
      "ctags -z src/main.c",
      "ctags --sort src/main.c",
      "ctags -f",
      "ctags -f -ugly src/main.c",
      "ctags -f gen/* src/main.c",
      "ctags $FILES",
      "ctags -- src/main.c",
      "echo ctags src/main.c",
    ]) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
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
