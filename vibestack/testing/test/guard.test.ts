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

describe("shellWrites svg-rendering", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("inkscape --export-filename=gen/icon.png icon.svg", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("inkscape --export-type=pdf --export-filename gen/icon.pdf icon.svg", "/repo")).toEqual(["/repo/gen/icon.pdf"]);
    expect(shellWrites("resvg icon.svg gen/icon.png", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("resvg -w 512 icon.svg gen/icon.png", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("rsvg-convert -o gen/icon.png icon.svg", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("rsvg-convert --output gen/icon.pdf -f pdf icon.svg", "/repo")).toEqual(["/repo/gen/icon.pdf"]);
    expect(shellWrites("cd gen && resvg ../icon.svg icon.png", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("sudo inkscape --export-filename=gen/icon.png icon.svg", "/repo")).toEqual(["/repo/gen/icon.png"]);
    expect(shellWrites("inkscape --help", "/repo")).toEqual([]);
    expect(shellWrites("resvg icon.svg", "/repo")).toEqual([]);
    expect(shellWrites("resvg icon.svg -", "/repo")).toEqual([]);
    expect(shellWrites("rsvg-convert -o /dev/null icon.svg", "/repo")).toEqual([]);
    expect(shellWrites("inkscape --export-filename=https://example.com/icon.png icon.svg", "/repo")).toEqual([]);
    expect(shellWrites("rsvg-convert -o $OUT icon.svg", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
