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

describe("shellWrites jpegtran", () => {
  it("counts the file a jpegtran -outfile run writes", () => {
    expect(shellWrites("jpegtran -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -optimize -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -progressive -copy none -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -copy all -rotate 90 -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -flip horizontal -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -restart 4 -maxmemory 100000 -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -outfile gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("/usr/bin/jpegtran -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("npx jpegtran -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cd gen && jpegtran -outfile out.jpg in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -outfile /tmp/out.jpg gen/in.jpg", "/repo")).toEqual(["/tmp/out.jpg"]);
    expect(shellWrites("jpegtran -arithmetic -perfect -trim -outfile gen/out.jpg gen/in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
  });

  it("claims nothing for jpegtran forms outside the documented subset", () => {
    for (const line of [
      "jpegtran gen/in.jpg",
      "jpegtran -optimize gen/in.jpg",
      "jpegtran -outfile",
      "jpegtran -outfile gen/out.jpg gen/a.jpg gen/b.jpg",
      "jpegtran -version -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -bogus -outfile gen/out.jpg gen/in.jpg",
      "jpegtran gen/in.jpg -outfile gen/out.jpg",
      "jpegtran -copy bogus -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -rotate 45 -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -flip diagonal -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -restart -1 -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -maxmemory 0 -outfile gen/out.jpg gen/in.jpg",
      "jpegtran -outfile gen/*.jpg gen/in.jpg",
      "jpegtran -outfile ~/out.jpg gen/in.jpg",
      "jpegtran -outfile $OUT gen/in.jpg",
      "jpegtran -outfile - gen/in.jpg",
      "jpegtran -outfile gen/out.jpg -",
      "jpegtran -outfile gen/out.jpg gen/in.jpg -optimize",
      "jpegtran -outfile gen/out.jpg -outfile gen/other.jpg gen/in.jpg",
      "jpegtran -crop 10x10+0+0 -outfile gen/out.jpg gen/in.jpg",
    ]) {
      expect(shellWrites(line, "/repo")).toEqual([]);
    }
  });
});
