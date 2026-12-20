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

describe("shellWrites djpeg", () => {
  it("counts the output file a djpeg run writes", () => {
    const writes: Array<[string, string]> = [
      ["djpeg -outfile gen/out.ppm in.jpg", "/repo/gen/out.ppm"],
      ["djpeg -outfile out.pgm in.jpeg", "/repo/out.pgm"],
      ["djpeg -pnm -outfile out.ppm in.JPG", "/repo/out.ppm"],
      ["djpeg -png -outfile out.png in.jpg", "/repo/out.png"],
      ["djpeg -bmp -outfile out.bmp in.jpg", "/repo/out.bmp"],
      ["djpeg -os2 -outfile out.bmp in.jpg", "/repo/out.bmp"],
      ["djpeg -gif -outfile out.gif in.jpg", "/repo/out.gif"],
      ["djpeg -gif0 -outfile out.gif in.jpg", "/repo/out.gif"],
      ["djpeg -targa -outfile out.tga in.jpg", "/repo/out.tga"],
      ["djpeg -outfile out.ppm", "/repo/out.ppm"],
      ["djpeg in.jpg -outfile out.ppm", "/repo/out.ppm"],
      ["djpeg -grayscale -outfile out.pgm in.jpg", "/repo/out.pgm"],
      ["djpeg -greyscale -png -outfile out.png in.jpg", "/repo/out.png"],
      ["djpeg -rgb -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -fast -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -colors 256 -gif -outfile out.gif in.jpg", "/repo/out.gif"],
      ["djpeg -quantize 16 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -scale 1/2 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -scale 3/4 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -scale 16/8 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -scale 1/8 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -precision 12 -png -outfile out.png in.jpg", "/repo/out.png"],
      ["djpeg -dct int -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -dct fast -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -dct float -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -dither fs -colors 64 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -dither ordered -onepass -colors 64 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -dither none -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -noicc -png -outfile out.png in.jpg", "/repo/out.png"],
      ["djpeg -map palette.gif -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -map palette.ppm -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -nosmooth -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -maxmemory 4000000 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -maxmemory 4m -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -maxmemory 4M -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -maxscans 10 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -nooverwrite -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -memsrc -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -report -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -skip 0,9 -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -crop 100x50+10+20 -png -outfile out.png in.jpg", "/repo/out.png"],
      ["djpeg -strict -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -verbose -verbose -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -debug -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["djpeg -outfile 'my out.ppm' in.jpg", "/repo/my out.ppm"],
      ["djpeg -outfile /tmp/out.ppm in.jpg", "/tmp/out.ppm"],
      ["/usr/bin/djpeg -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["npx djpeg -outfile out.ppm in.jpg", "/repo/out.ppm"],
      ["cd gen && djpeg -outfile out.ppm ../in.jpg", "/repo/gen/out.ppm"],
      ["djpeg -png -outfile OUT.PNG in.jpg", "/repo/OUT.PNG"],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, "/repo")).toEqual([expected]);
    expect(shellWrites("djpeg -icc gen/profile.icc -png -outfile gen/out.png in.jpg", "/repo")).toEqual(["/repo/gen/out.png", "/repo/gen/profile.icc"]);
  });

  it("claims nothing for stdout, version, unknown, abbreviated or invalid djpeg forms", () => {
    const controls = [
      "djpeg in.jpg",
      "djpeg -outfile out.png in.jpg",
      "djpeg -png -outfile out.ppm in.jpg",
      "djpeg -bmp -outfile out.png in.jpg",
      "djpeg -outfile out.jpg in.jpg",
      "djpeg -outfile out in.jpg",
      "djpeg -outfile - in.jpg",
      "djpeg -outfile /dev/null in.jpg",
      "djpeg -outfile $OUT.ppm in.jpg",
      "djpeg -outfile ~/out.ppm in.jpg",
      "djpeg -outfile 'gen/*.ppm' in.jpg",
      "djpeg -outfile gen/ in.jpg",
      "djpeg -outfile in.jpg in.jpg",
      "djpeg -outfile out.ppm in.png",
      "djpeg -outfile out.ppm https://x.test/in.jpg",
      "djpeg -outfile out.ppm $IN.jpg",
      "djpeg -outfile out.ppm ~/in.jpg",
      "djpeg -outfile out.ppm 'in*.jpg'",
      "djpeg -outfile out.ppm a.jpg b.jpg",
      "djpeg -version -outfile out.ppm in.jpg",
      "djpeg -bogus -outfile out.ppm in.jpg",
      "djpeg --outfile out.ppm in.jpg",
      "djpeg -out out.ppm in.jpg",
      "djpeg -gray -outfile out.pgm in.jpg",
      "djpeg -gr -outfile out.pgm in.jpg",
      "djpeg -BMP -outfile out.bmp in.jpg",
      "djpeg -outfile=out.ppm in.jpg",
      "djpeg -colors -outfile out.ppm in.jpg",
      "djpeg -colors 0 -outfile out.ppm in.jpg",
      "djpeg -colors 257 -outfile out.ppm in.jpg",
      "djpeg -colors abc -outfile out.ppm in.jpg",
      "djpeg -scale 1/3 -outfile out.ppm in.jpg",
      "djpeg -scale 17/8 -outfile out.ppm in.jpg",
      "djpeg -scale 0/8 -outfile out.ppm in.jpg",
      "djpeg -scale abc -outfile out.ppm in.jpg",
      "djpeg -precision 8 -outfile out.ppm in.jpg",
      "djpeg -dct slow -outfile out.ppm in.jpg",
      "djpeg -dither blue -outfile out.ppm in.jpg",
      "djpeg -map palette.png -outfile out.ppm in.jpg",
      "djpeg -map $MAP.gif -outfile out.ppm in.jpg",
      "djpeg -maxmemory abc -outfile out.ppm in.jpg",
      "djpeg -maxmemory 4k -outfile out.ppm in.jpg",
      "djpeg -maxscans 0 -outfile out.ppm in.jpg",
      "djpeg -maxscans -1 -outfile out.ppm in.jpg",
      "djpeg -skip 9,0 -outfile out.ppm in.jpg",
      "djpeg -skip 1-9 -outfile out.ppm in.jpg",
      "djpeg -crop 100x50 -outfile out.ppm in.jpg",
      "djpeg -crop 0x50+0+0 -outfile out.ppm in.jpg",
      "djpeg -png -bmp -outfile out.png in.jpg",
      "djpeg -outfile a.ppm -outfile b.ppm in.jpg",
      "djpeg -icc profile.icc in.jpg",
      "djpeg -icc $ICC.icc -outfile out.ppm in.jpg",
      "djpeg -icc profile.txt -outfile out.ppm in.jpg",
      "djpeg -- in.jpg",
      "djpeg -outfile out.ppm -- in.jpg",
      "djpeg -v -outfile out.ppm in.jpg",
    ];
    for (const command of controls) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
