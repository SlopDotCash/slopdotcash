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

describe("shellWrites pngcrush", () => {
  it("counts the files a pngcrush run writes", () => {
    expect(shellWrites("pngcrush gen/in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngcrush -brute -rem alla -reduce gen/in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngcrush -m 7 -f 0 -c 6 gen/in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngcrush -e _pc.png gen/a.png gen/b.png", "/repo")).toEqual(["/repo/gen/a_pc.png", "/repo/gen/b_pc.png"]);
    expect(shellWrites("pngcrush -e .new gen/a.png", "/repo")).toEqual(["/repo/gen/a.new"]);
    expect(shellWrites("pngcrush -d gen/crushed gen/a.png other/b.png", "/repo")).toEqual(["/repo/gen/crushed/a.png", "/repo/gen/crushed/b.png"]);
    expect(shellWrites("pngcrush -directory gen/crushed/ gen/a.png", "/repo")).toEqual(["/repo/gen/crushed/a.png"]);
    expect(shellWrites("pngcrush -ow gen/a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("pngcrush -overwrite -q gen/a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("/usr/bin/pngcrush gen/in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("npx pngcrush gen/in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("cd gen && pngcrush in.png out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngcrush gen/in.png /tmp/out.png", "/repo")).toEqual(["/tmp/out.png"]);
  });

  it("claims nothing for -n, help, unknown or late options, bad values, and unexpandable operands", () => {
    for (const line of [
      "pngcrush", "pngcrush gen/in.png", "pngcrush gen/a.png gen/b.png gen/c.png",
      "pngcrush -h gen/a.png gen/b.png", "pngcrush -help gen/a.png gen/b.png",
      "pngcrush -n -v gen/a.png gen/b.png", "pngcrush -bogus gen/a.png gen/b.png",
      "pngcrush -m gen/a.png gen/b.png", "pngcrush -m 201 gen/a.png gen/b.png",
      "pngcrush -c 3 gen/a.png gen/b.png", "pngcrush -f 6 gen/a.png gen/b.png",
      "pngcrush -e _pc.png", "pngcrush -d gen/crushed",
      "pngcrush -e _pc.png -d gen/crushed gen/a.png", "pngcrush -ow gen/a.png gen/tmp.png",
      "pngcrush gen/a.png -brute gen/b.png", "pngcrush gen/*.png gen/b.png",
      "pngcrush gen/a.png ~/b.png", "pngcrush gen/a.png $OUT",
      "pngcrush - gen/b.png", "pngcrush gen/a.png -",
      "pngcrush -rem toolongchunk gen/a.png gen/b.png",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
