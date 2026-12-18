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

describe("shellWrites pixz", () => {
  it("counts the files a pixz run writes", () => {
    expect(shellWrites("pixz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz gen/a.tar", "/repo")).toEqual(["/repo/gen/a.tpxz"]);
    expect(shellWrites("pixz -d gen/a.txt.pxz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pixz -d gen/a.tpxz", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("pixz gen/a.txt gen/out.pxz", "/repo")).toEqual(["/repo/gen/out.pxz"]);
    expect(shellWrites("pixz -d gen/a.txt.pxz gen/out.txt", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("pixz -i gen/a.txt -o gen/out.pxz", "/repo")).toEqual(["/repo/gen/out.pxz"]);
    expect(shellWrites("pixz -o gen/out.pxz", "/repo")).toEqual(["/repo/gen/out.pxz"]);
    expect(shellWrites("pixz -o gen/out.pxz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.pxz"]);
    expect(shellWrites("pixz -ogen/out.pxz gen/a.txt", "/repo")).toEqual(["/repo/gen/out.pxz"]);
    expect(shellWrites("pixz -i gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -t gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -e -9 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -9e gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -p 4 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -p4 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -f 2.5 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -q 8 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -x gen/member -o gen/out.tar gen/a.tpxz", "/repo")).toEqual(["/repo/gen/out.tar"]);
    expect(shellWrites("pixz -x gen/member -i gen/a.tpxz -o gen/out.tar", "/repo")).toEqual(["/repo/gen/out.tar"]);
    expect(shellWrites("pixz gen/a.txt -t", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pixz -- -weird", "/repo")).toEqual(["/repo/-weird.pxz"]);
    expect(shellWrites("npx pixz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("pnpm exec pixz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("/usr/bin/pixz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
    expect(shellWrites("cd gen && pixz a.txt", "/repo")).toEqual(["/repo/gen/a.txt.pxz"]);
  });
  it("does not count pixz runs that write no named file", () => {
    expect(shellWrites("pixz", "/repo")).toEqual([]);
    expect(shellWrites("pixz -", "/repo")).toEqual([]);
    expect(shellWrites("pixz -l gen/a.tpxz", "/repo")).toEqual([]);
    expect(shellWrites("pixz -l -o gen/out.txt gen/a.tpxz", "/repo")).toEqual([]);
    expect(shellWrites("pixz -h gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -x gen/member gen/a.tpxz", "/repo")).toEqual([]);
    expect(shellWrites("pixz -o - gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -d gen/a.txt.xz", "/repo")).toEqual([]);
    expect(shellWrites("pixz -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -z gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -p 0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -p", "/repo")).toEqual([]);
    expect(shellWrites("pixz -f 0 gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -q x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz gen/a.txt gen/b.txt gen/c.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -i gen/a.txt gen/b.txt", "/repo")).toEqual([]);
    expect(shellWrites("pixz -o gen/a.pxz -o gen/b.pxz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo pixz gen/a.txt", "/repo")).toEqual([]);
  });
});
