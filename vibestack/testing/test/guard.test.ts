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

describe("shellWrites pngquant", () => {
  it("counts the PNG files a pngquant run writes", () => {
    expect(shellWrites("pngquant gen/a.png", "/repo")).toEqual(["/repo/gen/a-fs8.png"]);
    expect(shellWrites("pngquant --nofs 64 gen/a.png gen/b.png", "/repo")).toEqual(["/repo/gen/a-or8.png", "/repo/gen/b-or8.png"]);
    expect(shellWrites("pngquant -f --ext .png --quality 70-95 gen/a.png", "/repo")).toEqual(["/repo/gen/a.png"]);
    expect(shellWrites("pngquant --ext=-small.png gen/a.png", "/repo")).toEqual(["/repo/gen/a-small.png"]);
    expect(shellWrites("pngquant -o out/b.png gen/a.png", "/repo")).toEqual(["/repo/out/b.png"]);
    expect(shellWrites("pngquant --output=out/b.png --strip gen/a.png", "/repo")).toEqual(["/repo/out/b.png"]);
    expect(shellWrites("npx pngquant gen/a.png", "/repo")).toEqual(["/repo/gen/a-fs8.png"]);
    expect(shellWrites("cd gen && pngquant a.png", "/repo")).toEqual(["/repo/gen/a-fs8.png"]);
    expect(shellWrites("pngquant --posterize 4 gen/a.png", "/repo")).toEqual(["/repo/gen/a-ie-fs8.png"]);
    expect(shellWrites("pngquant -- gen/a.png", "/repo")).toEqual(["/repo/gen/a-fs8.png"]);
  });

  it("does not count pngquant forms that write no claimed file", () => {
    for (const command of [
      "pngquant --help gen/a.png",
      "pngquant -V gen/a.png",
      "pngquant -o - gen/a.png",
      "pngquant - gen/a.png",
      "pngquant gen/a.jpg",
      "pngquant gen/a.png -f",
      "pngquant --bogus gen/a.png",
      "pngquant --ext .png --output out.png gen/a.png",
      "pngquant -o out.png gen/a.png gen/b.png",
      "echo pngquant gen/a.png",
      "pngquant --speed 11 gen/a.png",
      "pngquant --quality 95-70 gen/a.png",
      "pngquant --ext .png *.png",
      "pngquant 999 gen/a.png",
    ]) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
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
