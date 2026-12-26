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

describe("shellWrites emulation-rom", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("chdman createcd -i game.cue -o gen/game.chd", "/repo")).toEqual(["/repo/gen/game.chd"]);
    expect(shellWrites("chdman extractcd -i game.chd -o gen/game.cue -ob gen/game.bin", "/repo")).toEqual(["/repo/gen/game.cue", "/repo/gen/game.bin"]);
    expect(shellWrites("chdman createdvd -i game.iso -o gen/game.chd", "/repo")).toEqual(["/repo/gen/game.chd"]);
    expect(shellWrites("maxcso -o gen/game.cso game.iso", "/repo")).toEqual(["/repo/gen/game.cso"]);
    expect(shellWrites("maxcso --output=gen/game.cso game.iso", "/repo")).toEqual(["/repo/gen/game.cso"]);
    expect(shellWrites("wit copy game.iso gen/game.wbfs", "/repo")).toEqual(["/repo/gen/game.wbfs"]);
    expect(shellWrites("cd gen && chdman createcd -i ../game.cue -o game.chd", "/repo")).toEqual(["/repo/gen/game.chd"]);
    expect(shellWrites("sudo maxcso -o gen/game.cso game.iso", "/repo")).toEqual(["/repo/gen/game.cso"]);
    expect(shellWrites("chdman --help", "/repo")).toEqual([]);
    expect(shellWrites("wit list game.iso", "/repo")).toEqual([]);
    expect(shellWrites("chdman createcd -i game.cue -o -", "/repo")).toEqual([]);
    expect(shellWrites("maxcso -o /dev/null game.iso", "/repo")).toEqual([]);
    expect(shellWrites("chdman createcd -i game.cue -o https://example.com/game.chd", "/repo")).toEqual([]);
    expect(shellWrites("maxcso -o $OUT game.iso", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
