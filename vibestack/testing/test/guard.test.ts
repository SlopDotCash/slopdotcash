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

describe("shellWrites img2webp", () => {
  it("counts the output file an img2webp run writes", () => {
    expect(shellWrites("img2webp in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -loop 2 in0.png -lossy in1.jpg -d 80 in2.tiff -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -min_size -mixed in0.png in1.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -kmin 9 -kmax 17 -sharp_yuv -v in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -lossless -q 70 -m 3 in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -loop 0 in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("/usr/bin/img2webp in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("npx img2webp in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("cd gen && img2webp ../in0.png -o out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp in0.png -o /tmp/out.webp", "/repo")).toEqual(["/tmp/out.webp"]);
    expect(shellWrites("img2webp -o gen/out.webp in0.png in1.jpg", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("img2webp -d 100 -q 75.5 in0.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
  });

  it("claims nothing without -o or an input, or for help, unknown options, bad values, and unexpandable operands", () => {
    for (const line of [
      "img2webp in0.png", "img2webp args.txt",
      "img2webp in0.png -o -", "img2webp in0.png -o /dev/null",
      "img2webp -h in0.png -o gen/out.webp",
      "img2webp -help in0.png -o gen/out.webp",
      "img2webp -version in0.png -o gen/out.webp",
      "img2webp -bogus in0.png -o gen/out.webp",
      "img2webp -q 101 in0.png -o gen/out.webp",
      "img2webp -m 7 in0.png -o gen/out.webp",
      "img2webp -loop -1 in0.png -o gen/out.webp",
      "img2webp -d soon in0.png -o gen/out.webp",
      "img2webp -near_lossless 60 in0.png -o gen/out.webp",
      "img2webp in0.png -o", "img2webp -o gen/out.webp",
      "img2webp -- in0.png -o gen/out.webp",
      "img2webp in0.png -o gen/*.webp", "img2webp in0.png -o ~/out.webp",
      "img2webp in0.png -o $OUT",
      "img2webp in0.png -o gen/a.webp -o gen/b.webp",
      "echo img2webp in0.png -o gen/out.webp",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
