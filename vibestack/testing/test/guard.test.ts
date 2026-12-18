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
    expect(shellWrites("echo ok # note
echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites pbzip2", () => {
  it("counts the files a pbzip2 run writes", () => {
    expect(shellWrites("pbzip2 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("pbzip2 -kf9 gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2", "/repo/gen/b.txt.bz2"]);
    expect(shellWrites("pbzip2 --best --force gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("pbzip2 -z gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("pbzip2 -p4 -b15k -m500 -S512 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("pbzip2 -d gen/a.txt.bz2", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pbzip2 --decompress gen/a.txt.bz2", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pbzip2 -d -m500 gen/a.txt.bz2", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pbzip2 --ignore-trailing-garbage=1 -d gen/a.txt.bz2", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pbzip2 gen/a.txt.bz2", "/repo")).toEqual(["/repo/gen/a.txt.bz2.bz2"]);
    expect(shellWrites("npx pbzip2 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("pnpm exec pbzip2 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("/usr/bin/pbzip2 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
    expect(shellWrites("cd gen && pbzip2 a.txt", "/repo")).toEqual(["/repo/gen/a.txt.bz2"]);
  });

  it("does not count pbzip2 runs that write no named file", () => {
    expect(shellWrites("pbzip2", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -c gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 --stdout gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -t gen/a.txt.bz2", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 --help", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -V", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 --version", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -p gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -p4x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -d -r gen/a.txt.bz2", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -d -9 gen/a.txt.bz2", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -d -b9 gen/a.txt.bz2", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 gen/a.txt -k", "/repo")).toEqual([]);
    expect(shellWrites("pbzip2 -- gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo pbzip2 gen/a.txt", "/repo")).toEqual([]);
  });
});
