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

describe("shellWrites archive and compression tools", () => {
  it("counts the archive a tar create, append or update writes", () => {
    expect(shellWrites("tar -czf gen/bundle.tgz src", "/repo")).toEqual(["/repo/gen/bundle.tgz"]);
    expect(shellWrites("tar -c -f gen/bundle.tar src", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("tar --create --file=gen/bundle.tar src", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("tar cf gen/bundle.tar src", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("tar -rf gen/bundle.tar extra.txt", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("tar -uf gen/bundle.tar extra.txt", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
  });

  it("does not count tar extract, list or stdout archives", () => {
    expect(shellWrites("tar -xzf bundle.tgz -C gen", "/repo")).toEqual([]);
    expect(shellWrites("tar -tf bundle.tar", "/repo")).toEqual([]);
    expect(shellWrites("tar -czf - src", "/repo")).toEqual([]);
    expect(shellWrites("tar -cz src > gen/bundle.tgz", "/repo")).toEqual(["/repo/gen/bundle.tgz"]);
  });

  it("counts the archive zip, 7z, rar, ar and cpio write", () => {
    expect(shellWrites("zip -r gen/bundle.zip src", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("zip -x '*.log' gen/bundle.zip src", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("zip -F broken.zip --out gen/fixed.zip", "/repo")).toEqual(["/repo/gen/fixed.zip"]);
    expect(shellWrites("7z a -tzip gen/bundle.zip src", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("7za u gen/bundle.7z src", "/repo")).toEqual(["/repo/gen/bundle.7z"]);
    expect(shellWrites("rar a -r gen/bundle.rar src", "/repo")).toEqual(["/repo/gen/bundle.rar"]);
    expect(shellWrites("ar rcs gen/libthing.a thing.o", "/repo")).toEqual(["/repo/gen/libthing.a"]);
    expect(shellWrites("cpio -o -O gen/bundle.cpio < list.txt", "/repo")).toEqual(["/repo/gen/bundle.cpio"]);
  });

  it("does not count archive listing, extraction inputs or test modes", () => {
    expect(shellWrites("7z l bundle.7z", "/repo")).toEqual([]);
    expect(shellWrites("7z x bundle.7z -ogen", "/repo")).toEqual([]);
    expect(shellWrites("rar l bundle.rar", "/repo")).toEqual([]);
    expect(shellWrites("ar t libthing.a", "/repo")).toEqual([]);
    expect(shellWrites("cpio -i -I bundle.cpio", "/repo")).toEqual([]);
    expect(shellWrites("unzip bundle.zip -d gen", "/repo")).toEqual([]);
  });

  it("counts the file an in-place compressor writes beside its input", () => {
    expect(shellWrites("gzip gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.gz"]);
    expect(shellWrites("gzip -S .zip gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.zip"]);
    expect(shellWrites("bzip2 gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.bz2"]);
    expect(shellWrites("xz -k gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.xz"]);
    expect(shellWrites("zstd gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.zst"]);
    expect(shellWrites("zstd -o gen/report.zst report.txt", "/repo")).toEqual(["/repo/gen/report.zst"]);
    expect(shellWrites("brotli --output=gen/report.br report.txt", "/repo")).toEqual(["/repo/gen/report.br"]);
    expect(shellWrites("lz4 report.txt gen/report.lz4", "/repo")).toEqual(["/repo/gen/report.lz4"]);
    expect(shellWrites("gzip a.txt gen/b.txt", "/repo")).toEqual(["/repo/a.txt.gz", "/repo/gen/b.txt.gz"]);
  });

  it("counts the file a decompressor restores", () => {
    expect(shellWrites("gzip -d gen/report.txt.gz", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("gunzip gen/report.txt.gz", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("xz -d gen/bundle.txz", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("zstd -d gen/report.txt.zst", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("brotli -d gen/report.txt.br", "/repo")).toEqual(["/repo/gen/report.txt"]);
  });

  it("does not count compressor stdout, test or list modes", () => {
    expect(shellWrites("gzip -c report.txt", "/repo")).toEqual([]);
    expect(shellWrites("gzip --stdout report.txt > gen/report.gz", "/repo")).toEqual(["/repo/gen/report.gz"]);
    expect(shellWrites("gzip -t report.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("xz -l report.txt.xz", "/repo")).toEqual([]);
    expect(shellWrites("zstd -t report.txt.zst", "/repo")).toEqual([]);
    expect(shellWrites("echo hi | gzip", "/repo")).toEqual([]);
  });
});
