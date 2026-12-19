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

describe("shellWrites sox", () => {
  it("counts the output file a sox run writes", () => {
    const writes: Array<[string, string]> = [
      ["sox in.wav out.mp3", "/repo/out.mp3"],
      ["sox recital.au recital.wav", "/repo/recital.wav"],
      ["sox in.wav gen/out.flac", "/repo/gen/out.flac"],
      ["sox -m music.mp3 voice.wav mixed.flac", "/repo/mixed.flac"],
      ["sox --combine mix a.wav b.wav gen/mixed.wav", "/repo/gen/mixed.wav"],
      ["sox --combine=mix-power a.wav b.wav out.wav", "/repo/out.wav"],
      ["sox -M a.wav b.wav out.wav", "/repo/out.wav"],
      ["sox -T a.wav b.wav out.wav", "/repo/out.wav"],
      ["sox short.wav long.wav longer.wav", "/repo/longer.wav"],
      ["sox in.wav -b 16 out.wav channels 1 rate 16k fade 3 norm", "/repo/out.wav"],
      ["sox -r 16k -e signed -b 8 -c 1 voice.raw voice.wav", "/repo/voice.wav"],
      ["sox -r16k -esigned-integer -b8 -c1 in.raw out.wav", "/repo/out.wav"],
      ["sox --rate=48k --encoding=float --bits=32 --channels=2 in.raw out.wav", "/repo/out.wav"],
      ["sox --rate 48k in.wav out.wav", "/repo/out.wav"],
      ["sox in.wav -t raw gen/out.bin", "/repo/gen/out.bin"],
      ["sox -t mp3 - out.wav", "/repo/out.wav"],
      ["sox -n out.wav synth 2 sin 440", "/repo/out.wav"],
      ["sox -d gen/rec.wav trim 0 30", "/repo/gen/rec.wav"],
      ["sox --null out.wav synth 1", "/repo/out.wav"],
      ["sox --default-device out.wav", "/repo/out.wav"],
      ["sox -G in.wav out.wav", "/repo/out.wav"],
      ["sox --norm=-3 in.wav out.wav", "/repo/out.wav"],
      ["sox --norm in.wav out.wav", "/repo/out.wav"],
      ["sox -V3 in.wav out.wav", "/repo/out.wav"],
      ["sox -V in.wav out.wav", "/repo/out.wav"],
      ["sox -qSRD in.wav out.wav", "/repo/out.wav"],
      ["sox --buffer 131072 --input-buffer=8192 in.wav out.wav", "/repo/out.wav"],
      ["sox --clobber in.wav out.wav", "/repo/out.wav"],
      ["sox --no-clobber in.wav out.wav", "/repo/out.wav"],
      ["sox --multi-threaded --magic in.wav out.wav", "/repo/out.wav"],
      ["sox --single-threaded in.wav out.wav", "/repo/out.wav"],
      ["sox --replay-gain track in.flac out.wav", "/repo/out.wav"],
      ["sox --temp /tmp in.wav out.wav", "/repo/out.wav"],
      ["sox -v 0.5 a.wav -v 2 b.wav out.wav", "/repo/out.wav"],
      ["sox --volume=-0.5 a.wav b.wav out.wav", "/repo/out.wav"],
      ["sox --ignore-length in.wav out.wav", "/repo/out.wav"],
      ["sox in.wav --add-comment hello out.flac", "/repo/out.flac"],
      ["sox in.wav --comment=hi out.flac", "/repo/out.flac"],
      ["sox in.wav --comment \"\" out.flac", "/repo/out.flac"],
      ["sox in.wav --comment-file notes.txt out.flac", "/repo/out.flac"],
      ["sox in.wav -C 5 out.ogg", "/repo/out.ogg"],
      ["sox in.wav --compression=0.5 out.ogg", "/repo/out.ogg"],
      ["sox -B in.s16 -B out.s16", "/repo/out.s16"],
      ["sox -L -N in.raw out.wav", "/repo/out.wav"],
      ["sox -x in.s16 -x out.s16", "/repo/out.s16"],
      ["sox --endian big in.s16 --endian=swap out.s16", "/repo/out.s16"],
      ["sox -e un in.raw out.wav", "/repo/out.wav"],
      ["sox -e a-law in.raw out.wav", "/repo/out.wav"],
      ["sox in.wav out.wav trim 0 10", "/repo/out.wav"],
      ["sox in.wav out.wav gain -3 rate 44100 dither -s", "/repo/out.wav"],
      ["/usr/bin/sox in.wav gen/out.wav", "/repo/gen/out.wav"],
      ["npx sox in.wav out.wav", "/repo/out.wav"],
      ["cd gen && sox in.wav out.wav", "/repo/gen/out.wav"],
      ["sox \"|genw --imd -\" out.wav", "/repo/out.wav"],
      ["sox https://example.com/in.wav out.wav", "/repo/out.wav"],
      ["sox \"*.vox\" out.wav", "/repo/out.wav"],
      ["sox --no-glob \"five*.wav\" out.wav", "/repo/out.wav"],
      ["sox in.wav OUT.WAV", "/repo/OUT.WAV"],
      ["sox --play-rate-arg -hs in.wav out.wav", "/repo/out.wav"],
      ["sox --plot off in.wav out.wav", "/repo/out.wav"],
      ["sox -c1 in.wav -c 2 out.wav", "/repo/out.wav"],
      ["sox in.aiff -r 48k out.wav bass -b 24", "/repo/out.wav"],
      ["sox -- in.wav out.wav", "/repo/out.wav"],
      ["sox in.wav out.wav trim 0 30 : restart", "/repo/out.wav"],
      ["sox in.wav -t wav out", "/repo/out"],
      ["sox -t wav in out.wav", "/repo/out.wav"],
      ["sox -qb16 in.raw out.wav", "/repo/out.wav"],
    ];
    for (const [cmd, want] of writes) expect(shellWrites(cmd, "/repo")).toEqual([want]);
  });

  it("claims nothing when no output file is written", () => {
    const negatives = [
      "sox",
      "sox in.wav",
      "sox in.wav norm",
      "sox norm in.wav out.wav",
      "sox -h",
      "sox --help in.wav out.wav",
      "sox --version in.wav out.wav",
      "sox --i in.wav",
      "sox --info in.wav out.wav",
      "sox --help-effect=trim in.wav out.wav",
      "sox in.wav --help-format wav out.wav",
      "sox in.wav -",
      "sox in.wav -t wav -",
      "sox in.wav -d",
      "sox in.wav --default-device",
      "sox in.wav -n stat",
      "sox in.wav --null",
      "sox in.wav -p",
      "sox in.wav --sox-pipe",
      "sox in.wav out.txt",
      "sox in.wav out",
      "sox in.wav gen/",
      "sox in.wav .",
      "sox in.wav ..",
      "sox in.wav $OUT.wav",
      "sox in.wav ~/out.wav",
      "sox in.wav \"out*.wav\"",
      "sox in.wav /dev/null",
      "sox in.wav /dev/stdout",
      "sox --bogus in.wav out.wav",
      "sox -z in.wav out.wav",
      "sox -9 in.wav out.wav",
      "sox -qz in.wav out.wav",
      "sox --comb mix a.wav b.wav out.wav",
      "sox --combine bogus a.wav b.wav out.wav",
      "sox --combine",
      "sox --buffer 0 in.wav out.wav",
      "sox --buffer abc in.wav out.wav",
      "sox --buffer=-1 in.wav out.wav",
      "sox --input-buffer 1.5 in.wav out.wav",
      "sox -b 0 in.raw out.wav",
      "sox -b 128 in.raw out.wav",
      "sox -b abc in.raw out.wav",
      "sox -b in.wav out.wav",
      "sox -c 0 in.wav out.wav",
      "sox -c 2.5 in.wav out.wav",
      "sox -r 0 in.wav out.wav",
      "sox -r 16x in.wav out.wav",
      "sox -e bogus in.raw out.wav",
      "sox -e u in.raw out.wav",
      "sox -e m in.raw out.wav",
      "sox -t bogus in.wav out.wav",
      "sox in.wav -t alsa out.wav",
      "sox in.wav -t oss out.wav",
      "sox in.wav -t m3u out.m3u",
      "sox -v abc a.wav out.wav",
      "sox a.wav -v 0.5 out.wav",
      "sox a.wav --ignore-length out.wav",
      "sox --add-comment hi in.wav out.wav",
      "sox -C 5 in.wav out.wav",
      "sox --comment-file notes.txt in.wav out.wav",
      "sox --effects-file fx.txt in.wav out.wav",
      "sox in.wav out.wav trim 0 30 : newfile : restart",
      "sox in.wav -n spectrogram -o gen/spec.png",
      "sox in.wav -n noiseprof gen/profile",
      "sox in.wav out.wav spectrogram",
      "sox in.wav out.wav newfile",
      "sox in.wav out.wav restart",
      "sox --plot gnuplot in.wav out.wav",
      "sox --plot octave in.wav out.wav",
      "sox --plot bogus in.wav out.wav",
      "sox --replay-gain bogus in.flac out.wav",
      "sox --temp $TMP in.wav out.wav",
      "sox --norm=abc in.wav out.wav",
      "sox -Vabc in.wav out.wav",
      "sox --clobber=yes in.wav out.wav",
      "sox in.wav out.wav extra.txt",
      "sox in.wav \"|cat > gen/out.wav\"",
      "sox https://example.com/in.wav https://example.com/out.wav",
      "sox -d -d",
      "sox -n -n synth 1",
      "sox in.wav --add-comment",
      "sox -dn out.wav",
      "sox -b16q in.raw out.wav",
      "sox --endian middle in.s16 out.s16",
      "sox in.wav --compression=abc out.ogg",
    ];
    for (const cmd of negatives) expect(shellWrites(cmd, "/repo")).toEqual([]);
  });
});
