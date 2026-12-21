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
  it("counts the file an archive or compression tool writes, and nothing for a listing, test or stdout run", () => {
    const cases: [string, string[]][] = [
    ["tar -cf out.tar src", ["/repo/out.tar"]],
    ["tar cf out.tar src", ["/repo/out.tar"]],
    ["tar -czf dist/app.tgz src", ["/repo/dist/app.tgz"]],
    ["tar --create --file=out.tar src", ["/repo/out.tar"]],
    ["tar -rf out.tar extra", ["/repo/out.tar"]],
    ["tar -uf out.tar extra", ["/repo/out.tar"]],
    ["tar -Af out.tar other.tar", ["/repo/out.tar"]],
    ["tar --delete -f out.tar member", ["/repo/out.tar"]],
    ["tar -C gen -cf out.tar .", ["/repo/gen/out.tar"]],
    ["tar -cf out.tar -C gen .", ["/repo/out.tar"]],
    ["tar -xf app.tar", ["/repo"]],
    ["tar xf app.tar", ["/repo"]],
    ["tar -xzf app.tgz -C gen", ["/repo/gen"]],
    ["tar -xf app.tar gen/f.txt", ["/repo/gen/f.txt"]],
    ["tar -xf app.tar -C gen f.txt g.txt", ["/repo/gen/f.txt","/repo/gen/g.txt"]],
    ["tar --extract --file app.tar --directory gen", ["/repo/gen"]],
    ["tar -xf app.tar --one-top-level", ["/repo/app"]],
    ["tar -xf app.tar --one-top-level=gen", ["/repo/gen"]],
    ["tar -xf app.tar '*.txt'", ["/repo"]],
    ["bsdtar -xf app.zip -C gen", ["/repo/gen"]],
    ["gtar -cf out.tar --exclude '*.log' src", ["/repo/out.tar"]],
    ["tar -cf out.tar -T list.txt", ["/repo/out.tar"]],
    ["tar -tf app.tar", []],
    ["tar tf app.tar", []],
    ["tar -df app.tar", []],
    ["tar -xOf app.tar member", []],
    ["tar -cf - src", []],
    ["tar -c src", []],
    ["tar -cf host:/tmp/out.tar src", []],
    ["tar --help", []],
    ["zip -r out.zip src", ["/repo/out.zip"]],
    ["zip out src", ["/repo/out.zip"]],
    ["zip -r out.zip src -x '*.log' '*.tmp'", ["/repo/out.zip"]],
    ["zip -P secret out.zip src", ["/repo/out.zip"]],
    ["zip -d out.zip member", ["/repo/out.zip"]],
    ["zip -O copy.zip out.zip", ["/repo/out.zip","/repo/copy.zip"]],
    ["zip -T out.zip", []],
    ["zip --help", []],
    ["unzip app.zip", ["/repo"]],
    ["unzip -d gen app.zip", ["/repo/gen"]],
    ["unzip app.zip gen/f.txt", ["/repo/gen/f.txt"]],
    ["unzip -d gen app.zip f.txt -x '*.log'", ["/repo/gen/f.txt"]],
    ["unzip -P secret -d gen app.zip", ["/repo/gen"]],
    ["unzip -l app.zip", []],
    ["unzip -t app.zip", []],
    ["unzip -p app.zip member", []],
    ["unzip -c app.zip", []],
    ["7z a out.7z src", ["/repo/out.7z"]],
    ["7z a out src", ["/repo/out.7z"]],
    ["7za u out.7z src", ["/repo/out.7z"]],
    ["7z d out.7z member", ["/repo/out.7z"]],
    ["7z rn out.7z old new", ["/repo/out.7z"]],
    ["7z x app.7z", ["/repo"]],
    ["7z x app.7z -ogen", ["/repo/gen"]],
    ["7z e app.7z -ogen f.txt", ["/repo/gen/f.txt"]],
    ["7z x -psecret app.7z gen/f.txt", ["/repo/gen/f.txt"]],
    ["7z t app.7z", []],
    ["7z l app.7z", []],
    ["7z a -so -si", []],
    ["rar a out.rar src", ["/repo/out.rar"]],
    ["rar a out src", ["/repo/out.rar"]],
    ["rar m out.rar src", ["/repo/out.rar"]],
    ["rar d out.rar member", ["/repo/out.rar"]],
    ["unrar x app.rar", ["/repo"]],
    ["unrar x app.rar gen/", ["/repo/gen"]],
    ["unrar e app.rar f.txt gen/", ["/repo/gen/f.txt"]],
    ["unrar x -ad app.rar", ["/repo/app"]],
    ["unrar t app.rar", []],
    ["rar l app.rar", []],
    ["gzip data.txt", ["/repo/data.txt.gz"]],
    ["gzip -k a.txt b.txt", ["/repo/a.txt.gz","/repo/b.txt.gz"]],
    ["gzip -9 data.txt", ["/repo/data.txt.gz"]],
    ["gunzip data.txt.gz", ["/repo/data.txt"]],
    ["gzip -d data.tgz", ["/repo/data.tar"]],
    ["gzip -S .tgz data.tar", ["/repo/data.tar.tgz"]],
    ["bzip2 data.txt", ["/repo/data.txt.bz2"]],
    ["bunzip2 data.tbz2", ["/repo/data.tar"]],
    ["xz data.txt", ["/repo/data.txt.xz"]],
    ["unxz data.txz", ["/repo/data.tar"]],
    ["zstd data.txt", ["/repo/data.txt.zst"]],
    ["zstd -o out.zst data.txt", ["/repo/out.zst"]],
    ["zstd --output-dir-flat gen data.txt", ["/repo/gen/data.txt.zst"]],
    ["unzstd data.txt.zst", ["/repo/data.txt"]],
    ["lz4 data.txt", ["/repo/data.txt.lz4"]],
    ["unlz4 data.txt.lz4", ["/repo/data.txt"]],
    ["lzma data.txt", ["/repo/data.txt.lzma"]],
    ["unlzma data.txt.lzma", ["/repo/data.txt"]],
    ["compress data.txt", ["/repo/data.txt.Z"]],
    ["uncompress data.txt.Z", ["/repo/data.txt"]],
    ["brotli data.txt", ["/repo/data.txt.br"]],
    ["brotli -d data.txt.br", ["/repo/data.txt"]],
    ["brotli -o out.br data.txt", ["/repo/out.br"]],
    ["lzop data.txt", ["/repo/data.txt.lzo"]],
    ["pigz data.txt", ["/repo/data.txt.gz"]],
    ["gzip -c data.txt", []],
    ["gzip -t data.txt.gz", []],
    ["gzip -l data.txt.gz", []],
    ["zstd -t data.txt.zst", []],
    ["xz --list data.txt.xz", []],
    ["gunzip -c data.txt.gz", []],
    ["gzip", []],
    ["jar cf out.jar -C gen .", ["/repo/out.jar"]],
    ["jar -cf out.jar src", ["/repo/out.jar"]],
    ["jar uf out.jar member", ["/repo/out.jar"]],
    ["jar --create --file out.jar src", ["/repo/out.jar"]],
    ["jar xf app.jar", ["/repo"]],
    ["jar xf app.jar gen/f.txt", ["/repo/gen/f.txt"]],
    ["jar tf app.jar", []],
    ["ar rcs lib.a a.o b.o", ["/repo/lib.a"]],
    ["ar q lib.a a.o", ["/repo/lib.a"]],
    ["ar d lib.a a.o", ["/repo/lib.a"]],
    ["ar x lib.a", ["/repo"]],
    ["ar x lib.a a.o", ["/repo/a.o"]],
    ["ar t lib.a", []],
    ["ar p lib.a", []],
    ["ranlib lib.a", ["/repo/lib.a"]],
    ["cpio -o -O out.cpio", ["/repo/out.cpio"]],
    ["cpio -i -I app.cpio", ["/repo"]],
    ["cpio -i -D gen -I app.cpio f.txt", ["/repo/gen/f.txt"]],
    ["cpio -p gen", ["/repo/gen"]],
    ["cpio -it -I app.cpio", []],
    ["cpio -o", []],
    ["cabextract app.cab", ["/repo"]],
    ["cabextract -d gen app.cab", ["/repo/gen"]],
    ["cabextract -l app.cab", []],
    ["unar app.zip", ["/repo"]],
    ["unar -o gen app.zip", ["/repo/gen"]],
    ["dpkg-deb -x app.deb gen", ["/repo/gen"]],
    ["dpkg-deb -b pkgdir out.deb", ["/repo/out.deb"]],
    ["dpkg-deb -c app.deb", []],
    ["mksquashfs src out.squashfs", ["/repo/out.squashfs"]],
    ["mksquashfs src out.squashfs -comp xz", ["/repo/out.squashfs"]],
    ["unsquashfs app.squashfs", ["/repo/squashfs-root"]],
    ["unsquashfs -d gen app.squashfs", ["/repo/gen"]],
    ["unsquashfs -s app.squashfs", []],
    ["mkisofs -o out.iso src", ["/repo/out.iso"]],
    ["genisoimage --output out.iso src", ["/repo/out.iso"]],
    ["mkisofs src", []],
    ["ditto -c -k src out.zip", ["/repo/out.zip"]],
    ["ditto -x app.zip gen", ["/repo/gen"]],
    ["zipnote -w out.zip", ["/repo/out.zip"]],
    ["zipnote out.zip", []],
    ["sudo tar -xf app.tar -C gen", ["/repo/gen"]],
    ["timeout 60 unzip -d gen app.zip", ["/repo/gen"]],
    ["busybox tar -cf out.tar src", ["/repo/out.tar"]],
    ["busybox unzip -d gen app.zip", ["/repo/gen"]],
    ["cd gen && tar -xf ../app.tar", ["/repo/gen"]],
    ["tar -xf $ARCHIVE -C gen", ["/repo/gen"]],
    ["gzip $FILE", []],
    ["zip -r $OUT src", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
