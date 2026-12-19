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

describe("shellWrites cscope", () => {
  it("counts the cross-reference files a cscope -b run writes", () => {
    expect(shellWrites("cscope -b", "/repo")).toEqual(["/repo/cscope.out"]);
    expect(shellWrites("cscope -bR", "/repo")).toEqual(["/repo/cscope.out"]);
    expect(shellWrites("cscope -b *.c", "/repo")).toEqual(["/repo/cscope.out"]);
    expect(shellWrites("cscope -b -f gen/cscope.out src/main.c", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("cscope -bfgen/cscope.out src/main.c", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("cscope -b -f old.out -f gen/cscope.out src/main.c", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("cscope -bq", "/repo")).toEqual(["/repo/cscope.out", "/repo/cscope.in.out", "/repo/cscope.po.out"]);
    expect(shellWrites("cscope -b -q -f gen/xyz src/main.c", "/repo")).toEqual(["/repo/gen/xyz", "/repo/gen/xyz.in", "/repo/gen/xyz.po"]);
    expect(shellWrites("cscope -b -q -f gen/cscope.out src/main.c", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("cscope -b -I include -i cscope.files -s src -p 2 -k -u -v", "/repo")).toEqual(["/repo/cscope.out"]);
    expect(shellWrites("cscope -b -i -", "/repo")).toEqual(["/repo/cscope.out"]);
    expect(shellWrites("npx cscope -b -f gen/cscope.out", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("pnpm exec cscope -b -f gen/cscope.out", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("/usr/bin/cscope -b -f gen/cscope.out", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("cd gen && cscope -b", "/repo")).toEqual(["/repo/gen/cscope.out"]);
  });

  it("does not count interactive, no-update, remove-on-exit or help forms", () => {
    for (const command of [
      "cscope",
      "cscope src/main.c",
      "cscope -R src/main.c",
      "cscope -d -b",
      "cscope -b -X",
      "cscope -l",
      "cscope -L -0main",
      "cscope -h",
      "cscope -V",
      "cscope --help",
      "cscope --version",
      "cscope -b -- src/main.c",
      "cscope -b -z src/main.c",
      "cscope -b -f",
      "cscope -b -f -ugly src/main.c",
      "cscope -b -f gen/* src/main.c",
      "cscope -b -p two",
      "cscope -b $FILES",
      "cscope src/main.c -b",
      "echo cscope -b",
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
