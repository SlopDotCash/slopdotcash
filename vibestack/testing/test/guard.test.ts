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

describe("shellWrites cwebp", () => {
  it("counts the file a cwebp run writes", () => {
    expect(shellWrites("cwebp picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cwebp -q 50 -lossless picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cwebp -preset photo -resize 800 0 -metadata exif,icc picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cwebp -crop 0 0 100 100 -sns 70 -f 50 -size 60000 picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cwebp -o gen/first.webp -o gen/second.webp picture.png", "/repo")).toEqual(["/repo/gen/second.webp"]);
    expect(shellWrites("cwebp -o gen/picture.webp -- ---picture.png", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("npx cwebp picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("pnpm exec cwebp picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("/usr/bin/cwebp picture.png -o gen/picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
    expect(shellWrites("cd gen && cwebp ../picture.png -o picture.webp", "/repo")).toEqual(["/repo/gen/picture.webp"]);
  });

  it("does not count cwebp runs that write no file", () => {
    expect(shellWrites("cwebp picture.png", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -q 75 picture.png", "/repo")).toEqual([]);
    expect(shellWrites("cwebp picture.png -o -", "/repo")).toEqual([]);
    expect(shellWrites("cwebp picture.png -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -h picture.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -version picture.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp --bogus picture.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -preset bogus picture.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp picture.png -o", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp one.png two.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("cwebp -- picture.png -o gen/picture.webp", "/repo")).toEqual([]);
    expect(shellWrites("echo cwebp picture.png -o gen/picture.webp", "/repo")).toEqual([]);
  });
});
