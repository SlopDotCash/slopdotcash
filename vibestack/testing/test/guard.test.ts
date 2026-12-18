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

describe("shellWrites bzip3", () => {
  it("counts the files a bzip3 run writes", () => {
    const writes: Array<[string, string[]]> = [
      ["bzip3 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -e gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -z gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 --encode gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -d gen/a.txt.bz3", ["/repo/gen/a.txt"]],
      ["bunzip3 gen/a.txt.bz3", ["/repo/gen/a.txt"]],
      ["bzip3 --decode gen/a.txt.bz3", ["/repo/gen/a.txt"]],
      ["bzip3 gen/a.txt gen/out.bz3", ["/repo/gen/out.bz3"]],
      ["bzip3 -d gen/a.txt.bz3 gen/out.txt", ["/repo/gen/out.txt"]],
      ["bzip3 -f gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -k -v gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -b 16 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -b16 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 --block=511 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 --block 1 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -j 4 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 --jobs=2 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 gen/a.txt -f", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -- -weird", ["/repo/-weird.bz3"]],
      ["bzip3 --rm gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["npx bzip3 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["pnpm exec bzip3 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["/usr/bin/bzip3 gen/a.txt", ["/repo/gen/a.txt.bz3"]],
      ["cd gen && bzip3 a.txt", ["/repo/gen/a.txt.bz3"]],
      ["bzip3 -B gen/a.txt gen/b.txt", ["/repo/gen/a.txt.bz3", "/repo/gen/b.txt.bz3"]],
      ["bzip3 -Bd gen/a.txt.bz3 gen/b.txt.bz3", ["/repo/gen/a.txt", "/repo/gen/b.txt"]],
      ["bzip3 --batch gen/a.txt", ["/repo/gen/a.txt.bz3"]],
    ];
    for (const [line, expected] of writes) expect(shellWrites(line, "/repo")).toEqual(expected);
  });

  it("does not count bzip3 runs that write no file", () => {
    for (const line of ["bzip3", "bzip3 -", "bzip3 -c gen/a.txt", "bz3cat gen/a.txt.bz3", "bzip3 -dc gen/a.txt.bz3", "bzip3 -t gen/a.txt.bz3", "bzip3 -h", "bzip3 -V", "bzip3 -d gen/a.txt", "bzip3 gen/a.txt gen/b.txt gen/c.txt", "bzip3 -x gen/a.txt", "bzip3 --bogus gen/a.txt", "bzip3 -b 0 gen/a.txt", "bzip3 -b 512 gen/a.txt", "bzip3 -b", "bzip3 -j 0 gen/a.txt", "bzip3 --block=x gen/a.txt", "echo bzip3 gen/a.txt"]) {
      expect(shellWrites(line, "/repo")).toEqual([]);
    }
  });
});
