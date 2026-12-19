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


describe("shellWrites avifenc", () => {
  it("counts the output file an avifenc run writes", () => {
    for (const [command, output] of [
      ["avifenc in.png gen/out.avif", "/repo/gen/out.avif"],
      ["avifenc -q 80 -s 6 in.jpg out.avif", "/repo/out.avif"],
      ["avifenc --qcolor=100 --qalpha 0 --speed default in.jpeg out.avif", "/repo/out.avif"],
      ["avifenc --lossless -d 10 -y 444 -r full in.png out.avif", "/repo/out.avif"],
      ["avifenc -l -p --sharpyuv --depth 12,4 --yuv auto --range l in.png out.avif", "/repo/out.avif"],
      ["avifenc -j all --codec aom --no-overwrite in.y4m out.avif", "/repo/out.avif"],
      ["avifenc --jobs 4 --codec=rav1e --timescale 30 -k 0 a.png b.png out.avif", "/repo/out.avif"],
      ["avifenc --layered a.png b.png c.png d.png out.avif", "/repo/out.avif"],
      ["avifenc -g 2x2 a.png b.png c.png d.png out.avif", "/repo/out.avif"],
      ["avifenc --grid=1x1 in.png out.avif", "/repo/out.avif"],
      ["avifenc -o gen/out.avif in.png", "/repo/gen/out.avif"],
      ["avifenc in.png --output=gen/out.avif", "/repo/gen/out.avif"],
      ["avifenc --stdin out.avif", "/repo/out.avif"],
      ["avifenc --stdin --input-format png -o out.avif", "/repo/out.avif"],
      ["avifenc --input-format jpeg in.bin out.avif", "/repo/out.avif"],
      ["avifenc --cicp 9/16/9 --exif meta.exif --xmp meta.xmp --icc prof.icc in.png out.avif", "/repo/out.avif"],
      ["avifenc --ignore-exif --ignore-xmp --ignore-icc --ignore-alpha --ignore-gain-map --qgain-map 50 in.png out.avif", "/repo/out.avif"],
      ["avifenc --pasp 1,1 --crop 0,0,100,100 --irot 1 --imir 0 --clli 1000,400 in.png out.avif", "/repo/out.avif"],
      ["avifenc --clap 100,1,100,1,0,1,0,1 --repetition-count infinite in.png out.avif", "/repo/out.avif"],
      ["avifenc --tilerowslog2 2 --tilecolslog2:u 3 --scaling-mode 1/2 --duration 2 a.png b.png out.avif", "/repo/out.avif"],
      ["avifenc -a cq-level=30 -a tune=ssim --advanced end-usage=q in.png out.avif", "/repo/out.avif"],
      ["avifenc -q:u 70 a.png -q:u 60 b.png out.avif", "/repo/out.avif"],
      ["avifenc -lq80 in.png out.avif", "/repo/out.avif"],
      ["avifenc --progressive --target-size 20000 in.png out.avif", "/repo/out.avif"],
      ["/usr/bin/avifenc in.png out.avif", "/repo/out.avif"],
      ["npx avifenc in.png out.avif", "/repo/out.avif"],
      ["cd gen && avifenc ../in.png out.avif", "/repo/gen/out.avif"],
      ["avifenc -- -in.png out.avif", "/repo/out.avif"],
      ["avifenc in.png /abs/out.avif", "/abs/out.avif"],
    ] as const) {
      expect(shellWrites(command, "/repo")).toEqual([output]);
    }
  });
  it("does not count help, version, or unrecognized avifenc forms", () => {
    for (const command of [
      "avifenc in.png",
      "avifenc out.avif",
      "avifenc --stdin a.png out.avif",
      "avifenc --stdin",
      "avifenc -h in.png out.avif",
      "avifenc --help in.png out.avif",
      "avifenc -V in.png out.avif",
      "avifenc --version in.png out.avif",
      "avifenc --bogus in.png out.avif",
      "avifenc -z in.png out.avif",
      "avifenc -q 101 in.png out.avif",
      "avifenc -q -1 in.png out.avif",
      "avifenc --qalpha abc in.png out.avif",
      "avifenc -s 11 in.png out.avif",
      "avifenc --speed fast in.png out.avif",
      "avifenc -j 0 in.png out.avif",
      "avifenc --jobs many in.png out.avif",
      "avifenc -d 9 in.png out.avif",
      "avifenc --depth 10,8 in.png out.avif",
      "avifenc -y 411 in.png out.avif",
      "avifenc -r narrow in.png out.avif",
      "avifenc --codec vp9 in.png out.avif",
      "avifenc --input-format gif in.png out.avif",
      "avifenc --cicp 9/16 in.png out.avif",
      "avifenc -g 0x2 in.png out.avif",
      "avifenc --grid 2 in.png out.avif",
      "avifenc --irot 4 in.png out.avif",
      "avifenc --imir 2 in.png out.avif",
      "avifenc --tilerowslog2 7 in.png out.avif",
      "avifenc --scaling-mode 0 in.png out.avif",
      "avifenc --duration 0 a.png out.avif",
      "avifenc --repetition-count -1 a.png out.avif",
      "avifenc --lossless=yes in.png out.avif",
      "avifenc --output= in.png",
      "avifenc -o a.avif -o b.avif in.png",
      "avifenc in.gif out.avif",
      "avifenc in.png -",
      "avifenc in.png $OUT",
      "avifenc in.png ~/out.avif",
      "avifenc in.png 'gen/*.avif'",
      "avifenc in.png gen/",
      "avifenc in.png /dev/null",
      "avifenc -q",
      "avifenc --qcolor",
      "avifenc -a =30 in.png out.avif",
    ]) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
  });
});
