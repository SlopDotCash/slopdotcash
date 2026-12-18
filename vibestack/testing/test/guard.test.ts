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


describe("shellWrites lrzip", () => {
  it("counts the files an lrzip run writes", () => {
    expect(shellWrites("lrzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz", "/repo/gen/b.txt.lrz"]);
    expect(shellWrites("lrzip -fv gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip --force --verbose gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip -o gen/out.lrz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lrz"]);
    expect(shellWrites("lrzip -ogen/out.lrz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lrz"]);
    expect(shellWrites("lrzip --outfile=gen/out.lrz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lrz"]);
    expect(shellWrites("lrzip --outfile gen/out.lrz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.lrz"]);
    expect(shellWrites("lrzip -o gen/out.lrz -", "/repo")).toEqual(["/repo/gen/out.lrz"]);
    expect(shellWrites("lrzip -O gen/sub gen/a.txt", "/repo")).toEqual(["/repo/gen/sub/a.txt.lrz"]);
    expect(shellWrites("lrzip --outdir=gen/sub gen/a.txt", "/repo")).toEqual(["/repo/gen/sub/a.txt.lrz"]);
    expect(shellWrites("lrzip -S .zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lrzip --suffix=.zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("lrzip -d gen/a.txt.lrz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lrzip --decompress gen/a.txt.lrz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lrunzip gen/a.txt.lrz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lrzip -d -S .zz gen/a.txt.zz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("lrzip -d -O gen/sub gen/a.txt.lrz", "/repo")).toEqual(["/repo/gen/sub/a.txt"]);
    expect(shellWrites("lrzip -L 9 -p 4 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip -L9 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip gen/a.txt -f", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip -- -weird", "/repo")).toEqual(["/repo/-weird.lrz"]);
    expect(shellWrites("lrzip -e gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("lrzip --encrypt=hunter2 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("npx lrzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("pnpm exec lrzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("/usr/bin/lrzip gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
    expect(shellWrites("cd gen && lrzip a.txt", "/repo")).toEqual(["/repo/gen/a.txt.lrz"]);
  });
  it("does not count lrzip runs that write nothing tracked", () => {
    expect(shellWrites("lrzip", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -", "/repo")).toEqual([]);
    expect(shellWrites("lrzcat gen/a.txt.lrz", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -t gen/a.txt.lrz", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --test gen/a.txt.lrz", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -i gen/a.txt.lrz", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --info gen/a.txt.lrz", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -h", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --help", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -V", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -r gen", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --recursive gen", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -o - gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -o gen/out.lrz gen/a.txt gen/b.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -o gen/out.lrz -O gen/sub gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -L 0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -L", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -p 0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip --force=x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -S gen/.zz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("lrzip -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo lrzip gen/a.txt", "/repo")).toEqual([]);
  });
});
