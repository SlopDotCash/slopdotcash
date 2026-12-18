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

describe("shellWrites brotli", () => {
  it("counts the files a brotli run writes", () => {
    expect(shellWrites("brotli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("brotli -kf9 gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.br", "/repo/gen/b.txt.br"]);
    expect(shellWrites("brotli --best --force gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("brotli -q 11 -w 22 --large_window=30 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("brotli -D gen/dict -C aGVsbG8= gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("brotli -S .zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("brotli --suffix=.b gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.b"]);
    expect(shellWrites("brotli -S.zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("brotli gen/a.txt -S .zz", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("brotli -o gen/out.br gen/a.txt", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli --output=gen/out.br gen/a.txt", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli --output gen/out.br gen/a.txt", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli -ogen/out.br gen/a.txt", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli gen/a.txt -o gen/out.br", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli -o gen/out.br", "/repo")).toEqual(["/repo/gen/out.br"]);
    expect(shellWrites("brotli -d -o gen/out gen/a.txt.br", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("brotli -d gen/a.txt.br", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("unbrotli gen/a.txt.br", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("brotli -d -S .zz gen/a.txt.zz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("brotli -d gen/a.txt.br gen/archive gen/b.txt.br", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("brotli - gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("brotli -- -weird", "/repo")).toEqual(["/repo/-weird.br"]);
    expect(shellWrites("brotli -j gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("npx brotli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("pnpm exec brotli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("/usr/bin/brotli gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
    expect(shellWrites("cd gen && brotli a.txt", "/repo")).toEqual(["/repo/gen/a.txt.br"]);
  });

  it("does not count brotli runs that write no named file", () => {
    expect(shellWrites("brotli", "/repo")).toEqual([]);
    expect(shellWrites("brotli -", "/repo")).toEqual([]);
    expect(shellWrites("brotli -c gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -s gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli --stdout gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -t gen/a.txt.br", "/repo")).toEqual([]);
    expect(shellWrites("brotli --test gen/a.txt.br", "/repo")).toEqual([]);
    expect(shellWrites("brotli -h gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli --help gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -V gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli --version gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brcat gen/a.txt.br", "/repo")).toEqual([]);
    expect(shellWrites("brotli --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -r gen", "/repo")).toEqual([]);
    expect(shellWrites("brotli -o", "/repo")).toEqual([]);
    expect(shellWrites("brotli --output= gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -q 12 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -q eleven gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -w 25 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli --large_window=31 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -S", "/repo")).toEqual([]);
    expect(shellWrites("brotli -o gen/out.br gen/a.txt gen/b.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("brotli --force=x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo brotli gen/a.txt", "/repo")).toEqual([]);
  });
});
