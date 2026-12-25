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

describe("shellWrites archive-compression", () => {
  it("counts the file an archive or compression tool writes, and only that file", () => {
    expect(shellWrites("zip -r gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("7z a gen/a.7z src", "/repo")).toEqual(["/repo/gen/a.7z"]);
    expect(shellWrites("7zz a -tzip gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("rar a gen/a.rar src", "/repo")).toEqual(["/repo/gen/a.rar"]);
    expect(shellWrites("bsdtar -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("bsdtar --file=gen/a.tar -c src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("zstd data.bin -o gen/data.zst", "/repo")).toEqual(["/repo/gen/data.zst"]);
    expect(shellWrites("brotli data.bin --output gen/data.br", "/repo")).toEqual(["/repo/gen/data.br"]);
    expect(shellWrites("lz4 data.bin gen/data.lz4", "/repo")).toEqual(["/repo/gen/data.lz4"]);
    expect(shellWrites("jar cf gen/a.jar classes", "/repo")).toEqual(["/repo/gen/a.jar"]);
    expect(shellWrites("ar rcs gen/lib.a a.o b.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("cpio -o -O gen/a.cpio", "/repo")).toEqual(["/repo/gen/a.cpio"]);
    expect(shellWrites("xar -cf gen/a.xar src", "/repo")).toEqual(["/repo/gen/a.xar"]);
    expect(shellWrites("cabextract -d gen setup.cab", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("unar -o gen archive.zip", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ditto src gen/copy", "/repo")).toEqual(["/repo/gen/copy"]);
    expect(shellWrites("cd gen && zip -r a.zip ../src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("sudo zstd data.bin -o gen/data.zst", "/repo")).toEqual(["/repo/gen/data.zst"]);
    expect(shellWrites("zstd --list data.zst", "/repo")).toEqual([]);
    expect(shellWrites("7z l archive.7z", "/repo")).toEqual([]);
    expect(shellWrites("bsdtar -f -", "/repo")).toEqual([]);
    expect(shellWrites("bsdtar -f /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("bsdtar -f https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("bsdtar -f $OUT", "/repo")).toEqual([]);
    expect(shellWrites("bsdtar --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
