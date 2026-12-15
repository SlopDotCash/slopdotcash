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

describe("shellWrites objcopy", () => {
  it("counts the output operand, and the only operand it rewrites in place", () => {
    expect(shellWrites("objcopy in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy -S spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("objcopy -O binary in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy -Obinary in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy --output-target=binary in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy --only-keep-debug in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy -j .text in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy -j.text in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy in.o gen/f -S", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("objcopy -- in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sudo objcopy in.o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && objcopy in.o f", "/repo")).toEqual(["/repo/gen/f"]);
  });
  it("counts each --dump-section file beside the output", () => {
    expect(shellWrites("objcopy --dump-section .text=test/traces/dump in.o gen/f", "/repo")).toEqual(["/repo/gen/f", "/repo/test/traces/dump"]);
    expect(shellWrites("objcopy --dump=.text=gen/dump src.o", "/repo")).toEqual(["/repo/src.o", "/repo/gen/dump"]);
  });
  it("does not count forms objcopy refuses or that write to standard output", () => {
    expect(shellWrites("objcopy --help in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy -V in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy --bogus in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy -Z in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy --strip in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy --verbose=x in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy --dump-section dump in.o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("objcopy in.o gen/f extra", "/repo")).toEqual([]);
    expect(shellWrites("objcopy in.o -", "/repo")).toEqual([]);
    expect(shellWrites("objcopy -O binary", "/repo")).toEqual([]);
  });
});
