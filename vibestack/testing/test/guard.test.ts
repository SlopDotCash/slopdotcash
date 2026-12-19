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

describe("shellWrites djxl", () => {
  it("counts the output file a djxl run writes", () => {
    const writes: Array<[string, string[]]> = [
      ["djxl in.jxl out.png", ["/repo/out.png"]],
      ["djxl in.jxl gen/out.png", ["/repo/gen/out.png"]],
      ["djxl --quiet in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl -v in.jxl out.jpeg", ["/repo/out.jpeg"]],
      ["djxl -v -v in.jxl out.ppm", ["/repo/out.ppm"]],
      ["djxl --verbose --verbose in.jxl out.pfm", ["/repo/out.pfm"]],
      ["djxl in.jxl out.exr", ["/repo/out.exr"]],
      ["djxl in.jxl out.apng", ["/repo/out.apng"]],
      ["djxl in.jxl out.pgx", ["/repo/out.pgx"]],
      ["djxl in.jxl out.pam", ["/repo/out.pam"]],
      ["djxl in.jxl out.pgm", ["/repo/out.pgm"]],
      ["djxl in.jxl out.pnm", ["/repo/out.pnm"]],
      ["djxl in.jxl out.npy", ["/repo/out.npy"]],
      ["djxl in.jxl out.exif", ["/repo/out.exif"]],
      ["djxl in.jxl out.xmp", ["/repo/out.xmp"]],
      ["djxl in.jxl out.xml", ["/repo/out.xml"]],
      ["djxl in.jxl out.jumb", ["/repo/out.jumb"]],
      ["djxl in.jxl out.jumbf", ["/repo/out.jumbf"]],
      ["djxl - out.png", ["/repo/out.png"]],
      ["djxl -- -in.jxl out.png", ["/repo/out.png"]],
      ["djxl --output_format=png in.jxl out.bin", ["/repo/out.bin"]],
      ["djxl --output_format ppm in.jxl out", ["/repo/out"]],
      ["djxl --output_format=PNG in.jxl out.dat", ["/repo/out.dat"]],
      ["djxl --num_threads=-1 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --num_threads 0 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --num_threads=4 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --bits_per_sample=16 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --bits_per_sample=-1 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --display_nits=250 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --display_nits 0.5 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --color_space=RGB_D65_SRG_Rel_Lin in.jxl out.png", ["/repo/out.png"]],
      ["djxl -s 2 in.jxl out.png", ["/repo/out.png"]],
      ["djxl -s2 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --downsampling=8 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --allow_partial_files in.jxl out.png", ["/repo/out.png"]],
      ["djxl -j in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl --pixels_to_jpeg in.jxl out.jpeg", ["/repo/out.jpeg"]],
      ["djxl -J in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl --reconstruct_jpeg in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl -q 90 in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl -q90 in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl --jpeg_quality=100 in.jxl out.jpg", ["/repo/out.jpg"]],
      ["djxl --num_reps=3 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --preview_out=prev.png in.jxl out.png", ["/repo/out.png", "/repo/prev.png"]],
      ["djxl --icc_out=gen/profile.icc in.jxl out.png", ["/repo/out.png", "/repo/gen/profile.icc"]],
      ["djxl --orig_icc_out=orig.icc --metadata_out=meta.json in.jxl out.png", ["/repo/out.png", "/repo/orig.icc", "/repo/meta.json"]],
      ["djxl --background=black --alpha_blend in.jxl out.png", ["/repo/out.png"]],
      ["djxl --background=#112233 in.jxl out.png", ["/repo/out.png"]],
      ["djxl --output_frames in.jxl out.png", ["/repo/out.png"]],
      ["djxl --output_extra_channels in.jxl out.png", ["/repo/out.png"]],
      ["djxl --norender_spotcolors --no_coalescing --print_read_bytes in.jxl out.png", ["/repo/out.png"]],
      ["djxl in.jxl OUT.PNG", ["/repo/OUT.PNG"]],
      ["djxl in.jxl /tmp/out.png", ["/tmp/out.png"]],
      ["/usr/bin/djxl in.jxl out.png", ["/repo/out.png"]],
      ["npx djxl in.jxl out.png", ["/repo/out.png"]],
      ["cd gen && djxl in.jxl out.png", ["/repo/gen/out.png"]],
      ["djxl 'my in.jxl' 'my out.png'", ["/repo/my out.png"]],
      ["djxl in.jxl out.png --quiet", ["/repo/out.png"]],
      ["djxl --quiet --quiet in.jxl out.png", ["/repo/out.png"]],
      ["djxl --use_sjpeg in.jxl out.jpg", ["/repo/out.jpg"]],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, "/repo")).toEqual(expected);
  });

  it("does not count a djxl run that writes no claimed output file", () => {
    const empty = [
      "djxl",
      "djxl in.jxl",
      "djxl in.jxl out.png extra.png",
      "djxl -h in.jxl out.png",
      "djxl --help in.jxl out.png",
      "djxl -V in.jxl out.png",
      "djxl --version in.jxl out.png",
      "djxl in.png out.png",
      "djxl in.jxl out.gif",
      "djxl in.jxl out",
      "djxl in.jxl -",
      "djxl - -",
      "djxl in.jxl $OUT.png",
      "djxl in.jxl ~/out.png",
      "djxl in.jxl 'out*.png'",
      "djxl in.jxl gen/",
      "djxl in.jxl /dev/null",
      "djxl in.jxl in.jxl",
      "djxl https://example.com/in.jxl out.png",
      "djxl $IN.jxl out.png",
      "djxl ~/in.jxl out.png",
      "djxl 'in*.jxl' out.png",
      "djxl --bogus in.jxl out.png",
      "djxl --out in.jxl out.png",
      "djxl -z in.jxl out.png",
      "djxl --quiet=yes in.jxl out.png",
      "djxl --disable_output in.jxl out.png",
      "djxl --output_format=gif in.jxl out.bin",
      "djxl --output_format= in.jxl out.png",
      "djxl --output_format in.jxl out.png",
      "djxl --num_threads=-2 in.jxl out.png",
      "djxl --num_threads=abc in.jxl out.png",
      "djxl --bits_per_sample=-2 in.jxl out.png",
      "djxl --display_nits=-1 in.jxl out.png",
      "djxl --color_space= in.jxl out.png",
      "djxl -s 3 in.jxl out.png",
      "djxl --downsampling=0 in.jxl out.png",
      "djxl -s in.jxl out.png",
      "djxl --jpeg_quality=90.5 in.jxl out.jpg",
      "djxl -j in.jxl out.png",
      "djxl -J in.jxl out.png",
      "djxl -q 90 in.jxl out.png",
      "djxl --num_reps=0 in.jxl out.png",
      "djxl --num_reps=-1 in.jxl out.png",
      "djxl --background=red in.jxl out.png",
      "djxl --background=#12345 in.jxl out.png",
      "djxl --preview_out=$P.png in.jxl out.png",
      "djxl --icc_out=~/p.icc in.jxl out.png",
      "djxl --metadata_out=/dev/null in.jxl out.png",
      "djxl in.jxl out.png --bogus",
      "djxl -q abc in.jxl out.jpg",
      "djxl --jpeg_quality=-1 in.jxl out.jpg",
      "djxl -- -h out.png",
    ];
    for (const command of empty) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
