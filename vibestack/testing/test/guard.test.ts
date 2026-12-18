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

describe("shellWrites pigz", () => {
  it("counts the files a pigz run writes", () => {
    expect(shellWrites("pigz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("pigz -kf9 gen/a.txt gen/b.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz", "/repo/gen/b.txt.gz"]);
    expect(shellWrites("pigz --best --force gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("pigz -S .zz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("pigz -z gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zz"]);
    expect(shellWrites("pigz -K gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.zip"]);
    expect(shellWrites("pigz -d gen/a.txt.gz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("unpigz gen/a.txt.gz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pigz -d -S .zz gen/a.txt.zz", "/repo")).toEqual(["/repo/gen/a.txt"]);
    expect(shellWrites("pigz -p 4 -b 256 gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("npx pigz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("pnpm exec pigz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("/usr/bin/pigz gen/a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
    expect(shellWrites("cd gen && pigz a.txt", "/repo")).toEqual(["/repo/gen/a.txt.gz"]);
  });
  it("does not count pigz runs that write no named file", () => {
    expect(shellWrites("pigz", "/repo")).toEqual([]);
    expect(shellWrites("pigz -", "/repo")).toEqual([]);
    expect(shellWrites("pigz -c gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz -l gen/a.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("pigz -t gen/a.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("pigz --help gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz --version gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz --bogus gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz -x gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz -r gen", "/repo")).toEqual([]);
    expect(shellWrites("pigz gen/a.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("pigz -d gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz -d -N gen/a.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("pigz -S", "/repo")).toEqual([]);
    expect(shellWrites("pigz --suffix=.zz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("pigz -S zz gen/a.txt", "/repo")).toEqual([]);
    expect(shellWrites("unpigz -d gen/a.txt.gz", "/repo")).toEqual([]);
    expect(shellWrites("echo pigz gen/a.txt", "/repo")).toEqual([]);
  });
});
