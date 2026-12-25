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

describe("shellWrites music-notation", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("lilypond -o gen/score score.ly", "/repo")).toEqual(["/repo/gen/score"]);
    expect(shellWrites("lilypond --output=gen/score.pdf score.ly", "/repo")).toEqual(["/repo/gen/score.pdf"]);
    expect(shellWrites("musescore -o gen/score.pdf score.mscz", "/repo")).toEqual(["/repo/gen/score.pdf"]);
    expect(shellWrites("mscore -o gen/score.mp3 score.mscz", "/repo")).toEqual(["/repo/gen/score.mp3"]);
    expect(shellWrites("mscore3 -o gen/score.musicxml score.mscz", "/repo")).toEqual(["/repo/gen/score.musicxml"]);
    expect(shellWrites("abc2midi tune.abc -o gen/tune.mid", "/repo")).toEqual(["/repo/gen/tune.mid"]);
    expect(shellWrites("musicxml2ly -o gen/score.ly score.xml", "/repo")).toEqual(["/repo/gen/score.ly"]);
    expect(shellWrites("midi2ly -o gen/score.ly tune.mid", "/repo")).toEqual(["/repo/gen/score.ly"]);
    expect(shellWrites("abc2ly -o gen/score.ly tune.abc", "/repo")).toEqual(["/repo/gen/score.ly"]);
    expect(shellWrites("verovio -o gen/score.svg score.mei", "/repo")).toEqual(["/repo/gen/score.svg"]);
    expect(shellWrites("cd gen && lilypond -o score ../score.ly", "/repo")).toEqual(["/repo/gen/score"]);
    expect(shellWrites("sudo musescore -o gen/score.pdf score.mscz", "/repo")).toEqual(["/repo/gen/score.pdf"]);
    expect(shellWrites("lilypond --help", "/repo")).toEqual([]);
    expect(shellWrites("musescore score.mscz", "/repo")).toEqual([]);
    expect(shellWrites("lilypond -o - score.ly", "/repo")).toEqual([]);
    expect(shellWrites("mscore -o /dev/null score.mscz", "/repo")).toEqual([]);
    expect(shellWrites("verovio -o https://example.com/score.svg score.mei", "/repo")).toEqual([]);
    expect(shellWrites("abc2midi tune.abc -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
