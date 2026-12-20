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

// Option spellings follow the tools' own documentation: tar creating,
// listing and extracting with -f naming the archive and -C the directory
// (https://www.gnu.org/software/tar/manual/tar.html), 7z taking a command
// letter with the archive operand after its switches and -o naming the
// output directory (https://manpages.debian.org/unstable/7zip/7z.1.en.html),
// zstd deriving the .zst beside its input and stripping it on decompression
// unless -o names the output (https://manpages.debian.org/testing/zstd/zstd.1.en.html),
// and unzip extracting into -d's directory while -l lists and -p streams
// (https://www.qnx.com/developers/docs/7.0.0/com.qnx.doc.neutrino.utilities/topic/u/unzip.html).
describe("shellWrites archive tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file an archive or compression tool writes", () => {
    const cases: [string, string[]][] = [
    ["tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar -czf gen/app.tar.gz src", ["/repo/gen/app.tar.gz"]],
    ["tar --create --file=gen/app.tar --exclude=*.log src", ["/repo/gen/app.tar"]],
    ["tar -cf gen/app.tar -C src .", ["/repo/gen/app.tar"]],
    ["tar -rf gen/app.tar src/app.js", ["/repo/gen/app.tar"]],
    ["tar -uf gen/app.tar src/app.js", ["/repo/gen/app.tar"]],
    ["tar -Af gen/app.tar gen/other.tar", ["/repo/gen/app.tar"]],
    ["tar --delete -f gen/app.tar app.js", ["/repo/gen/app.tar"]],
    ["tar -xf gen/app.tar -C gen/out", ["/repo/gen/out"]],
    ["tar xf gen/app.tar", ["/repo"]],
    ["tar -xf gen/app.tar gen/out/app.js", ["/repo/gen/out/app.js"]],
    ["tar -xf gen/app.tar -C gen/out app.js lib/util.js", ["/repo/gen/out/app.js", "/repo/gen/out/lib/util.js"]],
    ["tar -xf gen/app.tar.gz --one-top-level", ["/repo/app"]],
    ["tar -xf gen/app.tar --one-top-level=gen/out", ["/repo/gen/out"]],
    ["tar -tf gen/app.tar", []],
    ["tar tf gen/app.tar", []],
    ["tar -df gen/app.tar", []],
    ["tar -cf - src", []],
    ["tar -xf gen/app.tar -O app.js", []],
    ["tar -cf host:gen/app.tar src", []],
    ["tar -cf gen/app.tar -g gen/app.snap src", ["/repo/gen/app.tar", "/repo/gen/app.snap"]],
    ["tar -tf gen/app.tar --index-file=gen/app.index", ["/repo/gen/app.index"]],
    ["tar --label --help -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar --label=--dry-run -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar --help", []],
    ["tar -cf gen/app.tar --constructor src", ["/repo/gen/app.tar"]],
    ["tar -W -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar --verify -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar -Wcf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar -cWf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar cWf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar -w -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["tar -xf gen/app.tar -W app.js", ["/repo/app.js"]],
    ["tar -W -xf gen/app.tar -C gen/out app.js", ["/repo/gen/out/app.js"]],
    ["gtar -W -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["gtar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["bsdtar -cf gen/app.zip --format zip src", ["/repo/gen/app.zip"]],
    ["bsdtar -xf gen/app.tar -C gen/out", ["/repo/gen/out"]],
    ["bsdtar -W exclude=*.log -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["bsdtar -W exclude=*.log -xf gen/app.tar -C gen/out", ["/repo/gen/out"]],
    ["bsdtar -Wcheck-links -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["bsdtar cWf exclude=*.log gen/app.tar src", ["/repo/gen/app.tar"]],
    ["star -c -f=gen/app.tar src", ["/repo/gen/app.tar"]],
    ["star -c -w -f=gen/app.tar src", ["/repo/gen/app.tar"]],
    ["star -t -f=gen/app.tar", []],
    ["zip -r gen/app.zip src", ["/repo/gen/app.zip"]],
    ["zip gen/app src/app.js", ["/repo/gen/app.zip"]],
    ["zip -P secret gen/app.zip src/app.js", ["/repo/gen/app.zip"]],
    ["zip -P --help gen/app.zip src/app.js", ["/repo/gen/app.zip"]],
    ["zip -r gen/app.zip src -x *.log", ["/repo/gen/app.zip"]],
    ["zip -s 10m gen/app.zip src/app.js", ["/repo/gen/app.z01", "/repo/gen/app.zip"]],
    ["zip -d gen/app.zip app.js", ["/repo/gen/app.zip"]],
    ["zip -T gen/app.zip", []],
    ["zip -FF gen/broken.zip --out gen/fixed.zip", ["/repo/gen/fixed.zip"]],
    ["zip -FF gen/broken.zip", []],
    ["zip - gen/app.js", []],
    ["unzip gen/app.zip -d gen/out", ["/repo/gen/out"]],
    ["unzip gen/app.zip", ["/repo"]],
    ["unzip gen/app.zip app.js lib/util.js -d gen/out", ["/repo/gen/out/app.js", "/repo/gen/out/lib/util.js"]],
    ["unzip -l gen/app.zip", []],
    ["unzip -t gen/app.zip", []],
    ["unzip -p gen/app.zip app.js", []],
    ["unzip -P secret gen/app.zip -d gen/out", ["/repo/gen/out"]],
    ["zipinfo gen/app.zip", []],
    ["zipdetails gen/app.zip", []],
    ["zipnote -w gen/app.zip", ["/repo/gen/app.zip"]],
    ["zipnote gen/app.zip", []],
    ["zipcloak -P secret gen/app.zip", ["/repo/gen/app.zip"]],
    ["zipcloak -d gen/app.zip", ["/repo/gen/app.zip"]],
    ["zipsplit -n 1000000 gen/app.zip", ["/repo/gen/app.z01", "/repo/gen/app.zip"]],
    ["zipsplit -b gen/part gen/app.zip", ["/repo/gen/part.z01", "/repo/gen/part.zip"]],
    ["funzip gen/app.zip", []],
    ["zipgrep pattern gen/app.zip", []],
    ["7z a gen/app.7z src", ["/repo/gen/app.7z"]],
    ["7z a -tzip -mx=9 gen/app.zip src", ["/repo/gen/app.zip"]],
    ["7z a -psecret gen/app.7z src", ["/repo/gen/app.7z"]],
    ["7z u gen/app.7z src/app.js", ["/repo/gen/app.7z"]],
    ["7z d gen/app.7z app.js", ["/repo/gen/app.7z"]],
    ["7z x gen/app.7z -ogen/out", ["/repo/gen/out"]],
    ["7z x gen/app.7z app.js -ogen/out", ["/repo/gen/out/app.js"]],
    ["7z e gen/app.7z", ["/repo"]],
    ["7z x -so gen/app.7z", []],
    ["7z l gen/app.7z", []],
    ["7z t gen/app.7z", []],
    ["7za a gen/app.7z src", ["/repo/gen/app.7z"]],
    ["7zr x gen/app.7z -ogen/out", ["/repo/gen/out"]],
    ["7zz a gen/app.7z src", ["/repo/gen/app.7z"]],
    ["7zzs l gen/app.7z", []],
    ["p7zip a gen/app.7z src", ["/repo/gen/app.7z"]],
    ["rar a gen/app.rar src", ["/repo/gen/app.rar"]],
    ["rar a gen/app src", ["/repo/gen/app.rar"]],
    ["rar a -psecret gen/app.rar src", ["/repo/gen/app.rar"]],
    ["rar x gen/app.rar gen/out/", ["/repo/gen/out"]],
    ["rar l gen/app.rar", []],
    ["rar d gen/app.rar app.js", ["/repo/gen/app.rar"]],
    ["unrar x gen/app.rar gen/out/", ["/repo/gen/out"]],
    ["unrar e gen/app.rar app.js", ["/repo/app.js"]],
    ["unrar l gen/app.rar", []],
    ["arj a gen/app.arj src/app.js", ["/repo/gen/app.arj"]],
    ["arj x gen/app.arj gen/out/", ["/repo/gen/out"]],
    ["unarj x gen/app.arj gen/out/", ["/repo/gen/out"]],
    ["lha c gen/app.lzh src/app.js", ["/repo/gen/app.lzh"]],
    ["lha x gen/app.lzh gen/out/", ["/repo/gen/out"]],
    ["lhasa x gen/app.lzh", ["/repo"]],
    ["lhasa l gen/app.lzh", []],
    ["zoo a gen/app.zoo src/app.js", ["/repo/gen/app.zoo"]],
    ["zoo x gen/app.zoo gen/out/", ["/repo/gen/out"]],
    ["arc a gen/app.arc src/app.js", ["/repo/gen/app.arc"]],
    ["arc l gen/app.arc", []],
    ["unace x gen/app.ace gen/out/", ["/repo/gen/out"]],
    ["unace l gen/app.ace", []],
    ["unar gen/app.zip -o gen/out", ["/repo/gen/out"]],
    ["unar -p secret gen/app.rar", ["/repo"]],
    ["lsar gen/app.zip", []],
    ["ar rcs gen/libapp.a src/app.o", ["/repo/gen/libapp.a"]],
    ["ar d gen/libapp.a app.o", ["/repo/gen/libapp.a"]],
    ["ar x gen/libapp.a app.o", ["/repo/app.o"]],
    ["ar t gen/libapp.a", []],
    ["ranlib gen/libapp.a", ["/repo/gen/libapp.a"]],
    ["jar cf gen/app.jar -C classes .", ["/repo/gen/app.jar"]],
    ["jar --create --file=gen/app.jar -C classes .", ["/repo/gen/app.jar"]],
    ["jar uf gen/app.jar src/app.class", ["/repo/gen/app.jar"]],
    ["jar xf gen/app.jar app/Main.class", ["/repo/app/Main.class"]],
    ["jar tf gen/app.jar", []],
    ["jar -i gen/app.jar", ["/repo/gen/app.jar"]],
    ["cpio -o -O gen/app.cpio", ["/repo/gen/app.cpio"]],
    ["cpio -o", []],
    ["cpio -idmv -D gen/out", ["/repo/gen/out"]],
    ["cpio -i -t -I gen/app.cpio", []],
    ["cpio -pdm gen/out", ["/repo/gen/out"]],
    ["pax -w -f gen/app.pax src", ["/repo/gen/app.pax"]],
    ["pax -w src", []],
    ["pax -r -f gen/app.pax app.js", ["/repo/app.js"]],
    ["pax -rw src gen/out", ["/repo/gen/out"]],
    ["pax -f gen/app.pax", []],
    ["dar -c gen/app -R src", ["/repo/gen/app.1.dar"]],
    ["dar -x gen/app -R gen/out", ["/repo/gen/out"]],
    ["dar -l gen/app", []],
    ["dar -t gen/app", []],
    ["shar -o gen/app.shar src/app.js", ["/repo/gen/app.shar"]],
    ["shar src/app.js", []],
    ["unshar -d gen/out gen/app.shar", ["/repo/gen/out"]],
    ["cabextract -d gen/out gen/app.cab", ["/repo/gen/out"]],
    ["cabextract -l gen/app.cab", []],
    ["gcab -c gen/app.cab src/app.js", ["/repo/gen/app.cab"]],
    ["gcab -x -C gen/out gen/app.cab", ["/repo/gen/out"]],
    ["gcab -l gen/app.cab", []],
    ["lcab src/app.js gen/app.cab", ["/repo/gen/app.cab"]],
    ["zpaq a gen/app.zpaq src", ["/repo/gen/app.zpaq"]],
    ["zpaq x gen/app.zpaq -to gen/out", ["/repo/gen/out"]],
    ["zpaq l gen/app.zpaq", []],
    ["zpaqfranz a gen/app.zpaq src", ["/repo/gen/app.zpaq"]],
    ["zpaqfranz t gen/app.zpaq", []],
    ["ouch compress src gen/app.zip", ["/repo/gen/app.zip"]],
    ["ouch decompress gen/app.zip -d gen/out", ["/repo/gen/out"]],
    ["ouch list gen/app.zip", []],
    ["apack gen/app.tar.gz src", ["/repo/gen/app.tar.gz"]],
    ["aunpack gen/app.tar.gz -X gen/out", ["/repo/gen/out"]],
    ["arepack gen/app.zip gen/app.tar.gz", ["/repo/gen/app.tar.gz"]],
    ["als gen/app.zip", []],
    ["acat gen/app.zip app.js", []],
    ["adiff gen/app.zip gen/other.zip", []],
    ["dtrx gen/app.tar.gz", ["/repo/gen/app"]],
    ["unp gen/app.zip", ["/repo"]],
    ["unp -s gen/app.zip", []],
    ["genisoimage -o gen/app.iso -V APP src", ["/repo/gen/app.iso"]],
    ["mkisofs -o gen/app.iso src", ["/repo/gen/app.iso"]],
    ["genisoimage --print-size src", []],
    ["xorriso -as mkisofs -o gen/app.iso src", ["/repo/gen/app.iso"]],
    ["xorriso -outdev gen/app.iso -map src /", ["/repo/gen/app.iso"]],
    ["xorriso -indev gen/app.iso -osirrox on -extract /app.js gen/out/app.js", ["/repo/gen/out/app.js"]],
    ["osirrox -outdev gen/app.iso -map src /", ["/repo/gen/app.iso"]],
    ["isoinfo -d -i gen/app.iso", []],
    ["python3 -m zipfile -c gen/app.zip src", ["/repo/gen/app.zip"]],
    ["python3 -m zipfile -e gen/app.zip gen/out", ["/repo/gen/out"]],
    ["python3 -m zipfile -l gen/app.zip", []],
    ["python3 -m tarfile -c gen/app.tar src", ["/repo/gen/app.tar"]],
    ["python3 -m tarfile -e gen/app.tar", ["/repo"]],
    ["python3 -m tarfile -l gen/app.tar", []],
    ["zipfile -c gen/app.zip src", ["/repo/gen/app.zip"]],
    ["tarfile -c gen/app.tar src", ["/repo/gen/app.tar"]],
    ["advzip -z gen/app.zip", ["/repo/gen/app.zip"]],
    ["advzip -l gen/app.zip", []],
    ["advdef -z gen/app.png", ["/repo/gen/app.png"]],
    ["kzip gen/app.zip src/app.js", ["/repo/gen/app.zip"]],
    ["zopfli gen/app.log", ["/repo/gen/app.log.gz"]],
    ["zopfli --deflate gen/app.log", ["/repo/gen/app.log.deflate"]],
    ["zopfli -c gen/app.log", []],
    ["gzip gen/app.log", ["/repo/gen/app.log.gz"]],
    ["gzip -9 -k gen/app.log gen/other.log", ["/repo/gen/app.log.gz", "/repo/gen/other.log.gz"]],
    ["gzip --suffix=.zz gen/app.log", ["/repo/gen/app.log.zz"]],
    ["gzip -c gen/app.log", []],
    ["gzip -t gen/app.log.gz", []],
    ["gzip -l gen/app.log.gz", []],
    ["gzip -r gen/logs", ["/repo/gen/logs"]],
    ["gzip -d gen/app.log.gz", ["/repo/gen/app.log"]],
    ["gunzip gen/app.log.gz", ["/repo/gen/app.log"]],
    ["gunzip gen/app.tgz", ["/repo/gen/app.tar"]],
    ["zcat gen/app.log.gz", []],
    ["pigz -p 4 gen/app.log", ["/repo/gen/app.log.gz"]],
    ["unpigz gen/app.log.gz", ["/repo/gen/app.log"]],
    ["bgzip gen/app.vcf", ["/repo/gen/app.vcf.gz"]],
    ["bgzip -I gen/app.vcf.gz.gzi gen/app.vcf", ["/repo/gen/app.vcf.gz", "/repo/gen/app.vcf.gz.gzi"]],
    ["bgzip -r gen/app.vcf.gz", ["/repo/gen/app.vcf.gz.gzi"]],
    ["bzip2 gen/app.log", ["/repo/gen/app.log.bz2"]],
    ["bunzip2 gen/app.log.bz2", ["/repo/gen/app.log"]],
    ["bzcat gen/app.log.bz2", []],
    ["pbzip2 -p4 gen/app.log", ["/repo/gen/app.log.bz2"]],
    ["lbzip2 gen/app.log", ["/repo/gen/app.log.bz2"]],
    ["xz gen/app.log", ["/repo/gen/app.log.xz"]],
    ["xz -T 4 --format=xz gen/app.log", ["/repo/gen/app.log.xz"]],
    ["unxz gen/app.log.xz", ["/repo/gen/app.log"]],
    ["xzcat gen/app.log.xz", []],
    ["lzma gen/app.log", ["/repo/gen/app.log.lzma"]],
    ["unlzma gen/app.log.lzma", ["/repo/gen/app.log"]],
    ["lzcat gen/app.log.lzma", []],
    ["zstd gen/app.log", ["/repo/gen/app.log.zst"]],
    ["zstd -o gen/app.zst gen/app.log", ["/repo/gen/app.zst"]],
    ["zstd --output-dir-flat gen/out gen/app.log", ["/repo/gen/out/app.log.zst"]],
    ["zstd -d gen/app.log.zst", ["/repo/gen/app.log"]],
    ["zstd --train gen/samples -o gen/app.dict", ["/repo/gen/app.dict"]],
    ["zstd -t gen/app.log.zst", []],
    ["zstdmt gen/app.log", ["/repo/gen/app.log.zst"]],
    ["unzstd gen/app.log.zst", ["/repo/gen/app.log"]],
    ["zstdcat gen/app.log.zst", []],
    ["lz4 gen/app.log gen/app.lz4", ["/repo/gen/app.lz4"]],
    ["lz4 gen/app.log", ["/repo/gen/app.log.lz4"]],
    ["lz4 -d gen/app.lz4 gen/app.log", ["/repo/gen/app.log"]],
    ["lz4 -m gen/app.log gen/other.log", ["/repo/gen/app.log.lz4", "/repo/gen/other.log.lz4"]],
    ["unlz4 gen/app.log.lz4", ["/repo/gen/app.log"]],
    ["lz4cat gen/app.log.lz4", []],
    ["brotli gen/app.log", ["/repo/gen/app.log.br"]],
    ["brotli -o gen/app.br gen/app.log", ["/repo/gen/app.br"]],
    ["brotli -d gen/app.log.br", ["/repo/gen/app.log"]],
    ["lzip gen/app.log", ["/repo/gen/app.log.lz"]],
    ["plzip -n 4 gen/app.log", ["/repo/gen/app.log.lz"]],
    ["lunzip gen/app.log.lz", ["/repo/gen/app.log"]],
    ["compress gen/app.log", ["/repo/gen/app.log.Z"]],
    ["uncompress gen/app.log.Z", ["/repo/gen/app.log"]],
    ["lrzip gen/app.log", ["/repo/gen/app.log.lrz"]],
    ["lrunzip gen/app.log.lrz", ["/repo/gen/app.log"]],
    ["snzip gen/app.log", ["/repo/gen/app.log.sz"]],
    ["freeze gen/app.log", ["/repo/gen/app.log.F"]],
    ["melt gen/app.log.F", ["/repo/gen/app.log"]],
    ["fcat gen/app.log.F", []],
    ["gzip --suffix --help gen/app.log", ["/repo/gen/app.log--help"]],
    ["zip --password --dry-run gen/app.zip src/app.js", ["/repo/gen/app.zip"]],
    ["gzip --help gen/app.log", []],
    ["ouch --dry-run compress src gen/app.zip", []],
    ["constructor gen/app.zip", []],
    ["zip --constructor gen/app.zip src/app.js", ["/repo/gen/app.zip"]],
    ["pnpm run archive", []],
    ["pnpm exec ouch compress src gen/app.zip", ["/repo/gen/app.zip"]],
    ["npx ouch compress src gen/app.zip", ["/repo/gen/app.zip"]],
    ["uv run ouch compress src gen/app.zip", ["/repo/gen/app.zip"]],
    ["conda run -n tools tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["timeout 60 tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["sudo tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["env FOO=1 gzip gen/app.log", ["/repo/gen/app.log.gz"]],
    ["/usr/bin/tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["busybox tar -cf gen/app.tar src", ["/repo/gen/app.tar"]],
    ["xvfb-run -a -e gen/xvfb.err 7z a gen/app.7z src", ["/repo/gen/xvfb.err", "/repo/gen/app.7z"]],
    ["gzip $DEST", []],
    ["gzip https://example.com/app.log", []],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
