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

describe("shellWrites opusenc", () => {
  it("counts the output file an opusenc run writes", () => {
    const writing: Array<[string, string[]]> = [
      ["opusenc in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --bitrate 160 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc in.aiff --bitrate=96.5 gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --vbr in.flac gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --cvbr --music in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --hard-cbr --speech in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --comp 0 --framesize 2.5 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --comp=10 --framesize=60 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --expect-loss 5 --max-delay 0 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --downmix-mono --no-phase-inv in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --downmix-stereo in.ogg gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --quiet --title Title --artist Artist --album Album --genre Genre in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --tracknumber 3 --date 2026-12-20 --comment OTHER=field in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --date=2026-12 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --picture cover.jpg in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --picture '3|image/jpeg|Cover||cover.jpg' in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --padding 0 --discard-comments --discard-pictures in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --raw --raw-bits 24 --raw-rate 48000 --raw-chan 2 --raw-endianness 1 in.pcm gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --raw-bits=8 --raw-rate=8000 --raw-chan=1 --ignorelength in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --serial 12345 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc in.wav gen/out.opus --save-range gen/range.txt", ["/repo/gen/out.opus", "/repo/gen/range.txt"]],
      ["opusenc --set-ctl-int 4000=1 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --set-ctl-int s:4000=-1 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["/usr/bin/opusenc in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["npx opusenc in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["cd gen && opusenc ../in.wav out.opus", ["/repo/gen/out.opus"]],
      ["opusenc - gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc IN.WAV gen/OUT.OPUS", ["/repo/gen/OUT.OPUS"]],
      ["opusenc -- -in.wav gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc in.wav /tmp/out.opus", ["/tmp/out.opus"]],
      ["opusenc in.oga gen/out.opus", ["/repo/gen/out.opus"]],
      ["opusenc --raw in.raw gen/out.opus", ["/repo/gen/out.opus"]],
    ];
    for (const [command, expected] of writing) {
      expect(shellWrites(command, "/repo")).toEqual(expected);
    }
  });
  it("claims nothing for help or unrecognized opusenc options", () => {
    const negative = [
      "opusenc in.wav",
      "opusenc in.wav gen/out.opus extra.opus",
      "opusenc -h in.wav gen/out.opus",
      "opusenc --help in.wav gen/out.opus",
      "opusenc -V in.wav gen/out.opus",
      "opusenc --version in.wav gen/out.opus",
      "opusenc --help-picture in.wav gen/out.opus",
      "opusenc --bogus in.wav gen/out.opus",
      "opusenc -q in.wav gen/out.opus",
      "opusenc --bitrate 5 in.wav gen/out.opus",
      "opusenc --bitrate 257 in.wav gen/out.opus",
      "opusenc --bitrate abc in.wav gen/out.opus",
      "opusenc --comp 11 in.wav gen/out.opus",
      "opusenc --comp -1 in.wav gen/out.opus",
      "opusenc --framesize 15 in.wav gen/out.opus",
      "opusenc --expect-loss 101 in.wav gen/out.opus",
      "opusenc --max-delay 1001 in.wav gen/out.opus",
      "opusenc --max-delay -1 in.wav gen/out.opus",
      "opusenc --tracknumber 0 in.wav gen/out.opus",
      "opusenc --date 2026-13-01 in.wav gen/out.opus",
      "opusenc --date 20-12-2026 in.wav gen/out.opus",
      "opusenc --comment COMMENT in.wav gen/out.opus",
      "opusenc --comment =value in.wav gen/out.opus",
      "opusenc --picture '3|image/jpeg|Cover||' in.wav gen/out.opus",
      "opusenc --padding -1 in.wav gen/out.opus",
      "opusenc --raw-bits 0 in.wav gen/out.opus",
      "opusenc --raw-rate 0 in.wav gen/out.opus",
      "opusenc --raw-chan 0 in.wav gen/out.opus",
      "opusenc --raw-endianness 2 in.wav gen/out.opus",
      "opusenc --serial abc in.wav gen/out.opus",
      "opusenc in.wav gen/out.opus --save-range a.txt --save-range b.txt",
      "opusenc --set-ctl-int foo in.wav gen/out.opus",
      "opusenc --set-ctl-int =1 in.wav gen/out.opus",
      "opusenc in.mp3 gen/out.opus",
      "opusenc in gen/out.opus",
      "opusenc in.wav -",
      "opusenc in.wav $OUT",
      "opusenc in.wav '*.opus'",
      "opusenc in.wav ~/out.opus",
      "opusenc in.wav /dev/null",
      "opusenc in.wav gen/",
      "opusenc in.wav gen/out.opus --bitrate",
      "opusenc --quiet=yes in.wav gen/out.opus",
      "opusenc '*.wav' gen/out.opus",
      "opusenc in.wav '`out.opus`'",
    ];
    for (const command of negative) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
  });
});
