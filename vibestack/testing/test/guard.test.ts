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

describe("shellWrites guetzli", () => {
  it("counts the output file a guetzli run writes", () => {
    expect(shellWrites("guetzli gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli --quality 85 gen/in.jpg gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli --verbose --quality 95 gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli --memlimit 1000 gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli --nomemlimit gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("/usr/bin/guetzli gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("npx guetzli gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cd gen && guetzli in.png out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli -- gen/in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("guetzli gen/in.png /tmp/out.jpg", "/repo")).toEqual(["/tmp/out.jpg"]);
  });

  it("claims nothing for help, unknown or late flags, bad values, and unexpandable operands", () => {
    for (const line of [
      "guetzli", "guetzli gen/in.png", "guetzli gen/a.png gen/b.jpg gen/c.jpg",
      "guetzli --help gen/a.png gen/b.jpg", "guetzli -h gen/a.png gen/b.jpg",
      "guetzli --bogus gen/a.png gen/b.jpg", "guetzli --quality gen/a.png gen/b.jpg",
      "guetzli --quality 0 gen/a.png gen/b.jpg", "guetzli --quality 101 gen/a.png gen/b.jpg",
      "guetzli --quality=85 gen/a.png gen/b.jpg", "guetzli --memlimit 0 gen/a.png gen/b.jpg",
      "guetzli gen/a.png --verbose gen/b.jpg", "guetzli gen/*.png gen/b.jpg",
      "guetzli gen/a.png ~/b.jpg", "guetzli gen/a.png $OUT",
      "guetzli - gen/b.jpg", "guetzli gen/a.png -",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
