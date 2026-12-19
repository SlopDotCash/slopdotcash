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

describe("shellWrites zopfli", () => {
  it("counts the compressed file each zopfli input writes", () => {
    expect(shellWrites("zopfli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("zopfli gen/a.txt gen/b.js", "/repo")).toEqual(["/repo/gen/a.txt.gz", "/repo/gen/b.js.gz"]);
    expect(shellWrites("zopfli --gzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("zopfli --zlib gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("zopfli --deflate gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.deflate"]);
    expect(shellWrites("zopfli -v --i50 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("/usr/bin/zopfli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("npx zopfli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("cd gen && zopfli a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("zopfli -- gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
  });

  it("claims nothing for stdout, help, unknown or late options, and unexpandable operands", () => {
    for (const line of [
      "zopfli -h gen/a.txt", "zopfli --help gen/a.txt", "zopfli --version gen/a.txt",
      "zopfli -c gen/a.txt", "zopfli -v -c gen/a.txt", "zopfli -", "zopfli",
      "zopfli gen/a.txt --zlib", "zopfli --bogus gen/a.txt", "zopfli --i0 gen/a.txt",
      "zopfli --i gen/a.txt", "zopfli --gzip --zlib gen/a.txt", "zopfli gen/*.txt",
      "zopfli ~/a.txt", "zopfli $FILE", "zopfli --gzip=1 gen/a.txt",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
