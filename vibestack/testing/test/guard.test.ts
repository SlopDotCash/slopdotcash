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

describe("shellWrites archive tools", () => {
  it("counts where a tar, zip, unzip, 7z, rar, jar, ar, cpio, pax or compressor run puts its archive or unpacks it", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["tar -czf gen/a.tgz src", ["/repo/gen/a.tgz"]],
    ["tar cf gen/a.tar src", ["/repo/gen/a.tar"]],
    ["tar -c -f gen/a.tar -C src .", ["/repo/gen/a.tar"]],
    ["tar --create --file=gen/a.tar src", ["/repo/gen/a.tar"]],
    ["tar -rf gen/a.tar extra", ["/repo/gen/a.tar"]],
    ["tar -uf gen/a.tar extra", ["/repo/gen/a.tar"]],
    ["tar --delete -f gen/a.tar member", ["/repo/gen/a.tar"]],
    ["tar -czf gen/a.tgz --exclude=gen src", ["/repo/gen/a.tgz"]],
    ["tar -cf gen/a.tar -T gen/list.txt", ["/repo/gen/a.tar"]],
    ["tar -cg gen/snap -f gen/a.tar src", ["/repo/gen/a.tar","/repo/gen/snap"]],
    ["bsdtar -czf gen/a.tgz src", ["/repo/gen/a.tgz"]],
    ["tar -xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["tar xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["tar -x -f gen/a.tar", ["/repo"]],
    ["cd gen && tar -xf ../a.tar", ["/repo/gen"]],
    ["tar --extract --file gen/a.tar --directory gen/out", ["/repo/gen/out"]],
    ["tar -xf - -C gen/out", ["/repo/gen/out"]],
    ["gtar -xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["zip -r gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip gen/a.zip src -x '*.log'", ["/repo/gen/a.zip"]],
    ["zip -9 -P secret gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -b gen/tmp -r gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -u gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -d gen/a.zip member", ["/repo/gen/a.zip"]],
    ["zip -FF gen/broken.zip --out gen/fixed.zip", ["/repo/gen/fixed.zip"]],
    ["zipnote -w gen/a.zip", ["/repo/gen/a.zip"]],
    ["zipcloak gen/a.zip", ["/repo/gen/a.zip"]],
    ["zipcloak -O gen/enc.zip gen/a.zip", ["/repo/gen/enc.zip"]],
    ["unzip gen/a.zip -d gen/out", ["/repo/gen/out"]],
    ["unzip -o gen/a.zip member -d gen/out", ["/repo/gen/out"]],
    ["unzip gen/a.zip", ["/repo"]],
    ["cd gen && unzip ../a.zip", ["/repo/gen"]],
    ["unzip -P secret gen/a.zip -d gen/out", ["/repo/gen/out"]],
    ["7z a gen/a.7z src", ["/repo/gen/a.7z"]],
    ["7z a -tzip gen/a.zip src", ["/repo/gen/a.zip"]],
    ["7z a -psecret gen/a.7z src", ["/repo/gen/a.7z"]],
    ["7z u gen/a.7z src", ["/repo/gen/a.7z"]],
    ["7z d gen/a.7z member", ["/repo/gen/a.7z"]],
    ["7z x gen/a.7z -ogen/out", ["/repo/gen/out"]],
    ["7z e gen/a.7z -o gen/out", ["/repo/gen/out"]],
    ["7z x gen/a.7z", ["/repo"]],
    ["7za a gen/a.7z src", ["/repo/gen/a.7z"]],
    ["rar a gen/a.rar src", ["/repo/gen/a.rar"]],
    ["rar a -psecret gen/a.rar src", ["/repo/gen/a.rar"]],
    ["unrar x gen/a.rar gen/out", ["/repo/gen/out"]],
    ["unrar e gen/a.rar", ["/repo"]],
    ["jar cf gen/a.jar -C classes .", ["/repo/gen/a.jar"]],
    ["jar cfm gen/a.jar gen/manifest.mf -C classes .", ["/repo/gen/a.jar"]],
    ["jar uf gen/a.jar extra.class", ["/repo/gen/a.jar"]],
    ["jar xf gen/a.jar", ["/repo"]],
    ["jar --create --file gen/a.jar -C classes .", ["/repo/gen/a.jar"]],
    ["jar --extract --file gen/a.jar", ["/repo"]],
    ["jar i gen/a.jar", ["/repo/gen/a.jar"]],
    ["ar rcs gen/lib.a a.o b.o", ["/repo/gen/lib.a"]],
    ["ar x gen/lib.a", ["/repo"]],
    ["ar --output=gen/out x gen/lib.a", ["/repo/gen/out"]],
    ["ranlib gen/lib.a", ["/repo/gen/lib.a"]],
    ["cpio -o -F gen/a.cpio", ["/repo/gen/a.cpio"]],
    ["cpio -i -F gen/a.cpio -D gen/out", ["/repo/gen/out"]],
    ["cpio -id gen/a.cpio", ["/repo"]],
    ["cpio -p -d gen/out", ["/repo/gen/out"]],
    ["pax -wf gen/a.tar src", ["/repo/gen/a.tar"]],
    ["pax -rf gen/a.tar", ["/repo"]],
    ["pax -rw src gen/out", ["/repo/gen/out"]],
    ["cabextract -d gen/out gen/a.cab", ["/repo/gen/out"]],
    ["gzip gen/f", ["/repo/gen/f.gz"]],
    ["gzip -k gen/f src/g", ["/repo/gen/f.gz","/repo/src/g.gz"]],
    ["gzip -9 gen/f", ["/repo/gen/f.gz"]],
    ["gzip -S .zz gen/f", ["/repo/gen/f.zz"]],
    ["gunzip gen/f.gz", ["/repo/gen/f"]],
    ["gzip -d gen/f.tgz", ["/repo/gen/f.tar"]],
    ["gzip -r gen", ["/repo/gen"]],
    ["bzip2 gen/f", ["/repo/gen/f.bz2"]],
    ["bunzip2 gen/f.bz2", ["/repo/gen/f"]],
    ["xz gen/f", ["/repo/gen/f.xz"]],
    ["xz -T 4 gen/f", ["/repo/gen/f.xz"]],
    ["unxz gen/f.xz", ["/repo/gen/f"]],
    ["zstd gen/f", ["/repo/gen/f.zst"]],
    ["zstd -19 gen/f", ["/repo/gen/f.zst"]],
    ["zstd -o gen/out.zst gen/f", ["/repo/gen/out.zst"]],
    ["zstd -d gen/f.zst", ["/repo/gen/f"]],
    ["unzstd gen/f.zst", ["/repo/gen/f"]],
    ["zstd --output-dir-flat gen/out gen/f", ["/repo/gen/out/f.zst"]],
    ["lz4 gen/f", ["/repo/gen/f.lz4"]],
    ["lz4 gen/f gen/out.lz4", ["/repo/gen/out.lz4"]],
    ["lz4 -d gen/f.lz4 gen/f", ["/repo/gen/f"]],
    ["unlz4 gen/f.lz4", ["/repo/gen/f"]],
    ["brotli gen/f", ["/repo/gen/f.br"]],
    ["brotli -q 11 -o gen/out.br gen/f", ["/repo/gen/out.br"]],
    ["brotli -d gen/f.br", ["/repo/gen/f"]],
    ["lzip gen/f", ["/repo/gen/f.lz"]],
    ["lunzip gen/f.lz", ["/repo/gen/f"]],
    ["pigz -p 4 gen/f", ["/repo/gen/f.gz"]],
    ["pbzip2 -p4 gen/f", ["/repo/gen/f.bz2"]],
    ["compress gen/f", ["/repo/gen/f.Z"]],
    ["uncompress gen/f.Z", ["/repo/gen/f"]],
    ["lzop gen/f", ["/repo/gen/f.lzo"]],
    ["lzma gen/f", ["/repo/gen/f.lzma"]],
    ["unlzma gen/f.lzma", ["/repo/gen/f"]],
    ["sudo tar -czf gen/a.tgz src", ["/repo/gen/a.tgz"]],
    ["pnpm exec tar -czf gen/a.tgz src", ["/repo/gen/a.tgz"]],
    ["busybox unzip gen/a.zip -d gen/out", ["/repo/gen/out"]],
    ["sudo gzip gen/f", ["/repo/gen/f.gz"]],
    ["tar -tf gen/a.tar", []],
    ["tar tf gen/a.tar", []],
    ["tar -df gen/a.tar", []],
    ["tar -xOf gen/a.tar member", []],
    ["tar --extract --to-stdout -f gen/a.tar", []],
    ["tar -czf - src", []],
    ["tar -c src", []],
    ["tar --help", []],
    ["zip -T gen/a.zip", []],
    ["zip -v gen/a.zip", []],
    ["zip -r - src", []],
    ["zipnote gen/a.zip", []],
    ["unzip -l gen/a.zip", []],
    ["unzip -t gen/a.zip", []],
    ["unzip -p gen/a.zip member", []],
    ["unzip -Z gen/a.zip", []],
    ["zipinfo gen/a.zip", []],
    ["funzip gen/a.zip", []],
    ["7z l gen/a.7z", []],
    ["7z t gen/a.7z", []],
    ["7z x -so gen/a.7z", []],
    ["rar l gen/a.rar", []],
    ["unrar t gen/a.rar", []],
    ["rar p gen/a.rar", []],
    ["jar tf gen/a.jar", []],
    ["ar t gen/lib.a", []],
    ["ar p gen/lib.a", []],
    ["cpio -it -F gen/a.cpio", []],
    ["cpio -o", []],
    ["pax -f gen/a.tar", []],
    ["cabextract -l gen/a.cab", []],
    ["gzip -c gen/f", []],
    ["gzip -t gen/f.gz", []],
    ["gzip -l gen/f.gz", []],
    ["zcat gen/f.gz", []],
    ["bzip2 -dc gen/f.bz2", []],
    ["xz -l gen/f.xz", []],
    ["zstd -c gen/f", []],
    ["zstdcat gen/f.zst", []],
    ["lz4 -c gen/f", []],
    ["brotli -t gen/f.br", []],
    ["gzip --help", []],
    ["gzip --version", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
