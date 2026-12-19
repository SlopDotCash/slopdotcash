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

describe("shellWrites flac", () => {
  it("counts the file a flac run writes", () => {
    const writes: Array<[string, string]> = [
      ["flac in.wav", "/repo/in.flac"],
      ["flac gen/in.wav", "/repo/gen/in.flac"],
      ["flac -o gen/out.flac in.wav", "/repo/gen/out.flac"],
      ["flac --output-name=gen/out.flac in.wav", "/repo/gen/out.flac"],
      ["flac --output-name gen/out.flac in.wav", "/repo/gen/out.flac"],
      ["flac in.wav -o gen/out.flac", "/repo/gen/out.flac"],
      ["flac -8 in.aiff", "/repo/in.flac"],
      ["flac --best --verify in.rf64", "/repo/in.flac"],
      ["flac --fast -f in.w64", "/repo/in.flac"],
      ["flac -Vj2 -m3fo gen/out.flac -- -7.wav", "/repo/gen/out.flac"],
      ["flac -d in.flac", "/repo/in.wav"],
      ["flac --decode -o gen/out.wav in.oga", "/repo/gen/out.wav"],
      ["flac -do gen/out.aiff in.ogg", "/repo/gen/out.aiff"],
      ["flac -d --force-aiff-format in.flac", "/repo/in.aiff"],
      ["flac -d --force-raw-format in.flac", "/repo/in.raw"],
      ["flac -o gen/out.flac -", "/repo/gen/out.flac"],
      ["flac -o gen/out.flac", "/repo/gen/out.flac"],
      ["flac --channels=2 --bps=16 --sample-rate=44100 --sign=signed --endian=little -o gen/out.flac in.raw", "/repo/gen/out.flac"],
      ["flac --force-raw-format --channels=1 --bps=8 --sample-rate=8000 in.bin", "/repo/in.flac"],
      ["flac -l 12 -b 4096 -r 2,6 -q 12 -P 8192 in.wav", "/repo/in.flac"],
      ["flac --max-lpc-order=0 --blocksize=16 --rice-partition-order=15 --qlp-coeff-precision=0 --threads=0 in.wav", "/repo/in.flac"],
      ["flac -A tukey(0.5) -A hann in.wav", "/repo/in.flac"],
      ["flac --apodization=subdivide_tukey(2) in.wav", "/repo/in.flac"],
      ["flac -T ARTIST=Queen --tag=TITLE=Song in.wav", "/repo/in.flac"],
      ["flac --tag-from-file=ALBUM=album.txt --cuesheet=gen/in.cue in.wav", "/repo/in.flac"],
      ["flac -S 10s -S X -S 4x --seekpoint=44100 in.wav", "/repo/in.flac"],
      ["flac --skip=1:30.5 --until=+2:00 in.wav", "/repo/in.flac"],
      ["flac -d --cue=9.1-10.1 -F in.flac", "/repo/in.wav"],
      ["flac --ogg --serial-number=42 -o gen/out.oga in.wav", "/repo/gen/out.oga"],
      ["flac --replay-gain --lax --limit-min-bitrate in.wav", "/repo/in.flac"],
      ["flac -s -w --silent --warnings-as-errors in.WAV", "/repo/in.flac"],
      ["flac --delete-input-file --no-preserve-modtime in.wav", "/repo/in.flac"],
      ["/usr/bin/flac -o gen/out.flac in.wav", "/repo/gen/out.flac"],
      ["npx flac -o gen/out.flac in.wav", "/repo/gen/out.flac"],
      ["cd gen && flac -o out.flac ../in.wav", "/repo/gen/out.flac"],
      ["flac --picture=cover.jpg in.wav", "/repo/in.flac"],
      ["flac in.flac -f", "/repo/in.flac"],
      ["flac noext --force-raw-format --channels=2 --bps=16 --sample-rate=44100", "/repo/noext.flac"],
    ];
    for (const [cmd, want] of writes) expect(shellWrites(cmd, "/repo")).toEqual([want]);
  });

  it("claims nothing for flac forms it cannot validate", () => {
    const negatives: string[] = [
      "flac",
      "flac -c in.wav",
      "flac --stdout -o gen/out.flac in.wav",
      "flac -t in.flac",
      "flac --test in.flac",
      "flac -a in.flac",
      "flac --analyze in.flac",
      "flac -h in.wav",
      "flac --help",
      "flac -v",
      "flac --version",
      "flac --output-prefix=gen/ in.wav",
      "flac -o a.flac -o b.flac in.wav",
      "flac in.wav other.wav",
      "flac -o gen/out.flac in.wav other.wav",
      "flac in.mp3",
      "flac -d in.wav",
      "flac -d in.mp3",
      "flac --bogus in.wav",
      "flac -z in.wav",
      "flac -9 in.wav",
      "flac --compression-level-9 in.wav",
      "flac -l 33 in.wav",
      "flac -l -1 in.wav",
      "flac -b 15 in.wav",
      "flac -b 65536 in.wav",
      "flac -r 16 in.wav",
      "flac -r 6,2 in.wav",
      "flac -q 4 in.wav",
      "flac -q 17 in.wav",
      "flac -j 129 in.wav",
      "flac -j -1 in.wav",
      "flac -A bogus in.wav",
      "flac -A tukey(2) in.wav",
      "flac --channels=0 in.raw",
      "flac --channels=9 in.raw",
      "flac --bps=3 in.raw",
      "flac --bps=33 in.raw",
      "flac --sample-rate=0 in.raw",
      "flac --sample-rate=44.1 in.raw",
      "flac --sign=both in.raw",
      "flac --endian=middle in.raw",
      "flac --skip=abc in.wav",
      "flac --until=1: in.wav",
      "flac -d --cue=abc in.flac",
      "flac -S bogus in.wav",
      "flac -P -1 in.wav",
      "flac -T NOEQUALS in.wav",
      "flac --tag-from-file=ALBUM in.wav",
      "flac --serial-number=-1 --ogg -o gen/out.oga in.wav",
      "flac -o $OUT in.wav",
      "flac -o gen/*.flac in.wav",
      "flac -o ~/out.flac in.wav",
      "flac -o gen/ in.wav",
      "flac -o /dev/null in.wav",
      "flac -o - in.wav",
      "flac $IN.wav",
      "flac ~/in.wav",
      "flac --output-name= in.wav",
      "flac --force=yes in.wav",
      "flac -o",
      "flac --input-size=-1 in.raw",
    ];
    for (const cmd of negatives) expect(shellWrites(cmd, "/repo")).toEqual([]);
  });
});
