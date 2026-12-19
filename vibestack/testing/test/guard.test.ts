import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decide, shellDeletes, shellWrites } from "../../guard.ts";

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

describe("in-place compressors", () => {
  it("counts both names a compressor replaces, and the operand it removes", () => {
    expect(shellWrites("gzip a.txt b.txt", "/repo")).toEqual(["/repo/a.txt.gz", "/repo/a.txt", "/repo/b.txt.gz", "/repo/b.txt"]);
    expect(shellDeletes("gzip a.txt b.txt", "/repo")).toEqual(["/repo/a.txt", "/repo/b.txt"]);
    expect(shellWrites("gunzip a.txt.gz", "/repo")).toEqual(["/repo/a.txt", "/repo/a.txt.gz"]);
    expect(shellDeletes("gunzip a.txt.gz", "/repo")).toEqual(["/repo/a.txt.gz"]);
    expect(shellWrites("bzip2 a.txt", "/repo")).toEqual(["/repo/a.txt.bz2", "/repo/a.txt"]);
    expect(shellWrites("xz -d a.txt.xz", "/repo")).toEqual(["/repo/a.txt", "/repo/a.txt.xz"]);
    expect(shellWrites("zstd a.txt", "/repo")).toEqual(["/repo/a.txt.zst", "/repo/a.txt"]);
    expect(shellWrites("unzstd a.txt.zst", "/repo")).toEqual(["/repo/a.txt", "/repo/a.txt.zst"]);
    expect(shellWrites("compress a.txt", "/repo")).toEqual(["/repo/a.txt.Z", "/repo/a.txt"]);
    expect(shellWrites("pigz -p 4 a.txt", "/repo")).toEqual(["/repo/a.txt.gz", "/repo/a.txt"]);
    expect(shellWrites("gzip -S .zz a.txt", "/repo")).toEqual(["/repo/a.txt.zz", "/repo/a.txt"]);
    expect(shellWrites("gzip -S.zz a.txt", "/repo")).toEqual(["/repo/a.txt.zz", "/repo/a.txt"]);
    expect(shellWrites("gunzip -S .zz a.txt.zz", "/repo")).toEqual(["/repo/a.txt", "/repo/a.txt.zz"]);
    expect(shellWrites("gzip --suffix=.zz a.txt", "/repo")).toEqual(["/repo/a.txt.zz", "/repo/a.txt"]);
    expect(shellWrites("xz --format=raw -T0 a.txt", "/repo")).toEqual(["/repo/a.txt.xz", "/repo/a.txt"]);
    expect(shellWrites("sudo gzip a.txt", "/repo")).toEqual(["/repo/a.txt.gz", "/repo/a.txt"]);
    expect(shellWrites("cd sub && gzip a.txt", "/repo")).toEqual(["/repo/sub/a.txt.gz", "/repo/sub/a.txt"]);
  });

  it("counts only the new name when the operand is kept, as brotli keeps it without --rm", () => {
    expect(shellWrites("gzip -k a.txt", "/repo")).toEqual(["/repo/a.txt.gz"]);
    expect(shellDeletes("gzip -k a.txt", "/repo")).toEqual([]);
    expect(shellWrites("gzip --keep a.txt", "/repo")).toEqual(["/repo/a.txt.gz"]);
    expect(shellWrites("brotli a.txt", "/repo")).toEqual(["/repo/a.txt.br"]);
    expect(shellDeletes("brotli a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -d a.txt.br", "/repo")).toEqual(["/repo/a.txt"]);
    expect(shellWrites("brotli --rm a.txt", "/repo")).toEqual(["/repo/a.txt.br", "/repo/a.txt"]);
    expect(shellDeletes("brotli --rm a.txt", "/repo")).toEqual(["/repo/a.txt"]);
    expect(shellWrites("brotli -q 5 a.txt", "/repo")).toEqual(["/repo/a.txt.br"]);
  });

  it("counts the file -o names, and the directory --output-dir-flat or --output-dir-mirror writes into", () => {
    expect(shellWrites("zstd -o out.zst a.txt", "/repo")).toEqual(["/repo/out.zst", "/repo/a.txt"]);
    expect(shellDeletes("zstd -o out.zst a.txt", "/repo")).toEqual(["/repo/a.txt"]);
    expect(shellWrites("zstd -k -o out.zst a.txt", "/repo")).toEqual(["/repo/out.zst"]);
    expect(shellDeletes("zstd -k -o out.zst a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -o out.br a.txt", "/repo")).toEqual(["/repo/out.br"]);
    expect(shellWrites("zstd --output-dir-flat packed a.txt", "/repo")).toEqual(["/repo/packed/a.txt.zst", "/repo/a.txt"]);
    expect(shellWrites("zstd --output-dir-flat packed gen/f.ts", "/repo")).toEqual(["/repo/packed/f.ts.zst", "/repo/gen/f.ts"]);
    expect(shellWrites("zstd --output-dir-mirror packed gen/f.ts", "/repo")).toEqual(["/repo/packed/gen/f.ts.zst", "/repo/gen/f.ts"]);
    expect(shellWrites("zstd -k --output-dir-mirror . gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts.zst"]);
    expect(shellDeletes("zstd -k --output-dir-mirror . gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("zstd --output-dir-mirror=packed gen/f.ts", "/repo")).toEqual(["/repo/packed/gen/f.ts.zst", "/repo/gen/f.ts"]);
    expect(shellWrites("zstd -d --output-dir-mirror packed gen/f.ts.zst", "/repo")).toEqual(["/repo/packed/gen/f.ts", "/repo/gen/f.ts.zst"]);
    expect(shellWrites("unzstd --output-dir-mirror packed gen/f.ts.zst", "/repo")).toEqual(["/repo/packed/gen/f.ts", "/repo/gen/f.ts.zst"]);
    expect(shellWrites("zstd -k --output-dir-mirror packed /srv/gen/f.ts", "/repo")).toEqual(["/repo/packed/srv/gen/f.ts.zst"]);
    expect(shellWrites("zstd -k --output-dir-mirror . --output-dir-flat packed gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts.zst"]);
    expect(shellWrites("zstd -k --output-dir-flat packed --output-dir-mirror . gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts.zst"]);
    expect(shellWrites("zstd --train a.txt -o dict.zst", "/repo")).toEqual(["/repo/dict.zst"]);
    expect(shellDeletes("zstd --train a.txt -o dict.zst", "/repo")).toEqual([]);
  });

  it("does not count a compressor reading to stdout, testing, listing or benchmarking", () => {
    for (const command of ["gzip -c a.txt", "gzip -dc a.txt.gz", "gzip --stdout a.txt", "gzip --stdou a.txt", "gzip -t a.txt.gz", "gzip --tes a.txt.gz", "gzip -l a.txt.gz", "bzip2 -dc a.txt.bz2", "xz --test a.txt.xz", "zstd --list a.txt.zst", "zstd -b a.txt", "gzip --help"]) {
      expect(shellWrites(command, "/repo")).toEqual([]);
      expect(shellDeletes(command, "/repo")).toEqual([]);
    }
    expect(shellWrites("gzip -c a.txt > packed.gz", "/repo")).toEqual(["/repo/packed.gz"]);
    expect(shellWrites("gzip a.txt > packed.gz", "/repo")).toEqual(["/repo/packed.gz", "/repo/a.txt.gz", "/repo/a.txt"]);
    expect(shellWrites("gzip --decomp a.txt.gz", "/repo")).toEqual(["/repo/a.txt", "/repo/a.txt.gz"]);
  });

  it("guards owned, evidence and test paths a compressor replaces", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-compressor-"));
    fs.writeFileSync(path.join(root, "package.json"), "{}\n");
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "");
    fs.mkdirSync(path.join(root, "gen"));
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
    for (const command of ["gzip gen/f.ts", "gunzip gen/f.ts.gz", "gzip spec/lock.json", "gunzip spec/lock.json.gz", "bzip2 gen/f.ts", "xz -d gen/f.ts.xz", "zstd gen/f.ts", "brotli gen/f.ts", "zstd -o gen/out.zst notes.txt", "gzip -S .zz gen/f.ts", "zstd -k --output-dir-mirror . gen/f.ts", "zstd -dk --output-dir-mirror . gen/f.ts.zst", "zstd -k --output-dir-mirror . --output-dir-flat packed gen/f.ts"]) {
      expect(kind(command)).toBe("deny");
    }
    for (const command of ["gzip test/traces/run.json", "gunzip test/traces/run.json.gz", "gzip test/foo.test.ts", "xz test/foo.test.ts", "brotli --rm test/foo.test.ts", "zstd -k --output-dir-mirror . test/traces/run.json"]) {
      expect(kind(command)).toBe("ask");
    }
    for (const command of ["gzip -c gen/f.ts", "gzip -t gen/f.ts.gz", "gzip -l gen/f.ts.gz", "gzip -k test/foo.test.ts", "brotli test/foo.test.ts", "gzip notes.txt", "gunzip notes.txt.gz", "zstd -k --output-dir-flat . gen/f.ts", "zstd -k --output-dir-mirror packed notes.txt"]) {
      expect(kind(command)).toBe("allow");
    }
  });
});
