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

describe("shellWrites ld and as", () => {
  it("counts the files ld writes", () => {
    expect(shellWrites("ld -o gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld -ogen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld --output=gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld --output gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("x86_64-linux-gnu-ld -o gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld -o first -o gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld -Map=gen/map -o app x.o", "/repo")).toEqual(["/repo/app", "/repo/gen/map"]);
    expect(shellWrites("ld -Map gen/map --out-implib=gen/lib.a -o app x.o", "/repo")).toEqual(["/repo/app", "/repo/gen/map", "/repo/gen/lib.a"]);
    expect(shellWrites("ld -o gen/app -lm", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld -o gen/app @resp.txt", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ld -v -o gen/app x.o", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && ld -o app ../x.o", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("counts the files as writes", () => {
    expect(shellWrites("as -o gen/x.o x.s", "/repo")).toEqual(["/repo/gen/x.o"]);
    expect(shellWrites("as -ogen/x.o x.s", "/repo")).toEqual(["/repo/gen/x.o"]);
    expect(shellWrites("as -o=gen/x.o x.s", "/repo")).toEqual(["/repo/=gen/x.o"]);
    expect(shellWrites("x86_64-linux-gnu-as -o gen/x.o x.s", "/repo")).toEqual(["/repo/gen/x.o"]);
    expect(shellWrites("as -o gen/x.o", "/repo")).toEqual(["/repo/gen/x.o"]);
    expect(shellWrites("as --MD gen/x.d -o x.o x.s", "/repo")).toEqual(["/repo/x.o", "/repo/gen/x.d"]);
    expect(shellWrites("as -ahls=gen/list -o x.o x.s", "/repo")).toEqual(["/repo/x.o", "/repo/gen/list"]);
  });

  it("does not count ld or as forms that write no named file", () => {
    expect(shellWrites("ld -o gen/app", "/repo")).toEqual([]);
    expect(shellWrites("ld -o gen/app -L /usr/lib", "/repo")).toEqual([]);
    expect(shellWrites("ld -o gen/app -T s.ld", "/repo")).toEqual([]);
    expect(shellWrites("ld --help -o gen/app x.o", "/repo")).toEqual([]);
    expect(shellWrites("ld --version -o gen/app x.o", "/repo")).toEqual([]);
    expect(shellWrites("ld -o=gen/app x.o", "/repo")).toEqual([]);
    expect(shellWrites("ld -o gen/app -- x.o", "/repo")).toEqual([]);
    expect(shellWrites("ld -Map=- -o app x.o", "/repo")).toEqual(["/repo/app"]);
    expect(shellWrites("as --help -o gen/x.o x.s", "/repo")).toEqual([]);
    expect(shellWrites("as --output=gen/x.o x.s", "/repo")).toEqual([]);
    expect(shellWrites("as -o - x.s", "/repo")).toEqual([]);
  });
});
