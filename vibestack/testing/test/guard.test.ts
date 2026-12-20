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

describe("shellWrites cjpeg", () => {
  it("counts the output file a cjpeg run writes", () => {
    const writes: Array<[string, string]> = [
      ["cjpeg -outfile gen/out.jpg in.ppm", "/repo/gen/out.jpg"],
      ["cjpeg -outfile out.jpeg in.pgm", "/repo/out.jpeg"],
      ["cjpeg -outfile out.jpg in.png", "/repo/out.jpg"],
      ["cjpeg -outfile out.jpg in.bmp", "/repo/out.jpg"],
      ["cjpeg -outfile out.jpg in.gif", "/repo/out.jpg"],
      ["cjpeg -targa -outfile out.jpg in.tga", "/repo/out.jpg"],
      ["cjpeg -outfile out.jpg in.tga", "/repo/out.jpg"],
      ["cjpeg -outfile out.jpg", "/repo/out.jpg"],
      ["cjpeg in.ppm -outfile out.jpg", "/repo/out.jpg"],
      ["cjpeg -quality 0 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -quality 100 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -quality 80,90 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -grayscale -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -greyscale -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -rgb -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -optimize -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -progressive -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -precision 8 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -precision 12 -outfile out.jpg in.pgm", "/repo/out.jpg"],
      ["cjpeg -precision 16 -lossless 1 -outfile out.jpg in.pgm", "/repo/out.jpg"],
      ["cjpeg -lossless 7,0 -outfile out.jpg in.pgm", "/repo/out.jpg"],
      ["cjpeg -arithmetic -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -dct int -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -dct fast -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -dct float -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -icc profile.icc -outfile out.jpg in.png", "/repo/out.jpg"],
      ["cjpeg -icc profile.icm -outfile out.jpg in.png", "/repo/out.jpg"],
      ["cjpeg -noicc -outfile out.jpg in.png", "/repo/out.jpg"],
      ["cjpeg -restart 0 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -restart 10 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -restart 10B -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -smooth 0 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -smooth 100 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -maxmemory 4000000 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -maxmemory 4m -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -maxmemory 4M -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -nooverwrite -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -report -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -strict -outfile out.jpg in.gif", "/repo/out.jpg"],
      ["cjpeg -verbose -verbose -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -debug -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -baseline -quality 10 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -qtables tables.txt -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -qslots 0,1 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -sample 1x1 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -sample 2x2,1x1,1x1 -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -scans scans.txt -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cjpeg -outfile 'my out.jpg' in.ppm", "/repo/my out.jpg"],
      ["cjpeg -outfile /tmp/out.jpg in.ppm", "/tmp/out.jpg"],
      ["cjpeg -outfile out.JPG in.PPM", "/repo/out.JPG"],
      ["/usr/bin/cjpeg -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["npx cjpeg -outfile out.jpg in.ppm", "/repo/out.jpg"],
      ["cd gen && cjpeg -outfile out.jpg ../in.ppm", "/repo/gen/out.jpg"],
    ];
    for (const [line, expected] of writes) expect(shellWrites(line, "/repo")).toEqual([expected]);
  });

  it("claims nothing for stdout, memory, version and unrecognized forms", () => {
    const negatives = [
      "cjpeg in.ppm",
      "cjpeg -version -outfile out.jpg in.ppm",
      "cjpeg -memdst -outfile out.jpg in.ppm",
      "cjpeg -outfile out.png in.ppm",
      "cjpeg -outfile out in.ppm",
      "cjpeg -outfile - in.ppm",
      "cjpeg -outfile $OUT.jpg in.ppm",
      "cjpeg -outfile ~/out.jpg in.ppm",
      "cjpeg -outfile 'gen/*.jpg' in.ppm",
      "cjpeg -outfile gen/ in.ppm",
      "cjpeg -outfile /dev/null in.ppm",
      "cjpeg -outfile in.jpg in.jpg",
      "cjpeg -outfile a.jpg -outfile b.jpg in.ppm",
      "cjpeg -outfile out.jpg in.jpg",
      "cjpeg -outfile out.jpg https://example.com/in.ppm",
      "cjpeg -outfile out.jpg $IN.ppm",
      "cjpeg -outfile out.jpg ~/in.ppm",
      "cjpeg -outfile out.jpg 'in*.ppm'",
      "cjpeg -outfile out.jpg a.ppm b.ppm",
      "cjpeg -bogus -outfile out.jpg in.ppm",
      "cjpeg -out out.jpg in.ppm",
      "cjpeg -gray -outfile out.jpg in.ppm",
      "cjpeg -gr -outfile out.jpg in.ppm",
      "cjpeg -v -outfile out.jpg in.ppm",
      "cjpeg --outfile out.jpg in.ppm",
      "cjpeg -QUALITY 80 -outfile out.jpg in.ppm",
      "cjpeg -outfile=out.jpg in.ppm",
      "cjpeg -quality -outfile out.jpg in.ppm",
      "cjpeg -quality 101 -outfile out.jpg in.ppm",
      "cjpeg -quality -1 -outfile out.jpg in.ppm",
      "cjpeg -quality abc -outfile out.jpg in.ppm",
      "cjpeg -quality 80, -outfile out.jpg in.ppm",
      "cjpeg -precision 1 -outfile out.jpg in.ppm",
      "cjpeg -precision 17 -outfile out.jpg in.ppm",
      "cjpeg -precision 16 -outfile out.jpg in.pgm",
      "cjpeg -precision abc -outfile out.jpg in.ppm",
      "cjpeg -lossless 0 -outfile out.jpg in.pgm",
      "cjpeg -lossless 8 -outfile out.jpg in.pgm",
      "cjpeg -lossless 1,8 -outfile out.jpg in.pgm",
      "cjpeg -lossless abc -outfile out.jpg in.pgm",
      "cjpeg -dct slow -outfile out.jpg in.ppm",
      "cjpeg -icc profile.png -outfile out.jpg in.png",
      "cjpeg -icc $ICC.icc -outfile out.jpg in.png",
      "cjpeg -restart -1 -outfile out.jpg in.ppm",
      "cjpeg -restart 10X -outfile out.jpg in.ppm",
      "cjpeg -restart abc -outfile out.jpg in.ppm",
      "cjpeg -smooth 101 -outfile out.jpg in.ppm",
      "cjpeg -smooth -1 -outfile out.jpg in.ppm",
      "cjpeg -maxmemory abc -outfile out.jpg in.ppm",
      "cjpeg -maxmemory 4k -outfile out.jpg in.ppm",
      "cjpeg -maxmemory 0 -outfile out.jpg in.ppm",
      "cjpeg -qtables $TABLES.txt -outfile out.jpg in.ppm",
      "cjpeg -qslots abc -outfile out.jpg in.ppm",
      "cjpeg -qslots 0, -outfile out.jpg in.ppm",
      "cjpeg -sample 0x1 -outfile out.jpg in.ppm",
      "cjpeg -sample 5x1 -outfile out.jpg in.ppm",
      "cjpeg -sample abc -outfile out.jpg in.ppm",
      "cjpeg -scans $SCANS.txt -outfile out.jpg in.ppm",
      "cjpeg -targa -outfile out.jpg in.ppm",
      "cjpeg -- -outfile out.jpg in.ppm",
    ];
    for (const line of negatives) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
