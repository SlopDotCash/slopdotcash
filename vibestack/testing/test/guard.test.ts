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

describe("count the whole file-placement verb family as writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("cp src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("mv src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp a b gen/d", "/repo")).toEqual(["/repo/gen/d/a", "/repo/gen/d/b"]);
    expect(shellWrites("cp -t gen a b", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("install -m 644 src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("ln -s src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("touch gen/f gen/g", "/repo")).toEqual(["/repo/gen/f", "/repo/gen/g"]);
    expect(shellWrites("mkdir -p gen/d", "/repo")).toEqual(["/repo/gen/d"]);
    expect(shellWrites("dd if=/dev/zero of=gen/f bs=1 count=1", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("truncate -s 0 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("rsync -a src/ gen/d/", "/repo")).toEqual(["/repo/gen/d"]);
    expect(shellWrites("sudo cp src gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && cp ../src f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cp --help", "/repo")).toEqual([]);
    expect(shellWrites("rsync -a src/ user@host:/srv/d/", "/repo")).toEqual([]);
    expect(shellWrites("ls gen", "/repo")).toEqual([]);
    expect(shellWrites("cat gen/f", "/repo")).toEqual([]);
  });
});
