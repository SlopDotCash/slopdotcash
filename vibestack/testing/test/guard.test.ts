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

describe("shellWrites cjpegli", () => {
  it("counts the output file a cjpegli run writes", () => {
    expect(shellWrites("cjpegli in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cjpegli in.apng out.jpeg", "/repo")).toEqual(["/repo/out.jpeg"]);
    expect(shellWrites("cjpegli in.gif out.JPG", "/repo")).toEqual(["/repo/out.JPG"]);
    expect(shellWrites("cjpegli in.exr out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli in.ppm out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli in.pfm out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli in.pgx out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -q 90 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --quality 1 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --quality=100 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -d 0 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --distance 25 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --distance=0.5 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --target_size 5000 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --target_size=0 -q 90 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --chroma_subsampling 444 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --chroma_subsampling=420 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -p 0 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --progressive_level 2 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --progressive_level=1 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --xyb in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --std_quant in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --noadaptive_quantization in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -p 0 --fixed_code in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --num_reps 3 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --num_reps=1 in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --quiet in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -v in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --verbose -v in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -x color_space=RGB_D65_SRG_Rel_Lin in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --dec-hints icc_pathname=profiles/srgb.icc in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli --dec-hints=color_space=XYZ in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli in.png out.jpg -q 80 --quiet", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -- in.png out.jpg", "/repo")).toEqual(["/repo/out.jpg"]);
    expect(shellWrites("cjpegli -- -in.png -out.jpg", "/repo")).toEqual(["/repo/-out.jpg"]);
    expect(shellWrites("/usr/bin/cjpegli in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("npx cjpegli in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cd gen && cjpegli in.png out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cjpegli 'my in.png' 'gen/my out.jpg'", "/repo")).toEqual(["/repo/gen/my out.jpg"]);
    expect(shellWrites("cjpegli in.png /tmp/out.jpg", "/repo")).toEqual(["/tmp/out.jpg"]);
    expect(shellWrites("cjpegli -q 85 --chroma_subsampling=422 -p 1 --xyb --quiet in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
  });

  it("does not count cjpegli runs that write no claimed output", () => {
    expect(shellWrites("cjpegli", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png out.jpg extra.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -h in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --help in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --disable_output in.png", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --disable_output in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.jpg out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.bmp out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli https://example.com/in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli - out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli $IN.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli ~/in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli '*.png' out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png -", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png out.png", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png out", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png $OUT.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png ~/out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png 'gen/*.jpg'", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png gen/", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli in.png in.png", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --bogus in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --qualit 90 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -z in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -vq 90 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q90 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --quiet=yes in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q 0 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q 101 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q abc in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --quality= in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -d -1 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -d 25.1 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -d abc in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q 90 -d 1 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -q 90 --target_size 5000 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -d 1 --target_size=5000 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --chroma_subsampling 411 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --chroma_subsampling= in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -p 3 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -p -1 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --fixed_code in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -p 1 --fixed_code in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --target_size -5 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --num_reps abc in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -x bogus=1 in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -x color_space= in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -x icc_pathname=$ICC in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli -x icc_pathname=~/srgb.icc in.png out.jpg", "/repo")).toEqual([]);
    expect(shellWrites("cjpegli --dec-hints in.png out.jpg", "/repo")).toEqual([]);
  });
});
