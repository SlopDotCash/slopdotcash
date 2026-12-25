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

describe("shellWrites subtitle-sync", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("ffsubsync reference.srt -i input.srt -o gen/synced.srt", "/repo")).toEqual(["/repo/gen/synced.srt"]);
    expect(shellWrites("ffsubsync movie.mkv -i input.srt -o gen/synced.srt", "/repo")).toEqual(["/repo/gen/synced.srt"]);
    expect(shellWrites("alass reference.srt input.srt gen/synced.srt", "/repo")).toEqual(["/repo/gen/synced.srt"]);
    expect(shellWrites("subliminal download -d gen movie.mkv", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("subliminal download --directory gen movie.mkv", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && ffsubsync ../reference.srt -i ../input.srt -o synced.srt", "/repo")).toEqual(["/repo/gen/synced.srt"]);
    expect(shellWrites("sudo alass reference.srt input.srt gen/synced.srt", "/repo")).toEqual(["/repo/gen/synced.srt"]);
    expect(shellWrites("ffsubsync --help", "/repo")).toEqual([]);
    expect(shellWrites("subliminal download movie.mkv", "/repo")).toEqual([]);
    expect(shellWrites("ffsubsync reference.srt -i input.srt -o -", "/repo")).toEqual([]);
    expect(shellWrites("alass reference.srt input.srt /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("ffsubsync reference.srt -i input.srt -o https://example.com/synced.srt", "/repo")).toEqual([]);
    expect(shellWrites("subliminal download -d $OUT movie.mkv", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
