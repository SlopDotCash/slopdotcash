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

describe("shellWrites webpmux", () => {
  it("counts the output file a webpmux run writes", () => {
    for (const [line, want] of [
      ["webpmux -get icc in.webp -o gen/profile.icc", "/repo/gen/profile.icc"],
      ["webpmux -get frame 2 anim.webp -o gen/frame.webp", "/repo/gen/frame.webp"],
      ["webpmux -get frame 0 anim.webp -o gen/frame.webp", "/repo/gen/frame.webp"],
      ["webpmux -set icc profile.icc in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["webpmux -set loop 10 in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["webpmux -set bgcolor 255,0,128,255 in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["webpmux -strip exif in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["webpmux -frame 1.webp +100 -frame 2.webp +100+50+50 -frame 3.webp +100+50+50+1+b -loop 10 -bgcolor 255,255,255,255 -o gen/anim.webp", "/repo/gen/anim.webp"],
      ["webpmux -duration 100 in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["webpmux -duration 100,2,0 -duration 50,1 in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["/usr/bin/webpmux -strip icc in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["npx webpmux -strip xmp in.webp -o gen/out.webp", "/repo/gen/out.webp"],
      ["cd gen && webpmux -strip icc ../in.webp -o out.webp", "/repo/gen/out.webp"],
      ["webpmux -set icc profile.icc -o gen/out.webp -- ---in.webp", "/repo/gen/out.webp"],
      ["webpmux -strip icc in.webp -o /tmp/out.webp", "/tmp/out.webp"],
    ] as const) expect(shellWrites(line, "/repo")).toEqual([want]);
  });

  it("claims nothing for info, help, no -o, mixed or unknown operations, bad values, and unexpandable operands", () => {
    for (const line of [
      "webpmux -info in.webp", "webpmux args.txt", "webpmux -h", "webpmux -help", "webpmux -version",
      "webpmux -strip icc in.webp", "webpmux -strip icc in.webp -o -", "webpmux -strip icc in.webp -o /dev/null",
      "webpmux -bogus in.webp -o gen/out.webp",
      "webpmux -get bogus in.webp -o gen/out.webp",
      "webpmux -get frame soon in.webp -o gen/out.webp",
      "webpmux -set loop 65536 in.webp -o gen/out.webp",
      "webpmux -set bgcolor 255,0,256,255 in.webp -o gen/out.webp",
      "webpmux -set icc in.webp -o gen/out.webp",
      "webpmux -strip bogus in.webp -o gen/out.webp",
      "webpmux -frame 1.webp -o gen/anim.webp",
      "webpmux -frame 1.webp +100+50 -o gen/anim.webp",
      "webpmux -frame 1.webp +100 -loop 65536 -o gen/anim.webp",
      "webpmux -duration -5 in.webp -o gen/out.webp",
      "webpmux -duration 100,2,3,4 in.webp -o gen/out.webp",
      "webpmux -strip icc in.webp extra.webp -o gen/out.webp",
      "webpmux -strip icc -o gen/a.webp -o gen/b.webp in.webp",
      "webpmux -strip icc in.webp -o gen/*.webp",
      "webpmux -strip icc in.webp -o ~/out.webp",
      "webpmux -strip icc in.webp -o $OUT",
      "webpmux -get icc -set loop 1 in.webp -o gen/out.webp",
      "echo webpmux -strip icc in.webp -o gen/out.webp",
    ]) expect(shellWrites(line, "/repo")).toEqual([]);
  });
});
