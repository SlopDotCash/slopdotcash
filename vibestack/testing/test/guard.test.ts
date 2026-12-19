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

describe("shellWrites optipng", () => {
  it("counts the PNG files an optipng run rewrites in place, under -dir, or as -out", () => {
    expect(shellWrites("optipng gen/a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("optipng -o2 -quiet gen/a.png gen/b.png", "/repo")).toEqual(["/repo/gen/a.png", "/repo/gen/b.png"]);
    expect(shellWrites("optipng -o 3 -f0-5 -zc6-9 a.png", "/repo")).toEqual(["/repo/a.png"]);
    expect(shellWrites("optipng a.png -quiet", "/repo")).toEqual(["/repo/a.png"]);
    expect(shellWrites("optipng -strip all -force a.png", "/repo")).toEqual(["/repo/a.png"]);
    expect(shellWrites("optipng -out gen/out.png a.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("optipng -out=gen/out.png photo.gif", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("optipng -dir gen a.png sub/b.png", "/repo")).toEqual(["/repo/gen/a.png", "/repo/gen/b.png"]);
    expect(shellWrites("optipng -clobber -dir=gen a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("optipng -- -weird.png", "/repo")).toEqual(["/repo/-weird.png"]);
    expect(shellWrites("npx optipng gen/a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("pnpm exec optipng a.png", "/repo")).toEqual(["/repo/a.png"]);
    expect(shellWrites("/usr/bin/optipng a.png", "/repo")).toEqual(["/repo/a.png"]);
    expect(shellWrites("cd gen && optipng a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
  });

  it("does not count simulation, help, backup, external-format, or unrecognized optipng forms", () => {
    for (const command of [
      "optipng -simulate a.png",
      "optipng -simulate -out out.png a.png",
      "optipng -help",
      "optipng -version",
      "optipng",
      "echo optipng a.png",
      "optipng -backup a.png",
      "optipng -keep a.png",
      "optipng photo.gif",
      "optipng -dir gen photo.gif",
      "optipng -out out.png a.png b.png",
      "optipng -bogus a.png",
      "optipng --out out.png a.png",
      "optipng *.png",
      "optipng $FILE.png",
      "optipng ~/a.png",
      "optipng -dir",
      "optipng -o a.png",
      "optipng -strip exif a.png",
      "optipng -strip all",
    ]) expect(shellWrites(command, "/repo")).toEqual([]);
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
