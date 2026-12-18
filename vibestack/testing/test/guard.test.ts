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

describe("shellWrites clang-format", () => {
  it("counts the files a clang-format -i run edits in place", () => {
    const writes = (command: string) => shellWrites(command, "/repo");
    expect(writes("clang-format -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format -i gen/a.cpp gen/b.cpp")).toEqual(["/repo/gen/a.cpp", "/repo/gen/b.cpp"]);
    expect(writes("clang-format gen/a.cpp -i")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --style=LLVM -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format -style LLVM -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --style=file:gen/.clang-format -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --lines=1:10 -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format -lines 1:10 -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --offset=0 --length=10 -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --verbose --Werror --sort-includes -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --fail-on-incomplete-format --Wno-error=unknown -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --qualifier-alignment=Left -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format -i=true gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format --dry-run=false -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format -i -- gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("clang-format-18 -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("npx clang-format -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("pnpm exec clang-format -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("/usr/bin/clang-format -i gen/a.cpp")).toEqual(["/repo/gen/a.cpp"]);
    expect(writes("cd gen && clang-format -i a.cpp")).toEqual(["/repo/gen/a.cpp"]);
  });

  it("does not count clang-format runs that write to standard output or are not claimed", () => {
    const writes = (command: string) => shellWrites(command, "/repo");
    expect(writes("clang-format gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -i --dry-run gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -i -n gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -i")).toEqual([]);
    expect(writes("clang-format --dump-config -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -dump-config")).toEqual([]);
    expect(writes("clang-format --output-replacements-xml -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --help -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --version -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --files=list.txt -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format @list.txt -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --bogus -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --style")).toEqual([]);
    expect(writes("clang-format --style= -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --cursor=3 -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --assume-filename=gen/a.cpp -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --lines=1:2 --offset=0 -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --lines=1:2 -i gen/a.cpp gen/b.cpp")).toEqual([]);
    expect(writes("clang-format --lines=abc -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --offset=-1 -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format --fallback-style=none -i gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -i=false gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -in gen/a.cpp")).toEqual([]);
    expect(writes("clang-format -i -")).toEqual([]);
    expect(writes("echo clang-format -i gen/a.cpp")).toEqual([]);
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
