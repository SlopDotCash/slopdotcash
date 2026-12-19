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

describe("shellWrites gif2webp", () => {
  it("counts the output file a gif2webp run writes", () => {
    expect(shellWrites("gif2webp picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -q 70 picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -lossy -m 3 picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -lossy -f 50 picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -min_size -q 30 -o gen/picture.webp -- ---picture.gif", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -mixed -metadata all,icc -mt -v picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp -kmin 9 -kmax 17 -loop_compatibility -quiet picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("/usr/bin/gif2webp picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("npx gif2webp picture.gif -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cd gen && gif2webp ../picture.gif -o picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("gif2webp picture.gif -o /tmp/picture.webp", "/repo")).toEqual(["/tmp/picture.webp"]);
    expect(shellWrites("gif2webp -o gen/picture.webp -- -", "/repo")).toEqual(["/repo/gen/picture.webp"]);
  });

  it("claims nothing without -o or an input, or for help, unknown options, bad values, and unexpandable operands", () => {
    for (const line of [
      "gif2webp picture.gif", "gif2webp -q 70 picture.gif",
      "gif2webp picture.gif -o -", "gif2webp picture.gif -o /dev/null",
      "gif2webp -h picture.gif -o gen/picture.webp",
      "gif2webp -version picture.gif -o gen/picture.webp",
      "gif2webp -bogus picture.gif -o gen/picture.webp",
      "gif2webp -q 101 picture.gif -o gen/picture.webp",
      "gif2webp -m 7 picture.gif -o gen/picture.webp",
      "gif2webp -metadata bogus picture.gif -o gen/picture.webp",
      "gif2webp -f 101 picture.gif -o gen/picture.webp",
      "gif2webp picture.gif -o", "gif2webp -o gen/picture.webp",
      "gif2webp a.gif b.gif -o gen/picture.webp",
      "gif2webp -- picture.gif -o gen/picture.webp",
      "gif2webp picture.gif -o gen/*.webp", "gif2webp picture.gif -o ~/picture.webp",
      "gif2webp picture.gif -o $OUT",
      "gif2webp picture.gif -o gen/a.webp -o gen/b.webp",
      "echo gif2webp picture.gif -o gen/picture.webp",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
