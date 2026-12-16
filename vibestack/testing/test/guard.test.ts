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

  describe("shellWrites strace", () => {
    it("counts the trace file strace writes", () => {
      expect(shellWrites("strace -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -ogen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace --output=gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace --output gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -fo gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -ff -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -A -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -c -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -e trace=write -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace --trace write -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -p 1234 -o gen/trace.txt", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -o gen/trace.txt -p 1234", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -o gen/first.txt -o gen/trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -o - true", "/repo")).toEqual(["/repo/-"]);
      expect(shellWrites("cd gen && strace -o trace.txt true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
      expect(shellWrites("strace -o gen/trace.txt -- true", "/repo")).toEqual(["/repo/gen/trace.txt"]);
    });

    it("does not count strace forms that write no named file", () => {
      expect(shellWrites("strace true", "/repo")).toEqual([]);
      expect(shellWrites("strace echo -o gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace -- true -o gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace -h -o gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace -o gen/trace.txt -h", "/repo")).toEqual([]);
      expect(shellWrites("strace -V --output=gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace --help -o gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace --tips -o gen/trace.txt", "/repo")).toEqual([]);
      expect(shellWrites("strace -e trace=write true", "/repo")).toEqual([]);
      expect(shellWrites("strace --output-append-mode true", "/repo")).toEqual([]);
      expect(shellWrites("strace --output-separately true", "/repo")).toEqual([]);
    });
  });
