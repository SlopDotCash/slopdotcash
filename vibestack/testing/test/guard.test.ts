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

describe("shellWrites forensic-recovery", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("photorec /d gen/recovered /cmd /dev/sda", "/repo")).toEqual(["/repo/gen/recovered"]);
    expect(shellWrites("volatility3 -f memory.raw -o gen/dump windows.dumpfiles", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("volatility3 -f memory.raw --output-dir gen/dump windows.filescan", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("volatility3 -f memory.raw -o gen/dump linux.pslist", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("cd gen && photorec /d recovered /cmd /dev/sda", "/repo")).toEqual(["/repo/gen/recovered"]);
    expect(shellWrites("sudo volatility3 -f memory.raw -o gen/dump windows.dumpfiles", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("photorec --help", "/repo")).toEqual([]);
    expect(shellWrites("volatility3 -f memory.raw windows.pslist", "/repo")).toEqual([]);
    expect(shellWrites("photorec /d - /cmd /dev/sda", "/repo")).toEqual([]);
    expect(shellWrites("volatility3 -f memory.raw -o /dev/null windows.dumpfiles", "/repo")).toEqual([]);
    expect(shellWrites("photorec /d https://example.com/recovered /cmd /dev/sda", "/repo")).toEqual([]);
    expect(shellWrites("volatility3 -f memory.raw -o $OUT windows.dumpfiles", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
