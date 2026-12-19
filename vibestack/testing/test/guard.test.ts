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

describe("shellWrites jpegoptim", () => {
  it("counts the JPEG files a jpegoptim run writes", () => {
    expect(shellWrites("jpegoptim gen/a.jpg", "/repo")).toEqual(["/repo/gen/a.jpg"]);
    expect(shellWrites("jpegoptim -f -m85 --strip-all gen/a.jpeg gen/b.jpg", "/repo")).toEqual(["/repo/gen/a.jpeg", "/repo/gen/b.jpg"]);
    expect(shellWrites("jpegoptim -dout gen/a.jpg", "/repo")).toEqual(["/repo/out/a.jpg"]);
    expect(shellWrites("jpegoptim --dest=out -o gen/a.jpg", "/repo")).toEqual(["/repo/out/a.jpg"]);
    expect(shellWrites("jpegoptim -S50% -T5 -w4 --keep-exif --all-progressive gen/a.jpg", "/repo")).toEqual(["/repo/gen/a.jpg"]);
    expect(shellWrites("npx jpegoptim gen/a.jpg", "/repo")).toEqual(["/repo/gen/a.jpg"]);
    expect(shellWrites("cd gen && jpegoptim a.jpg", "/repo")).toEqual(["/repo/gen/a.jpg"]);
  });

  it("does not count jpegoptim runs that do not write JPEG files in a claimed form", () => {
    for (const command of [
      "jpegoptim -n gen/a.jpg",
      "jpegoptim --noaction gen/a.jpg",
      "jpegoptim -h gen/a.jpg",
      "jpegoptim -P gen/a.jpg",
      "jpegoptim --preserve-perms gen/a.jpg",
      "jpegoptim --stdout gen/a.jpg",
      "jpegoptim --stdin gen/a.jpg",
      "jpegoptim --files-stdin gen/a.jpg",
      "jpegoptim -",
      "jpegoptim gen/a.png",
      "jpegoptim gen/a.jpg -f",
      "jpegoptim -- gen/a.jpg",
      "jpegoptim -dout --dest=other gen/a.jpg",
      "jpegoptim gen/*.jpg",
      "jpegoptim ~/a.jpg",
      "jpegoptim --bogus gen/a.jpg",
      "jpegoptim -m101 gen/a.jpg",
      "echo jpegoptim gen/a.jpg",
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
