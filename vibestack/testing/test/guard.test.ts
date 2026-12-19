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

describe("shellWrites oggenc", () => {
  it("counts the explicit -o output file an oggenc run writes", () => {
    const writing: Array<[string, string]> = [
      ["oggenc in.wav -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc -o gen/out.ogg in.wav", "/repo/gen/out.ogg"],
      ["oggenc in.aiff --output=gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.flac --output gen/out.oga", "/repo/gen/out.oga"],
      ["oggenc in.wav -q 6 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --quality=2.5 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --quality -1 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav -b 256 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --managed -b 128 -M 160 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav -m 64 -M 160 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc --resample 11025 --downmix in.wav -q 1 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc -r -B 8 -C 1 -R 8000 in.pcm -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc --raw --raw-bits=24 --raw-chan=2 --raw-rate=48000 --raw-endianness 1 in.raw -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc -Q -k in.wav -o gen/out.oga", "/repo/gen/out.oga"],
      ["oggenc --utf8 -t Title -a Artist -l Album -G Genre -d 2026 -N 3 -c OTHER=field in.wav -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc --title=Title --artist Artist --comment TAG=value in.wav -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --lyrics lyrics.lrc --lyrics-language en -o gen/out.oga", "/repo/gen/out.oga"],
      ["oggenc in.wav --advanced-encode-option lowpass_frequency=18 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --advanced-encode-option disable_coupling -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav -s 12345 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav --serial=12345 -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc --discard-comments --ignorelength in.ogg -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc -rQq6 in.pcm -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc in.wav -ogen/out.ogg", "/repo/gen/out.ogg"],
      ["/usr/bin/oggenc in.wav -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["npx oggenc in.wav -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["cd gen && oggenc ../in.wav -o out.ogg", "/repo/gen/out.ogg"],
      ["oggenc - -o gen/out.ogg", "/repo/gen/out.ogg"],
      ["oggenc IN.WAV -o gen/OUT.OGG", "/repo/gen/OUT.OGG"],
      ["oggenc -o gen/out.ogg -- -in.wav", "/repo/gen/out.ogg"],
      ["oggenc in.wav -o /tmp/out.ogg", "/tmp/out.ogg"],
    ];
    for (const [command, expected] of writing) {
      expect(shellWrites(command, "/repo")).toEqual([expected]);
    }
  });

  it("claims nothing for help, a naming pattern, or unrecognized oggenc options", () => {
    const negative = [
      "oggenc in.wav",
      "oggenc -h in.wav -o gen/out.ogg",
      "oggenc --help in.wav -o gen/out.ogg",
      "oggenc -V in.wav -o gen/out.ogg",
      "oggenc --version in.wav -o gen/out.ogg",
      "oggenc a.wav b.wav -o gen/out.ogg",
      "oggenc a.wav b.wav -n '%a - %t.ogg'",
      "oggenc in.wav --names=out.ogg -o gen/out.ogg",
      "oggenc in.wav -X / -o gen/out.ogg",
      "oggenc in.wav -P _ -o gen/out.ogg",
      "oggenc in.wav -o a.ogg -o b.ogg",
      "oggenc in.wav --output=",
      "oggenc in.wav --bogus -o gen/out.ogg",
      "oggenc in.wav -z -o gen/out.ogg",
      "oggenc in.wav -q 11 -o gen/out.ogg",
      "oggenc in.wav -q -2 -o gen/out.ogg",
      "oggenc in.wav --quality=abc -o gen/out.ogg",
      "oggenc in.wav -b 0 -o gen/out.ogg",
      "oggenc in.wav -b -5 -o gen/out.ogg",
      "oggenc in.wav --resample 0 -o gen/out.ogg",
      "oggenc -r --raw-endianness 2 in.pcm -o gen/out.ogg",
      "oggenc -r -B 0 in.pcm -o gen/out.ogg",
      "oggenc in.wav -c COMMENT -o gen/out.ogg",
      "oggenc in.wav -c =value -o gen/out.ogg",
      "oggenc in.wav -N 0 -o gen/out.ogg",
      "oggenc in.wav --lyrics lyrics.lrc --lyrics-language englishlonglanguage -o gen/out.oga",
      "oggenc in.wav --advanced-encode-option foo -o gen/out.ogg",
      "oggenc in.wav --advanced-encode-option =18 -o gen/out.ogg",
      "oggenc in.wav -s abc -o gen/out.ogg",
      "oggenc in.wav -m 200 -M 100 -o gen/out.ogg",
      "oggenc in.mp3 -o gen/out.ogg",
      "oggenc in -o gen/out.ogg",
      "oggenc in.wav -o -",
      "oggenc in.wav -o $OUT",
      "oggenc in.wav -o '*.ogg'",
      "oggenc in.wav -o ~/out.ogg",
      "oggenc in.wav -o /dev/null",
      "oggenc in.wav -o gen/",
      "oggenc in.wav -o",
      "oggenc in.wav -q",
      "oggenc in.wav --quiet=yes -o gen/out.ogg",
      "oggenc in.wav -q -o gen/out.ogg",
      "oggenc '*.wav' -o gen/out.ogg",
      "oggenc in.wav -o '`out.ogg`'",
    ];
    for (const command of negative) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
  });
});
