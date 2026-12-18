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

describe("shellWrites lzop", () => {
  it("counts the files an lzop run writes", () => {
    expect(shellWrites("lzop gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("lzop -9vf gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo", "/repo/gen/b.txt.lzo"]);
    expect(shellWrites("lzop --best --force gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("lzop --filter=16 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("lzop -S .zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lzop --suffix=.zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lzop -S.zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lzop gen/a.txt -S .zz", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lzop -o gen/out.lzo gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop --output=gen/out.lzo gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop --output gen/out.lzo gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop -ogen/out.lzo gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop gen/a.txt -o gen/out.lzo", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop -o gen/out.lzo -", "/repo")).toEqual(["/repo/gen/out.lzo"]);
    expect(shellWrites("lzop -pgen/out gen/a.txt", "/repo")).toEqual(["/repo/gen/out/a.txt.lzo"]);
    expect(shellWrites("lzop --path=gen/out gen/a.txt", "/repo")).toEqual(["/repo/gen/out/a.txt.lzo"]);
    expect(shellWrites("lzop -p gen/a.txt", "/repo")).toEqual(["/repo/a.txt.lzo"]);
    expect(shellWrites("lzop -d gen/a.txt.lzo", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lzop --decompress gen/a.txt.lzo", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lzop -d gen/archive.tzo", "/repo")).toEqual(["/repo/gen/archive.tar"]);
    expect(shellWrites("lzop -d -S .zz gen/a.txt.zz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lzop -d -pgen/out gen/a.txt.lzo", "/repo")).toEqual(["/repo/gen/out/a.txt"]);
    expect(shellWrites("lzop -d gen/a.txt.lzo gen/b.txt.lzo gen/c.txt", "/repo")).toEqual(["/repo/gen/a.txt", "/repo/gen/b.txt"]);
    expect(shellWrites("lzop - gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("lzop -- -weird", "/repo")).toEqual(["/repo/-weird.lzo"]);
    expect(shellWrites("lzop -ff gen/a.txt.lzo", "/repo")).toEqual(["/repo/gen/a.txt.lzo.lzo"]);
    expect(shellWrites("lzop -U gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("npx lzop gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("pnpm exec lzop gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("/usr/bin/lzop gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
    expect(shellWrites("cd gen && lzop a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lzo"]);
  });

  it("does not count stdout, inspection, stored-name or invalid lzop runs", () => {
    expect(shellWrites("lzop", "/repo")).toEqual([]);
    expect(shellWrites("lzop -", "/repo")).toEqual([]);
    expect(shellWrites("lzop -c gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop --stdout gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -t gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop --test gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop -l gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop --ls gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop --info gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop -h", "/repo")).toEqual([]);
    expect(shellWrites("lzop --help", "/repo")).toEqual([]);
    expect(shellWrites("lzop -V", "/repo")).toEqual([]);
    expect(shellWrites("lzop --version", "/repo")).toEqual([]);
    expect(shellWrites("lzop -I", "/repo")).toEqual([]);
    expect(shellWrites("lzop -L", "/repo")).toEqual([]);
    expect(shellWrites("lzop -x gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop -dN gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -z gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -r gen", "/repo")).toEqual([]);
    expect(shellWrites("lzop -o", "/repo")).toEqual([]);
    expect(shellWrites("lzop --output= gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -S zz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop -S .a.b gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop --filter=17 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop gen/a.txt.lzo", "/repo")).toEqual([]);
    expect(shellWrites("lzop -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lzop --force=x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo lzop gen/a.txt", "/repo")).toEqual([]);
  });
});
