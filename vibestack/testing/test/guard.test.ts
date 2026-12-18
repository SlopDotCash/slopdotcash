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

describe("shellWrites lbzip2", () => {
  it("counts the files an lbzip2 run writes", () => {
    const cases: [string, string[]][] = [
      ["lbzip2 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -9vf gen/a.txt gen/b.txt", ["/repo/gen/a.txt.bz2", "/repo/gen/b.txt.bz2"]],
      ["lbzip2 --best --force gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -n 4 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -n4 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -k gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 gen/a.txt -k", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -d gen/a.txt.bz2", ["/repo/gen/a.txt"]],
      ["lbzip2 --decompress gen/a.txt.bz2", ["/repo/gen/a.txt"]],
      ["lbunzip2 gen/a.txt.bz2", ["/repo/gen/a.txt"]],
      ["lbunzip2 -z gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -d gen/archive.tbz", ["/repo/gen/archive.tar"]],
      ["lbzip2 -d gen/archive.tbz2", ["/repo/gen/archive.tar"]],
      ["lbzip2 -d gen/archive.tz2", ["/repo/gen/archive.tar"]],
      ["lbzip2 -d gen/a.txt", ["/repo/gen/a.txt.out"]],
      ["lbzip2 gen/a.txt.bz2 gen/b.txt", ["/repo/gen/b.txt.bz2"]],
      ["lbzip2 - gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["lbzip2 -- -weird", ["/repo/-weird.bz2"]],
      ["lbzip2 -S -q gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["npx lbzip2 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["pnpm exec lbzip2 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["/usr/bin/lbzip2 gen/a.txt", ["/repo/gen/a.txt.bz2"]],
      ["cd gen && lbzip2 a.txt", ["/repo/gen/a.txt.bz2"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo")).toEqual(expected);
  });

  it("does not count lbzip2 forms that write nothing it can name", () => {
    const commands = ["lbzip2", "lbzip2 -", "lbzip2 -c gen/a.txt.bz2", "lbzip2 --stdout gen/a.txt.bz2", "lbzip2 -t gen/a.txt.bz2", "lbzip2 --test gen/a.txt.bz2", "lbzcat gen/a.txt.bz2", "lbzip2 -h", "lbzip2 --help", "lbzip2 -V", "lbzip2 --version", "lbzip2 -L", "lbzip2 --bogus gen/a.txt", "lbzip2 -r gen", "lbzip2 -0 gen/a.txt", "lbzip2 -n gen/a.txt", "lbzip2 -n", "lbzip2 -n 0 gen/a.txt", "lbzip2 --keep=x gen/a.txt", "lbzip2 -dz gen/a.txt", "lbzip2 gen/a.txt.bz2", "lbzip2 gen/archive.tbz", "lbzip2 -o gen/out.bz2 gen/a.txt", "echo lbzip2 gen/a.txt"];
    for (const command of commands) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
