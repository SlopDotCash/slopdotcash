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

describe("shellWrites git archive and bundle", () => {
  it("counts the file git archive -o writes", () => {
    expect(shellWrites("git archive -o spec/lock.json HEAD", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("git archive --output=gen/a.tar HEAD", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("git archive -ogen/a.tar HEAD", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("git archive HEAD -o gen/a.tar", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("git archive -o gen/first.tar -o gen/second.tar HEAD", "/repo")).toEqual(["/repo/gen/second.tar"]);
    expect(shellWrites("git archive --prefix -o HEAD", "/repo")).toEqual([]);
  });

  it("does not count archive stdout or a cancelled output", () => {
    expect(shellWrites("git archive -o - HEAD", "/repo")).toEqual([]);
    expect(shellWrites("git archive -o gen/f --no-output HEAD", "/repo")).toEqual([]);
  });

  it("counts the file git bundle create writes", () => {
    expect(shellWrites("git bundle create gen/x.bundle HEAD", "/repo")).toEqual(["/repo/gen/x.bundle"]);
    expect(shellWrites("git bundle create --version=3 gen/x.bundle HEAD", "/repo")).toEqual(["/repo/gen/x.bundle"]);
  });

  it("does not count bundle forms that write no file", () => {
    expect(shellWrites("git bundle verify gen/x.bundle", "/repo")).toEqual([]);
    expect(shellWrites("git bundle create gen/x.bundle", "/repo")).toEqual([]);
    expect(shellWrites("git bundle create --version=9 gen/x.bundle HEAD", "/repo")).toEqual([]);
  });

  it("resolves the file in the directory git -C names", () => {
    expect(shellWrites("git -C sub archive -o gen/a.tar HEAD", "/repo")).toEqual(["/repo/sub/gen/a.tar"]);
    expect(shellWrites("git -C sub -C inner bundle create x.bundle HEAD", "/repo")).toEqual(["/repo/sub/inner/x.bundle"]);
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
