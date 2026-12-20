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

describe("shellWrites avifdec", () => {
  it("counts the output file an avifdec run writes", () => {
    const cases: Array<[string, string[]]> = [
      ["avifdec in.avif gen/out.png", ["/repo/gen/out.png"]],
      ["avifdec in.avif out.jpg", ["/repo/out.jpg"]],
      ["avifdec in.avif out.jpeg", ["/repo/out.jpeg"]],
      ["avifdec in.avif out.y4m", ["/repo/out.y4m"]],
      ["avifdec in.AVIF out.PNG", ["/repo/out.PNG"]],
      ["avifdec -j all in.avif out.png", ["/repo/out.png"]],
      ["avifdec --jobs 4 in.avif out.png", ["/repo/out.png"]],
      ["avifdec -j 1 in.avif out.png", ["/repo/out.png"]],
      ["avifdec -c aom in.avif out.png", ["/repo/out.png"]],
      ["avifdec --codec dav1d in.avif out.png", ["/repo/out.png"]],
      ["avifdec --codec libgav1 in.avif out.png", ["/repo/out.png"]],
      ["avifdec -d 8 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --depth 16 in.avif out.png", ["/repo/out.png"]],
      ["avifdec -q 0 in.avif out.jpg", ["/repo/out.jpg"]],
      ["avifdec --quality 100 in.avif out.jpeg", ["/repo/out.jpeg"]],
      ["avifdec --png-compress 0 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --png-compress 9 in.avif out.png", ["/repo/out.png"]],
      ["avifdec -u automatic in.avif out.png", ["/repo/out.png"]],
      ["avifdec --upsampling fastest in.avif out.png", ["/repo/out.png"]],
      ["avifdec --upsampling best in.avif out.jpg", ["/repo/out.jpg"]],
      ["avifdec --upsampling nearest in.avif out.y4m", ["/repo/out.y4m"]],
      ["avifdec --upsampling bilinear in.avif out.png", ["/repo/out.png"]],
      ["avifdec -r in.avif out.jpg", ["/repo/out.jpg"]],
      ["avifdec --raw-color in.avif out.jpeg", ["/repo/out.jpeg"]],
      ["avifdec --index 0 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --index 12 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --progressive in.avif out.png", ["/repo/out.png"]],
      ["avifdec --no-strict in.avif out.png", ["/repo/out.png"]],
      ["avifdec --icc profile.icc in.avif out.png", ["/repo/out.png"]],
      ["avifdec --ignore-icc in.avif out.png", ["/repo/out.png"]],
      ["avifdec --size-limit 1 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --size-limit 268435456 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --dimension-limit 0 in.avif out.png", ["/repo/out.png"]],
      ["avifdec --dimension-limit 16384 in.avif out.png", ["/repo/out.png"]],
      ["avifdec in.avif out.png --no-strict", ["/repo/out.png"]],
      ["avifdec -- -in.avif out.png", ["/repo/out.png"]],
      ["avifdec -- in.avif -out.png", ["/repo/-out.png"]],
      ["/usr/bin/avifdec in.avif out.png", ["/repo/out.png"]],
      ["npx avifdec in.avif out.png", ["/repo/out.png"]],
      ["cd gen && avifdec in.avif out.png", ["/repo/gen/out.png"]],
      ["avifdec 'my in.avif' 'my out.png'", ["/repo/my out.png"]],
      ["avifdec /tmp/in.avif /tmp/out.png", ["/tmp/out.png"]],
      ["avifdec -j all -c dav1d --index 2 --progressive in.avif out.png", ["/repo/out.png"]],
    ];
    for (const [command, expected] of cases) {
      expect(shellWrites(command, "/repo")).toEqual(expected);
    }
  });

  it("does not count avifdec runs that write no claimed file", () => {
    const cases: string[] = [
      "avifdec",
      "avifdec in.avif",
      "avifdec in.avif out.png extra.png",
      "avifdec -h in.avif out.png",
      "avifdec --help in.avif out.png",
      "avifdec -V in.avif out.png",
      "avifdec --version in.avif out.png",
      "avifdec -i in.avif",
      "avifdec --info in.avif out.png",
      "avifdec --info in.avif",
      "avifdec in.png out.png",
      "avifdec https://x.test/in.avif out.png",
      "avifdec $IN.avif out.png",
      "avifdec ~/in.avif out.png",
      "avifdec '*.avif' out.png",
      "avifdec - out.png",
      "avifdec in.avif -",
      "avifdec in.avif out.gif",
      "avifdec in.avif out",
      "avifdec in.avif $OUT.png",
      "avifdec in.avif ~/out.png",
      "avifdec in.avif 'out*.png'",
      "avifdec in.avif gen/",
      "avifdec in.avif /dev/null",
      "avifdec in.avif in.avif",
      "avifdec --bogus in.avif out.png",
      "avifdec --job 2 in.avif out.png",
      "avifdec -z in.avif out.png",
      "avifdec -rj all in.avif out.jpg",
      "avifdec --jobs=4 in.avif out.png",
      "avifdec -j4 in.avif out.png",
      "avifdec --no-strict=yes in.avif out.png",
      "avifdec -j",
      "avifdec -j -1 in.avif out.png",
      "avifdec --jobs many in.avif out.png",
      "avifdec -c auto in.avif out.png",
      "avifdec -c bogus in.avif out.png",
      "avifdec -d 12 in.avif out.png",
      "avifdec -d 8 in.avif out.jpg",
      "avifdec -q 101 in.avif out.jpg",
      "avifdec -q -1 in.avif out.jpg",
      "avifdec -q 90 in.avif out.png",
      "avifdec --png-compress 10 in.avif out.png",
      "avifdec --png-compress 5 in.avif out.jpg",
      "avifdec -u cubic in.avif out.png",
      "avifdec -r in.avif out.png",
      "avifdec -r in.avif out.y4m",
      "avifdec --index -1 in.avif out.png",
      "avifdec --index all in.avif out.png",
      "avifdec --icc $ICC in.avif out.png",
      "avifdec --icc ~/p.icc in.avif out.png",
      "avifdec --size-limit 0 in.avif out.png",
      "avifdec --size-limit 268435457 in.avif out.png",
      "avifdec --dimension-limit -1 in.avif out.png",
      "avifdec --dimension-limit abc in.avif out.png",
    ];
    for (const command of cases) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
  });
});
