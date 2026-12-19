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

describe("shellWrites lame", () => {
  it("counts the output file a lame run writes", () => {
    const W = "/repo/gen/out.mp3";
    const writes: Array<[string, string[]]> = [
  ["lame in.wav gen/out.mp3", [W]],
  ["lame -b 128 in.wav gen/out.mp3", [W]],
  ["lame -b128 -q0 in.wav gen/out.mp3", [W]],
  ["lame -h -V 2 in.wav gen/out.mp3", [W]],
  ["lame -V2.5 in.wav gen/out.mp3", [W]],
  ["lame -f -m s in.wav gen/out.mp3", [W]],
  ["lame -ms in.wav gen/out.mp3", [W]],
  ["lame --preset standard in.wav gen/out.mp3", [W]],
  ["lame --preset=extreme in.wav gen/out.mp3", [W]],
  ["lame --preset 192 in.wav gen/out.mp3", [W]],
  ["lame --preset cbr 320 in.wav gen/out.mp3", [W]],
  ["lame --abr 123 -b 64 -B 192 in.wav gen/out.mp3", [W]],
  ["lame --vbr-new -v -F -Y in.wav gen/out.mp3", [W]],
  ["lame --vbr-old --cbr in.aiff gen/out.mp3", [W]],
  ["lame --freeformat -b 500 in.wav gen/out.mp3", [W]],
  ["lame -r -s 44.1 --bitwidth 16 --signed --little-endian in.pcm gen/out.mp3", [W]],
  ["lame -r -a -m m -b 24 -s 22.05 - gen/out.mp3", [W]],
  ["lame --mp3input in.bin gen/out.mp3", [W]],
  ["lame --decode in.mp3 gen/out.mp3", [W]],
  ["lame --tt Title --ta Artist --tl Album --ty 2026 --tc Note --tn 3/12 --tg Rock --tv TXXX=desc=content in.wav gen/out.mp3", [W]],
  ["lame --add-id3v2 --id3v2-utf8 --pad-id3v2-size 256 in.wav gen/out.mp3", [W]],
  ["lame --lowpass 16 --highpass 0.1 --resample 48 in.wav gen/out.mp3", [W]],
  ["lame --scale 0.9 --scale-l 1 --scale-r 1.1 --comp 11 in.wav gen/out.mp3", [W]],
  ["lame -S --quiet --nohist --disptime 1 in.wav gen/out.mp3", [W]],
  ["lame -c -o -p -e 5 -X 3 in.wav gen/out.mp3", [W]],
  ["lame -t --nores --strictly-enforce-ISO --noreplaygain in.wav gen/out.mp3", [W]],
  ["lame --noasm sse in.wav gen/out.mp3", [W]],
  ["lame IN.WAV gen/out.mp3", [W]],
  ["/usr/bin/lame in.wav gen/out.mp3", [W]],
  ["npx lame in.wav gen/out.mp3", [W]],
  ["cd gen && lame ../in.wav out.mp3", ["/repo/gen/out.mp3"]],
  ["lame -- -in.wav gen/out.mp3", [W]],
  ["lame in.wav /abs/out.mp3", ["/abs/out.mp3"]],
  ["lame in.wav gen/out.mp3 --preset medium", [W]],
];
    for (const [cmd, want] of writes) expect(shellWrites(cmd, "/repo")).toEqual(want);
  });

  it("claims nothing for lame forms it cannot validate", () => {
    const negatives: string[] = [
  "lame in.wav",
  "lame in.wav gen/out.mp3 extra.mp3",
  "lame --help in.wav gen/out.mp3",
  "lame --preset help in.wav gen/out.mp3",
  "lame --genre-list in.wav gen/out.mp3",
  "lame -g in.wav gen/out.mp3",
  "lame --bogus in.wav gen/out.mp3",
  "lame -z in.wav gen/out.mp3",
  "lame -b 100 in.wav gen/out.mp3",
  "lame -b 500 in.wav gen/out.mp3",
  "lame -B 100 in.wav gen/out.mp3",
  "lame -q 10 in.wav gen/out.mp3",
  "lame -V 10 in.wav gen/out.mp3",
  "lame -V -1 in.wav gen/out.mp3",
  "lame -m x in.wav gen/out.mp3",
  "lame -s 44 in.wav gen/out.mp3",
  "lame -X 8 in.wav gen/out.mp3",
  "lame -e x in.wav gen/out.mp3",
  "lame --abr 7 in.wav gen/out.mp3",
  "lame --abr 311 in.wav gen/out.mp3",
  "lame --preset bogus in.wav gen/out.mp3",
  "lame --preset cbr 100 in.wav gen/out.mp3",
  "lame --bitwidth 12 in.wav gen/out.mp3",
  "lame --resample 44 in.wav gen/out.mp3",
  "lame --ty 0 in.wav gen/out.mp3",
  "lame --ty 10000 in.wav gen/out.mp3",
  "lame --tn 0 in.wav gen/out.mp3",
  "lame --tn 3/256 in.wav gen/out.mp3",
  "lame --tv NOEQUALS in.wav gen/out.mp3",
  "lame --tv =value in.wav gen/out.mp3",
  "lame --scale 0 in.wav gen/out.mp3",
  "lame --comp -1 in.wav gen/out.mp3",
  "lame --lowpass 0 in.wav gen/out.mp3",
  "lame --noasm avx in.wav gen/out.mp3",
  "lame --pad-id3v2-size -1 in.wav gen/out.mp3",
  "lame --disptime -1 in.wav gen/out.mp3",
  "lame --quiet=yes in.wav gen/out.mp3",
  "lame --out-dir gen in.wav",
  "lame --nogap a.wav b.wav",
  "lame in.flac gen/out.mp3",
  "lame in.wav -",
  "lame in.wav $OUT",
  "lame in.wav ~/out.mp3",
  "lame in.wav 'gen/*.mp3'",
  "lame in.wav gen/",
  "lame in.wav /dev/null",
  "lame -b in.wav gen/out.mp3",
];
    for (const cmd of negatives) expect(shellWrites(cmd, "/repo")).toEqual([]);
  });
});
