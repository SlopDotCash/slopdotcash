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

describe("shellWrites archives", () => {
  it("counts the archive, extracted members and derived compressed file an archive tool writes", () => {
    const cases: [string, string[]][] = [
    ["tar -czf gen/a.tar.gz src", ["/repo/gen/a.tar.gz"]],
    ["tar --create --gzip --file=gen/a.tar.gz src", ["/repo/gen/a.tar.gz"]],
    ["tar czf gen/a.tar.gz src", ["/repo/gen/a.tar.gz"]],
    ["tar -cf gen/a.tar --exclude gen src", ["/repo/gen/a.tar"]],
    ["tar --exclude=gen -cfgen/a.tar src", ["/repo/gen/a.tar"]],
    ["tar -rf gen/a.tar src/new.txt", ["/repo/gen/a.tar"]],
    ["tar -uf gen/a.tar src/new.txt", ["/repo/gen/a.tar"]],
    ["tar -xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["tar --extract --file gen/a.tar --directory=gen/out", ["/repo/gen/out"]],
    ["tar xf gen/a.tar -C gen/out src/foo.txt", ["/repo/gen/out/src/foo.txt"]],
    ["tar -xf gen/a.tar src/foo.txt src/bar.txt", ["/repo/src/foo.txt", "/repo/src/bar.txt"]],
    ["tar -xf gen/a.tar", ["/repo"]],
    ["tar -c --listed-incremental=gen/snap -f gen/a.tar src", ["/repo/gen/snap", "/repo/gen/a.tar"]],
    ["bsdtar -czf gen/a.tgz src", ["/repo/gen/a.tgz"]],
    ["gtar -xf gen/a.tar -C gen/out", ["/repo/gen/out"]],
    ["tar -tf gen/a.tar", []],
    ["tar tf gen/a.tar", []],
    ["tar -df gen/a.tar", []],
    ["tar -xOf gen/a.tar src/foo.txt", []],
    ["tar -czf - src", []],
    ["tar -c src", []],
    ["zip -r gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -r -x '*.md' gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -P secret -r gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -u gen/a.zip src/new.txt", ["/repo/gen/a.zip"]],
    ["zip -d gen/a.zip src/old.txt", ["/repo/gen/a.zip"]],
    ["zip -r --out gen/b.zip gen/a.zip", ["/repo/gen/a.zip", "/repo/gen/b.zip"]],
    ["zip -T gen/a.zip", []],
    ["zip --test gen/a.zip", []],
    ["zip -r -T gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip -rT gen/a.zip src", ["/repo/gen/a.zip"]],
    ["zip --test gen/a.zip src/a.txt", ["/repo/gen/a.zip"]],
    ["zip -d -T gen/a.zip src/old.txt", ["/repo/gen/a.zip"]],
    ["zip -T --out gen/b.zip gen/a.zip", ["/repo/gen/a.zip", "/repo/gen/b.zip"]],
    ["zip -P secret -T gen/a.zip", []],
    ["zip -x '*T*' -T gen/a.zip", []],
    ["zip -sf gen/a.zip", []],
    ["zip -sf gen/a.zip src", []],
    ["zip -r - src", []],
    ["unzip gen/a.zip -d gen/out", ["/repo/gen/out"]],
    ["unzip -o gen/a.zip src/foo.txt -d gen/out", ["/repo/gen/out/src/foo.txt"]],
    ["unzip -j gen/a.zip src/foo.txt -d gen/out", ["/repo/gen/out/foo.txt"]],
    ["unzip gen/a.zip -x '*.md' -d gen/out", ["/repo/gen/out"]],
    ["unzip gen/a.zip", ["/repo"]],
    ["unzip -l gen/a.zip", []],
    ["unzip -t gen/a.zip", []],
    ["unzip -p gen/a.zip src/foo.txt", []],
    ["7z a gen/a.7z src", ["/repo/gen/a.7z"]],
    ["7z a -tzip -psecret gen/a.zip src", ["/repo/gen/a.zip"]],
    ["7z u gen/a.7z src/new.txt", ["/repo/gen/a.7z"]],
    ["7z d gen/a.7z src/old.txt", ["/repo/gen/a.7z"]],
    ["7z x gen/a.7z -ogen/out", ["/repo/gen/out"]],
    ["7z x gen/a.7z -ogen/out src/foo.txt", ["/repo/gen/out/src/foo.txt"]],
    ["7z e gen/a.7z -ogen/out src/foo.txt", ["/repo/gen/out/foo.txt"]],
    ["7z l gen/a.7z", []],
    ["7z t gen/a.7z", []],
    ["7za a gen/a.7z src", ["/repo/gen/a.7z"]],
    ["rar a -r gen/a.rar src", ["/repo/gen/a.rar"]],
    ["rar u gen/a.rar src/new.txt", ["/repo/gen/a.rar"]],
    ["rar x gen/a.rar gen/out/", ["/repo/gen/out"]],
    ["rar e gen/a.rar src/foo.txt gen/out/", ["/repo/gen/out/foo.txt"]],
    ["rar l gen/a.rar", []],
    ["rar t gen/a.rar", []],
    ["unrar x gen/a.rar gen/out/", ["/repo/gen/out"]],
    ["unrar l gen/a.rar", []],
    ["gzip gen/file.txt", ["/repo/gen/file.txt.gz"]],
    ["gzip -9 -k gen/file.txt", ["/repo/gen/file.txt.gz"]],
    ["gzip -S .zz gen/file.txt", ["/repo/gen/file.txt.zz"]],
    ["gzip --suffix=.zz gen/file.txt", ["/repo/gen/file.txt.zz"]],
    ["gunzip gen/file.txt.gz", ["/repo/gen/file.txt"]],
    ["gzip -d gen/file.txt.gz", ["/repo/gen/file.txt"]],
    ["gunzip gen/a.tgz", ["/repo/gen/a.tar"]],
    ["pigz gen/file.txt", ["/repo/gen/file.txt.gz"]],
    ["bzip2 gen/file.txt", ["/repo/gen/file.txt.bz2"]],
    ["bunzip2 gen/file.txt.bz2", ["/repo/gen/file.txt"]],
    ["pbzip2 gen/file.txt", ["/repo/gen/file.txt.bz2"]],
    ["xz -T4 gen/file.txt", ["/repo/gen/file.txt.xz"]],
    ["xz --format=xz --check=crc32 gen/file.txt", ["/repo/gen/file.txt.xz"]],
    ["unxz gen/file.txt.xz", ["/repo/gen/file.txt"]],
    ["pxz gen/file.txt", ["/repo/gen/file.txt.xz"]],
    ["zstd gen/file.txt", ["/repo/gen/file.txt.zst"]],
    ["zstd -o gen/out.zst gen/file.txt", ["/repo/gen/out.zst"]],
    ["zstd --output=gen/out.zst gen/file.txt", ["/repo/gen/out.zst"]],
    ["unzstd gen/file.txt.zst", ["/repo/gen/file.txt"]],
    ["zstd -d gen/file.txt.zst -o gen/file.txt", ["/repo/gen/file.txt"]],
    ["lz4 gen/file.txt", ["/repo/gen/file.txt.lz4"]],
    ["lz4 gen/file.txt gen/out.lz4", ["/repo/gen/out.lz4"]],
    ["lz4 -d gen/file.txt.lz4 gen/file.txt", ["/repo/gen/file.txt"]],
    ["unlz4 gen/file.txt.lz4", ["/repo/gen/file.txt"]],
    ["brotli gen/file.txt", ["/repo/gen/file.txt.br"]],
    ["brotli -o gen/out.br gen/file.txt", ["/repo/gen/out.br"]],
    ["brotli -d gen/file.txt.br", ["/repo/gen/file.txt"]],
    ["lzip gen/file.txt", ["/repo/gen/file.txt.lz"]],
    ["unlzip gen/file.txt.lz", ["/repo/gen/file.txt"]],
    ["lzop gen/file.txt", ["/repo/gen/file.txt.lzo"]],
    ["compress gen/file.txt", ["/repo/gen/file.txt.Z"]],
    ["uncompress gen/file.txt.Z", ["/repo/gen/file.txt"]],
    ["gzip gen/a.txt gen/b.txt", ["/repo/gen/a.txt.gz", "/repo/gen/b.txt.gz"]],
    ["gzip -c gen/file.txt", []],
    ["gzip -t gen/file.txt.gz", []],
    ["gzip -l gen/file.txt.gz", []],
    ["xz -l gen/file.txt.xz", []],
    ["zstd -t gen/file.txt.zst", []],
    ["brotli -t gen/file.txt.br", []],
    ["gzip", []],
    ["zcat gen/file.txt.gz", []],
    ["jar cf gen/a.jar -C classes .", ["/repo/gen/a.jar"]],
    ["jar cfe gen/a.jar com.example.Main -C classes .", ["/repo/gen/a.jar"]],
    ["jar --create --file=gen/a.jar -C classes .", ["/repo/gen/a.jar"]],
    ["jar uf gen/a.jar -C classes New.class", ["/repo/gen/a.jar"]],
    ["jar xf gen/a.jar", ["/repo"]],
    ["jar xf gen/a.jar com/example/Main.class", ["/repo/com/example/Main.class"]],
    ["jar tf gen/a.jar", []],
    ["ar rcs gen/lib.a a.o b.o", ["/repo/gen/lib.a"]],
    ["ar -rcs gen/lib.a a.o", ["/repo/gen/lib.a"]],
    ["ar x gen/lib.a a.o", ["/repo/a.o"]],
    ["ar t gen/lib.a", []],
    ["ar p gen/lib.a a.o", []],
    ["cpio -o -O gen/a.cpio", ["/repo/gen/a.cpio"]],
    ["cpio --create --file=gen/a.cpio", ["/repo/gen/a.cpio"]],
    ["cpio -i -F gen/a.cpio -D gen/out", ["/repo/gen/out"]],
    ["cpio -id < gen/a.cpio", ["/repo"]],
    ["cpio -it -F gen/a.cpio", []],
    ["cpio -p gen/out", ["/repo/gen/out"]],
    ["ditto -c -k src gen/a.zip", ["/repo/gen/a.zip"]],
    ["ditto -x -k gen/a.zip gen/out", ["/repo/gen/out"]],
    ["ditto src gen/out", ["/repo/gen/out"]],
    ["python3 -m zipfile -c gen/a.zip src", ["/repo/gen/a.zip"]],
    ["python3 -m zipfile -e gen/a.zip gen/out", ["/repo/gen/out"]],
    ["python3 -m zipfile -l gen/a.zip", []],
    ["python -m tarfile -c gen/a.tar src", ["/repo/gen/a.tar"]],
    ["python -m tarfile -e gen/a.tar gen/out", ["/repo/gen/out"]],
    ["python -m tarfile -l gen/a.tar", []],
    ["pnpm exec tar -czf gen/a.tar.gz src", ["/repo/gen/a.tar.gz"]],
    ["sudo zip -r gen/a.zip src", ["/repo/gen/a.zip"]],
    ["uv run python -m zipfile -c gen/a.zip src", ["/repo/gen/a.zip"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["sed -i s/a/b/ gen/f", ["/repo/s/a/b", "/repo/gen/f"]],
    ["cd gen && tar -czf a.tar.gz ../src", ["/repo/gen/a.tar.gz"]],
    ["ls gen", []],
    ["cat gen/a.tar", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
