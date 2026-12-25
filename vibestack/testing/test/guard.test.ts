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

describe("shellWrites archive and compression tools", () => {
  it("counts the archive a tar create, append or update writes", () => {
    expect(shellWrites("tar -czf gen/bundle.tgz src", "/repo")).toEqual(["/repo/gen/bundle.tgz"]);
    expect(shellWrites("tar --create --file=gen/bundle.tar src", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("tar cf gen/bundle.tar src", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("bsdtar -rf gen/bundle.tar extra", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("gtar -uf gen/bundle.tar extra", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("sudo tar -czf gen/bundle.tgz src", "/repo")).toEqual(["/repo/gen/bundle.tgz"]);
    expect(shellWrites("cd sub && tar -czf gen/bundle.tgz src", "/repo")).toEqual(["/repo/sub/gen/bundle.tgz"]);
  });

  it("counts where a tar extraction is directed, and no other tar mode", () => {
    expect(shellWrites("tar -xzf bundle.tgz -C gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar --extract --file bundle.tar --directory=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar -xzf bundle.tgz", "/repo")).toEqual([]);
    expect(shellWrites("tar -tzf bundle.tgz -C gen", "/repo")).toEqual([]);
    expect(shellWrites("tar -czf - src", "/repo")).toEqual([]);
    expect(shellWrites("tar --help", "/repo")).toEqual([]);
  });

  it("counts the archive zip, 7z, rar, ar, cpio and jar write", () => {
    expect(shellWrites("zip -r gen/bundle.zip src", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("zip -r src --out gen/bundle.zip", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("7z a gen/bundle.7z src", "/repo")).toEqual(["/repo/gen/bundle.7z"]);
    expect(shellWrites("7za u gen/bundle.7z extra", "/repo")).toEqual(["/repo/gen/bundle.7z"]);
    expect(shellWrites("rar a gen/bundle.rar src", "/repo")).toEqual(["/repo/gen/bundle.rar"]);
    expect(shellWrites("ar rcs gen/lib.a one.o two.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("cpio -o -O gen/bundle.cpio < list", "/repo")).toEqual(["/repo/gen/bundle.cpio"]);
    expect(shellWrites("jar cf gen/bundle.jar -C classes .", "/repo")).toEqual(["/repo/gen/bundle.jar"]);
    expect(shellWrites("jar --create --file gen/bundle.jar -C classes .", "/repo")).toEqual(["/repo/gen/bundle.jar"]);
  });

  it("counts where an extraction is directed into", () => {
    expect(shellWrites("unzip bundle.zip -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("7z x bundle.7z -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("7zz e bundle.7z -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("unrar x bundle.rar gen/", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cpio -id -D gen < bundle.cpio", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cpio -pdm gen < list", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ar x --output gen lib.a", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count listing, testing or undirected extraction", () => {
    expect(shellWrites("unzip -l bundle.zip -d gen", "/repo")).toEqual([]);
    expect(shellWrites("unzip -t bundle.zip", "/repo")).toEqual([]);
    expect(shellWrites("unzip bundle.zip", "/repo")).toEqual([]);
    expect(shellWrites("7z l bundle.7z", "/repo")).toEqual([]);
    expect(shellWrites("7z t bundle.7z -ogen", "/repo")).toEqual([]);
    expect(shellWrites("unrar l bundle.rar", "/repo")).toEqual([]);
    expect(shellWrites("ar t lib.a", "/repo")).toEqual([]);
    expect(shellWrites("cpio -it < bundle.cpio", "/repo")).toEqual([]);
    expect(shellWrites("jar tf bundle.jar", "/repo")).toEqual([]);
    expect(shellWrites("zip -T gen/bundle.zip", "/repo")).toEqual([]);
  });

  it("counts the file an in-place compressor writes, per input", () => {
    expect(shellWrites("gzip gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.gz"]);
    expect(shellWrites("pigz -9 gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz", "/repo/gen/b.txt.gz"]);
    expect(shellWrites("bzip2 gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.bz2"]);
    expect(shellWrites("xz gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.xz"]);
    expect(shellWrites("lzma gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.lzma"]);
    expect(shellWrites("zstd gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.zst"]);
    expect(shellWrites("lz4 gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.lz4"]);
    expect(shellWrites("brotli gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.br"]);
    expect(shellWrites("compress gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.Z"]);
    expect(shellWrites("gzip -S .zz gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.zz"]);
    expect(shellWrites("env FOO=1 gzip gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt.gz"]);
  });

  it("counts explicit compressor outputs and output directories", () => {
    expect(shellWrites("zstd -o gen/report.zst report.txt", "/repo")).toEqual(["/repo/gen/report.zst"]);
    expect(shellWrites("zstd --output-dir-flat gen report.txt", "/repo")).toEqual(["/repo/gen/report.txt.zst"]);
    expect(shellWrites("lz4 report.txt gen/report.lz4", "/repo")).toEqual(["/repo/gen/report.lz4"]);
    expect(shellWrites("brotli -o gen/report.br report.txt", "/repo")).toEqual(["/repo/gen/report.br"]);
  });

  it("counts the file a decompressor restores", () => {
    expect(shellWrites("gunzip gen/report.txt.gz", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("gzip -d gen/bundle.tgz", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("bunzip2 gen/report.txt.bz2", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("unxz gen/bundle.txz", "/repo")).toEqual(["/repo/gen/bundle.tar"]);
    expect(shellWrites("unzstd gen/report.txt.zst", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("unlz4 gen/report.txt.lz4", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("brotli -d gen/report.txt.br", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("uncompress gen/report.txt.Z", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("gunzip -S .zz gen/report.txt.zz", "/repo")).toEqual(["/repo/gen/report.txt"]);
  });

  it("does not count stdout, test, list or help compressor modes", () => {
    expect(shellWrites("gzip -c gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("gzip -t gen/report.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("gzip -l gen/report.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("zstd --stdout gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("xz --help", "/repo")).toEqual([]);
    expect(shellWrites("gzip -dc bundle.tgz", "/repo")).toEqual([]);
  });

  it("does not count variable, other-home or scheme targets", () => {
    expect(shellWrites("tar -czf $OUT src", "/repo")).toEqual([]);
    expect(shellWrites("zip -r ~other/bundle.zip src", "/repo")).toEqual([]);
    expect(shellWrites("gzip s3://bucket/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/file https://example.com/file", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -O gen/calls.vcf.gz", "/repo")).toEqual([]);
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
