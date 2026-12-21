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

describe("shellWrites archive and compression tools (AGENTS.md, \"Hard rules\")", () => {
  it("counts the file an archive or compression tool writes", () => {
    const cases: [string, string[]][] = [
    ["tar -cf gen/a.tar gen/src", ["/repo/gen/a.tar"]],
    ["tar czf gen/a.tgz gen/src", ["/repo/gen/a.tgz"]],
    ["tar --create --file=gen/a.tar --exclude=gen/skip gen/src", ["/repo/gen/a.tar"]],
    ["tar -cf - gen/src", []],
    ["tar -tf gen/a.tar", []],
    ["tar tf gen/a.tar", []],
    ["tar -xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["tar xf gen/a.tar -C gen/out member.txt", ["/repo/gen/out/member.txt"]],
    ["tar -xf gen/a.tar member.txt", ["/repo/member.txt"]],
    ["tar -xOf gen/a.tar member.txt", []],
    ["tar -rf gen/a.tar gen/more", ["/repo/gen/a.tar"]],
    ["tar -uf gen/a.tar gen/more", ["/repo/gen/a.tar"]],
    ["tar --delete -f gen/a.tar member.txt", ["/repo/gen/a.tar"]],
    ["tar -cf --help gen/src", ["/repo/--help"]],
    ["tar --help", []],
    ["bsdtar -cf gen/a.zip gen/src", ["/repo/gen/a.zip"]],
    ["gtar -xzf gen/a.tgz -C gen/out", ["/repo/gen/out"]],
    ["zip -r gen/a.zip gen/src", ["/repo/gen/a.zip"]],
    ["zip gen/a.zip gen/a gen/b -x gen/skip", ["/repo/gen/a.zip"]],
    ["zip -P secret gen/a.zip gen/a", ["/repo/gen/a.zip"]],
    ["zip -d gen/a.zip member.txt", ["/repo/gen/a.zip"]],
    ["zip -T gen/a.zip", []],
    ["zip --out gen/fixed.zip -FF gen/a.zip", ["/repo/gen/fixed.zip"]],
    ["zip - gen/a", []],
    ["unzip gen/a.zip -d gen/out", ["/repo/gen/out"]],
    ["unzip -o gen/a.zip member.txt -d gen/out", ["/repo/gen/out/member.txt"]],
    ["unzip -j gen/a.zip dir/member.txt -d gen/out", ["/repo/gen/out/member.txt"]],
    ["unzip gen/a.zip", ["/repo"]],
    ["unzip -l gen/a.zip", []],
    ["unzip -t gen/a.zip", []],
    ["unzip -p gen/a.zip member.txt", []],
    ["7z a gen/a.7z gen/src", ["/repo/gen/a.7z"]],
    ["7z a -tzip -psecret gen/a.zip gen/src", ["/repo/gen/a.zip"]],
    ["7z x gen/a.7z -ogen/out", ["/repo/gen/out"]],
    ["7z x gen/a.7z -ogen/out dir/member.txt", ["/repo/gen/out/dir/member.txt"]],
    ["7z e gen/a.7z -ogen/out dir/member.txt", ["/repo/gen/out/member.txt"]],
    ["7z l gen/a.7z", []],
    ["7z t gen/a.7z", []],
    ["7za u gen/a.7z gen/more", ["/repo/gen/a.7z"]],
    ["7zz d gen/a.7z member.txt", ["/repo/gen/a.7z"]],
    ["rar a gen/a.rar gen/src", ["/repo/gen/a.rar"]],
    ["rar a -psecret gen/a.rar gen/src", ["/repo/gen/a.rar"]],
    ["rar x gen/a.rar gen/out/", ["/repo/gen/out"]],
    ["rar x gen/a.rar member.txt gen/out/", ["/repo/gen/out/member.txt"]],
    ["rar e gen/a.rar dir/member.txt gen/out/", ["/repo/gen/out/member.txt"]],
    ["rar l gen/a.rar", []],
    ["unrar x gen/a.rar gen/out/", ["/repo/gen/out"]],
    ["unrar t gen/a.rar", []],
    ["ar rcs gen/lib.a gen/a.o gen/b.o", ["/repo/gen/lib.a"]],
    ["ar q gen/lib.a gen/a.o", ["/repo/gen/lib.a"]],
    ["ar x gen/lib.a a.o", ["/repo/a.o"]],
    ["ar t gen/lib.a", []],
    ["ar p gen/lib.a a.o", []],
    ["ranlib gen/lib.a", ["/repo/gen/lib.a"]],
    ["cpio -o -O gen/a.cpio", ["/repo/gen/a.cpio"]],
    ["cpio -o", []],
    ["cpio -i -F gen/a.cpio -D gen/out", ["/repo/gen/out"]],
    ["cpio -i -F gen/a.cpio member.txt", ["/repo/member.txt"]],
    ["cpio -t -F gen/a.cpio", []],
    ["cpio -p gen/out", ["/repo/gen/out"]],
    ["pax -w -f gen/a.tar gen/src", ["/repo/gen/a.tar"]],
    ["pax -r -f gen/a.tar member.txt", ["/repo/member.txt"]],
    ["pax -f gen/a.tar", []],
    ["pax -rw gen/src gen/out", ["/repo/gen/out"]],
    ["jar cf gen/a.jar gen/classes", ["/repo/gen/a.jar"]],
    ["jar cfe gen/a.jar Main gen/classes", ["/repo/gen/a.jar"]],
    ["jar xf gen/a.jar member.txt", ["/repo/member.txt"]],
    ["jar xf gen/a.jar", ["/repo"]],
    ["jar tf gen/a.jar", []],
    ["jar --create --file gen/a.jar gen/classes", ["/repo/gen/a.jar"]],
    ["gzip gen/a", ["/repo/gen/a.gz"]],
    ["gzip -k gen/a gen/b", ["/repo/gen/a.gz", "/repo/gen/b.gz"]],
    ["gzip -c gen/a", []],
    ["gzip -t gen/a.gz", []],
    ["gzip -l gen/a.gz", []],
    ["gunzip gen/a.gz", ["/repo/gen/a"]],
    ["gzip -d gen/a.tgz", ["/repo/gen/a"]],
    ["gzip -S .zz gen/a", ["/repo/gen/a.zz"]],
    ["pigz gen/a", ["/repo/gen/a.gz"]],
    ["bzip2 gen/a", ["/repo/gen/a.bz2"]],
    ["bunzip2 gen/a.bz2", ["/repo/gen/a"]],
    ["xz -T4 gen/a", ["/repo/gen/a.xz"]],
    ["xz -dk gen/a.xz", ["/repo/gen/a"]],
    ["unxz gen/a.xz", ["/repo/gen/a"]],
    ["zstd gen/a", ["/repo/gen/a.zst"]],
    ["zstd -o gen/a.zst gen/a", ["/repo/gen/a.zst"]],
    ["zstd -d gen/a.zst -o gen/a", ["/repo/gen/a"]],
    ["unzstd gen/a.zst", ["/repo/gen/a"]],
    ["lz4 gen/a gen/a.lz4", ["/repo/gen/a.lz4"]],
    ["lz4 gen/a", ["/repo/gen/a.lz4"]],
    ["lz4 -d gen/a.lz4 gen/a", ["/repo/gen/a"]],
    ["brotli gen/a", ["/repo/gen/a.br"]],
    ["brotli -d gen/a.br", ["/repo/gen/a"]],
    ["brotli -o gen/a.br gen/a", ["/repo/gen/a.br"]],
    ["lzip gen/a", ["/repo/gen/a.lz"]],
    ["lunzip gen/a.lz", ["/repo/gen/a"]],
    ["lzma gen/a", ["/repo/gen/a.lzma"]],
    ["unlzma gen/a.lzma", ["/repo/gen/a"]],
    ["compress gen/a", ["/repo/gen/a.Z"]],
    ["uncompress gen/a.Z", ["/repo/gen/a"]],
    ["lrzip -o gen/a.lrz gen/a", ["/repo/gen/a.lrz"]],
    ["zopfli gen/a", ["/repo/gen/a.gz"]],
    ["mksquashfs gen/src gen/a.squashfs", ["/repo/gen/a.squashfs"]],
    ["mksquashfs gen/src gen/more gen/a.squashfs -comp xz", ["/repo/gen/a.squashfs"]],
    ["unsquashfs -d gen/out gen/a.squashfs", ["/repo/gen/out"]],
    ["unsquashfs gen/a.squashfs", ["/repo/squashfs-root"]],
    ["unsquashfs -l gen/a.squashfs", []],
    ["genisoimage -o gen/a.iso -V LABEL gen/src", ["/repo/gen/a.iso"]],
    ["mkisofs -o gen/a.iso gen/src", ["/repo/gen/a.iso"]],
    ["xorriso -outdev gen/a.iso -map gen/src /", ["/repo/gen/a.iso"]],
    ["cabextract -d gen/out gen/a.cab", ["/repo/gen/out"]],
    ["cabextract -l gen/a.cab", []],
    ["innoextract -d gen/out gen/setup.exe", ["/repo/gen/out"]],
    ["innoextract --list gen/setup.exe", []],
    ["unshield -d gen/out x gen/data1.cab", ["/repo/gen/out"]],
    ["unshield l gen/data1.cab", []],
    ["xar -cf gen/a.xar gen/src", ["/repo/gen/a.xar"]],
    ["xar -xf gen/a.xar -C gen/out", ["/repo/gen/out"]],
    ["xar -tf gen/a.xar", []],
    ["makeself gen/src gen/a.run Label ./setup.sh", ["/repo/gen/a.run"]],
    ["lha a gen/a.lzh gen/src", ["/repo/gen/a.lzh"]],
    ["lha x gen/a.lzh", ["/repo"]],
    ["lha l gen/a.lzh", []],
    ["arj a gen/a.arj gen/src", ["/repo/gen/a.arj"]],
    ["zoo a gen/a.zoo gen/src", ["/repo/gen/a.zoo"]],
    ["zpaq a gen/a.zpaq gen/src", ["/repo/gen/a.zpaq"]],
    ["zpaq x gen/a.zpaq -to gen/out", ["/repo/gen/out"]],
    ["zpaq l gen/a.zpaq", []],
    ["dar -c gen/backup -R gen/src", ["/repo/gen/backup.1.dar"]],
    ["dar -x gen/backup -R gen/out", ["/repo/gen/out"]],
    ["dar -l gen/backup", []],
    ["dpkg-deb -b gen/pkg gen/a.deb", ["/repo/gen/a.deb"]],
    ["dpkg-deb -b gen/pkg", ["/repo/gen/pkg.deb"]],
    ["dpkg-deb -x gen/a.deb gen/out", ["/repo/gen/out"]],
    ["dpkg-deb -e gen/a.deb gen/control", ["/repo/gen/control"]],
    ["dpkg-deb -c gen/a.deb", []],
    ["zipcloak gen/a.zip", ["/repo/gen/a.zip"]],
    ["zipnote -w gen/a.zip", ["/repo/gen/a.zip"]],
    ["zipnote gen/a.zip", []],
    ["advzip -z gen/a.zip", ["/repo/gen/a.zip"]],
    ["advzip -l gen/a.zip", []],
    ["wimcapture gen/src gen/a.wim", ["/repo/gen/a.wim"]],
    ["wimapply gen/a.wim 1 gen/out", ["/repo/gen/out"]],
    ["constructor gen/a", []],
    ["tar --constructor -cf gen/a.tar gen/src", ["/repo/gen/a.tar"]],
    ["npx tar -cf gen/a.tar gen/src", ["/repo/gen/a.tar"]],
    ["sudo gzip gen/a", ["/repo/gen/a.gz"]],
    ["cd gen && tar -cf a.tar src", ["/repo/gen/a.tar"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["sed -i gen/f", ["/repo/gen/f"]],
    ["zip -9 gen/a.zip gen/src", ["/repo/gen/a.zip"]],
    ["gzip -9 gen/a", ["/repo/gen/a.gz"]],
    ["zstd -19 gen/a", ["/repo/gen/a.zst"]],
    ["gzip -q gen/a", ["/repo/gen/a.gz"]],
    ["xz -q gen/a", ["/repo/gen/a.xz"]],
    ["zstd -q gen/a", ["/repo/gen/a.zst"]],
    ["bzip2 -q gen/a", ["/repo/gen/a.bz2"]],
    ["brotli -q 5 gen/a", ["/repo/gen/a.br"]],
    ["brotli -q5 gen/a", ["/repo/gen/a.br"]],
    ["tar -xsf gen/a.tar", ["/repo"]],
    ["tar -x -s -f gen/a.tar", ["/repo"]],
    ["tar -csf gen/a.tar gen/src", ["/repo/gen/a.tar"]],
    ["bsdtar -x -s /old/new/ -f gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["pax -r -t gen/out", ["/repo/gen/out"]],
    ["pax -r -t -f gen/a.tar member.txt", ["/repo/member.txt"]],
    ];
    for (const [command, expected] of cases) {
      expect(shellWrites(command, "/repo"), command).toEqual(expected);
    }
  });
});
