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

describe("shellWrites lz4", () => {
  it("counts the files an lz4 run writes", () => {
    expect(shellWrites("lz4 input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("lz4 -zf9 input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("lz4 --compress --best --force input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("lz4 -d gen/input.txt.lz4 gen/input.txt", "/repo")).toEqual(["/repo/gen/input.txt"]);
    expect(shellWrites("unlz4 gen/input.txt.lz4 gen/input.txt", "/repo")).toEqual(["/repo/gen/input.txt"]);
    expect(shellWrites("lz4 - gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("lz4 -m gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz4", "/repo/gen/b.txt.lz4"]);
    expect(shellWrites("lz4 --multiple -d gen/a.txt.lz4 gen/b.txt.lz4", "/repo")).toEqual(["/repo/gen/a.txt", "/repo/gen/b.txt"]);
    expect(shellWrites("lz4 -D dict.bin input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("npx lz4 input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("pnpm exec lz4 input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("/usr/bin/lz4 input.txt gen/input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
    expect(shellWrites("cd gen && lz4 ../input.txt input.txt.lz4", "/repo")).toEqual(["/repo/gen/input.txt.lz4"]);
  });
  it("does not count lz4 runs that write no named file", () => {
    expect(shellWrites("lz4 input.txt", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -c input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4cat gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -t gen/input.txt.lz4 gen/input.txt", "/repo")).toEqual([]);
    expect(shellWrites("lz4 --list gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 --help input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 --version input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 --bogus input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -x input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("lz4 input.txt gen/input.txt.lz4 extra.txt", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -m -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -r gen", "/repo")).toEqual([]);
    expect(shellWrites("lz4 -l -m gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lz4 input.txt -", "/repo")).toEqual([]);
    expect(shellWrites("lz4 input.txt /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("lz4 input.txt gen/input.txt.lz4 -D", "/repo")).toEqual([]);
    expect(shellWrites("lz4 --threads 2 input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
    expect(shellWrites("echo lz4 input.txt gen/input.txt.lz4", "/repo")).toEqual([]);
  });
});
