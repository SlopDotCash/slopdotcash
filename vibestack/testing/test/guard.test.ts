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


describe("shellWrites heif-enc", () => {
  it("counts the output file a heif-enc run writes", () => {
    for (const [command, output] of [
      ["heif-enc in.jpg -o gen/out.heic", "/repo/gen/out.heic"],
      ["heif-enc -q 80 in.png --output out.heif", "/repo/out.heif"],
      ["heif-enc --quality=100 --lossless in.jpeg --output=out.heic", "/repo/out.heic"],
      ["heif-enc -L -t 256 in.y4m -o out.heic", "/repo/out.heic"],
      ["heif-enc --thumb=128 --no-alpha --no-thumb-alpha in.png -o out.heic", "/repo/out.heic"],
      ["heif-enc -A in.jpg -o out.avif", "/repo/out.avif"],
      ["heif-enc --avif -q 0 in.png -o out.avif", "/repo/out.avif"],
      ["heif-enc a.jpg b.png c.y4m -o out.heic", "/repo/out.heic"],
      ["heif-enc -b 10 in.png -o out.heic", "/repo/out.heic"],
      ["heif-enc -p x265:ctu=64 in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc -p preset=slow -p tune=ssim in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc -v in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc --verbose --verbose in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc -Lv in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc -q80 in.jpg -oout.heic", "/repo/out.heic"],
      ["heif-enc -Lq80 in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc -px265:ctu=64 in.jpg -o out.heic", "/repo/out.heic"],
      ["heif-enc in.jpg -o out.heic -q 50", "/repo/out.heic"],
      ["heif-enc in.JPG -o out.HEIC", "/repo/out.HEIC"],
      ["/usr/bin/heif-enc in.jpg -o out.heic", "/repo/out.heic"],
      ["npx heif-enc in.jpg -o out.heic", "/repo/out.heic"],
      ["cd gen && heif-enc ../in.jpg -o out.heic", "/repo/gen/out.heic"],
      ["heif-enc -o out.heic -- -in.jpg", "/repo/out.heic"],
      ["heif-enc in.jpg -o /abs/out.heic", "/abs/out.heic"],
    ] as const) expect(shellWrites(command, "/repo")).toEqual([output]);
  });

  it("does not count help, params, or unrecognized heif-enc forms", () => {
    for (const command of [
      "heif-enc in.jpg",
      "heif-enc -o out.heic",
      "heif-enc -h in.jpg -o out.heic",
      "heif-enc --help in.jpg -o out.heic",
      "heif-enc -P in.jpg -o out.heic",
      "heif-enc --params in.jpg -o out.heic",
      "heif-enc in.gif -o out.heic",
      "heif-enc in.jpg out.heic",
      "heif-enc in.jpg -o out.heic -o other.heic",
      "heif-enc in.jpg --output=",
      "heif-enc in.jpg -o -",
      "heif-enc in.jpg -o $OUT",
      "heif-enc in.jpg -o ~/out.heic",
      "heif-enc in.jpg -o 'gen/*.heic'",
      "heif-enc in.jpg -o gen/",
      "heif-enc in.jpg -o /dev/null",
      "heif-enc in.jpg -o /dev/stdout",
      "heif-enc --bogus in.jpg -o out.heic",
      "heif-enc -z in.jpg -o out.heic",
      "heif-enc -q 101 in.jpg -o out.heic",
      "heif-enc -q -1 in.jpg -o out.heic",
      "heif-enc --quality=abc in.jpg -o out.heic",
      "heif-enc -t 0 in.jpg -o out.heic",
      "heif-enc --thumb=-5 in.jpg -o out.heic",
      "heif-enc -b 0 in.jpg -o out.heic",
      "heif-enc -b abc in.jpg -o out.heic",
      "heif-enc -p preset in.jpg -o out.heic",
      "heif-enc -p =slow in.jpg -o out.heic",
      "heif-enc -p preset= in.jpg -o out.heic",
      "heif-enc --lossless=yes in.jpg -o out.heic",
      "heif-enc --no-alpha=true in.jpg -o out.heic",
      "heif-enc -q",
      "heif-enc --quality",
      "heif-enc in.jpg -o",
      "heif-enc $IN -o out.heic",
      "heif-enc '*.jpg' -o out.heic",
      "heif-enc in.jpg -o `out.heic`",
    ]) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
