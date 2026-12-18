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

describe("shellWrites plzip", () => {
  it("counts the files a plzip run writes", () => {
    expect(shellWrites("plzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("plzip -kf9 gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz", "/repo/gen/b.txt.lz"]);
    expect(shellWrites("plzip --best --force gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("plzip -n 4 -s 8MiB -m36 -B1MiB gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("plzip -o gen/out.lz gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/out.lz"]);
    expect(shellWrites("plzip --output=gen/out.lz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lz"]);
    expect(shellWrites("plzip -o gen/out", "/repo")).toEqual(["/repo/gen/out.lz"]);
    expect(shellWrites("plzip -d -o gen/out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("plzip gen/a.txt -o gen/out.lz", "/repo")).toEqual(["/repo/gen/out.lz"]);
    expect(shellWrites("plzip -d gen/a.txt.lz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("plzip --decompress gen/a.tlz", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("plzip -d gen/archive", "/repo")).toEqual(["/repo/gen/archive.out"]);
    expect(shellWrites("plzip -F gen/a.txt.lz", "/repo")).toEqual(["/repo/gen/a.txt.lz.lz"]);
    expect(shellWrites("plzip gen/a.txt.lz gen/b.txt", "/repo")).toEqual(["/repo/gen/b.txt.lz"]);
    expect(shellWrites("plzip -- -weird", "/repo")).toEqual(["/repo/-weird.lz"]);
    expect(shellWrites("plzip --outp=gen/out.lz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lz"]);
    expect(shellWrites("npx plzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("pnpm exec plzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("/usr/bin/plzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
    expect(shellWrites("cd gen && plzip a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lz"]);
  });

  it("does not count plzip runs that write no named file", () => {
    expect(shellWrites("plzip", "/repo")).toEqual([]);
    expect(shellWrites("plzip -", "/repo")).toEqual([]);
    expect(shellWrites("plzip -c gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -c -o gen/out.lz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -o - gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -t gen/a.txt.lz", "/repo")).toEqual([]);
    expect(shellWrites("plzip -l gen/a.txt.lz", "/repo")).toEqual([]);
    expect(shellWrites("plzip --help gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip --version gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip --check-lib", "/repo")).toEqual([]);
    expect(shellWrites("plzip --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -o", "/repo")).toEqual([]);
    expect(shellWrites("plzip --output= gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip -n four gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("plzip gen/a.txt.lz", "/repo")).toEqual([]);
    expect(shellWrites("plzip --f gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo plzip gen/a.txt", "/repo")).toEqual([]);
  });
});
