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

describe("shellWrites archive or compression tools", () => {
  it("counts what an archive or compression tool writes", () => {
    expect(shellWrites("tar -czf gen/archive.tar.gz src", "/repo")).toEqual(["/repo/gen/archive.tar.gz"]);
    expect(shellWrites("tar cf gen/archive.tar src", "/repo")).toEqual(["/repo/gen/archive.tar"]);
    expect(shellWrites("tar -xf archive.tar.gz -C gen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("zip -r gen/archive.zip src", "/repo")).toEqual(["/repo/gen/archive.zip"]);
    expect(shellWrites("unzip archive.zip -d gen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("7z a gen/archive.7z src", "/repo")).toEqual(["/repo/gen/archive.7z"]);
    expect(shellWrites("7z x archive.7z -ogen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("rar a gen/archive.rar src", "/repo")).toEqual(["/repo/gen/archive.rar"]);
    expect(shellWrites("unrar x archive.rar gen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("gzip gen/data.txt", "/repo")).toEqual(["/repo/gen/data.txt.gz"]);
    expect(shellWrites("gunzip gen/data.txt.gz", "/repo")).toEqual(["/repo/gen/data.txt"]);
    expect(shellWrites("xz -k gen/data.txt", "/repo")).toEqual(["/repo/gen/data.txt.xz"]);
    expect(shellWrites("zstd -o gen/data.txt.zst data.txt", "/repo")).toEqual(["/repo/gen/data.txt.zst"]);
    expect(shellWrites("brotli gen/data.txt", "/repo")).toEqual(["/repo/gen/data.txt.br"]);
    expect(shellWrites("lz4 data.txt gen/data.txt.lz4", "/repo")).toEqual(["/repo/gen/data.txt.lz4"]);
    expect(shellWrites("jar cf gen/app.jar -C classes .", "/repo")).toEqual(["/repo/gen/app.jar"]);
    expect(shellWrites("cpio -o -O gen/archive.cpio", "/repo")).toEqual(["/repo/gen/archive.cpio"]);
    expect(shellWrites("ar rcs gen/libapp.a main.o util.o", "/repo")).toEqual(["/repo/gen/libapp.a"]);
    expect(shellWrites("cabextract -d gen/extracted archive.cab", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("unar -o gen/extracted archive.zip", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("ditto -c -k src gen/archive.zip", "/repo")).toEqual(["/repo/gen/archive.zip"]);
    expect(shellWrites("sudo tar -czf gen/archive.tar.gz src", "/repo")).toEqual(["/repo/gen/archive.tar.gz"]);
    expect(shellWrites("cd gen && zip -r archive.zip src", "/repo")).toEqual(["/repo/gen/archive.zip"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("tar -tzf archive.tar.gz", "/repo")).toEqual([]);
    expect(shellWrites("unzip -l archive.zip", "/repo")).toEqual([]);
    expect(shellWrites("7z l archive.7z", "/repo")).toEqual([]);
    expect(shellWrites("gzip -c data.txt", "/repo")).toEqual([]);
    expect(shellWrites("rar l archive.rar", "/repo")).toEqual([]);
  });
});
