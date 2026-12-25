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

describe("fix(guard): count the file a ray-tracing renderer writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("pbrt --outfile gen/render.exr scene.pbrt", "/repo")).toEqual(["/repo/gen/render.exr"]);
    expect(shellWrites("pbrt scene.pbrt --outfile=gen/render.exr", "/repo")).toEqual(["/repo/gen/render.exr"]);
    expect(shellWrites("appleseed.cli -o gen/render.png scene.appleseed", "/repo")).toEqual(["/repo/gen/render.png"]);
    expect(shellWrites("appleseed.cli --output gen/render.png scene.appleseed", "/repo")).toEqual(["/repo/gen/render.png"]);
    expect(shellWrites("luxcorerender -o gen/render.png scene.cfg", "/repo")).toEqual(["/repo/gen/render.png"]);
    expect(shellWrites("luxcorerender --output=gen/render.png scene.cfg", "/repo")).toEqual(["/repo/gen/render.png"]);
    expect(shellWrites("kick -o gen/render.exr scene.ass", "/repo")).toEqual(["/repo/gen/render.exr"]);
    expect(shellWrites("kick -ogen/render.exr scene.ass", "/repo")).toEqual(["/repo/gen/render.exr"]);
    expect(shellWrites("cd gen && pbrt --outfile render.exr ../scene.pbrt", "/repo")).toEqual(["/repo/gen/render.exr"]);
    expect(shellWrites("sudo appleseed.cli -o gen/render.png scene.appleseed", "/repo")).toEqual(["/repo/gen/render.png"]);
    expect(shellWrites("pbrt --help", "/repo")).toEqual([]);
    expect(shellWrites("kick -o - scene.ass", "/repo")).toEqual([]);
    expect(shellWrites("pbrt --outfile /dev/null scene.pbrt", "/repo")).toEqual([]);
    expect(shellWrites("appleseed.cli -o https://example.com/render.png scene.appleseed", "/repo")).toEqual([]);
    expect(shellWrites("luxcorerender -o $OUT scene.cfg", "/repo")).toEqual([]);
    expect(shellWrites("pbrt scene.pbrt", "/repo")).toEqual([]);
  });
});
