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

describe("fix(guard): count the file an ICC colour-profile tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("tificc in.tif gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("jpgicc in.jpg gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("linkicc -o gen/link.icc a.icc b.icc", "/repo")).toEqual(["/repo/gen/link.icc"]);
    expect(shellWrites("linkicc -ogen/link.icc a.icc b.icc", "/repo")).toEqual(["/repo/gen/link.icc"]);
    expect(shellWrites("transicc in.txt gen/out.txt", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("applycal in.tif gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("colprof gen/display", "/repo")).toEqual(["/repo/gen/display.icc"]);
    expect(shellWrites("colprof -S A gen/display", "/repo")).toEqual(["/repo/gen/display.icc"]);
    expect(shellWrites("cd gen && tificc ../in.tif out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("sudo jpgicc in.jpg gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("tificc --help", "/repo")).toEqual([]);
    expect(shellWrites("linkicc -o - a.icc b.icc", "/repo")).toEqual([]);
    expect(shellWrites("jpgicc in.jpg /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("tificc in.tif https://example.com/out.tif", "/repo")).toEqual([]);
    expect(shellWrites("colprof $OUT", "/repo")).toEqual([]);
    expect(shellWrites("linkicc a.icc b.icc", "/repo")).toEqual([]);
  });
});
