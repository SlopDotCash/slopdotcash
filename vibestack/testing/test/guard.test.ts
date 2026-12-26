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

describe("shellWrites gmt", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("gmt grdcut dem.nc -R0/10/0/10 -Ggen/subset.nc", "/repo")).toEqual(["/repo/gen/subset.nc"]);
    expect(shellWrites("gmt grdsample dem.nc -I1m -Ggen/resampled.nc", "/repo")).toEqual(["/repo/gen/resampled.nc"]);
    expect(shellWrites("gmt surface points.xyz -R0/10/0/10 -I1m -Ggen/surface.nc", "/repo")).toEqual(["/repo/gen/surface.nc"]);
    expect(shellWrites("gmt xyz2grd points.xyz -R0/10/0/10 -I1m -Ggen/grid.nc", "/repo")).toEqual(["/repo/gen/grid.nc"]);
    expect(shellWrites("gmt grdgradient dem.nc -A45 -Ggen/gradient.nc", "/repo")).toEqual(["/repo/gen/gradient.nc"]);
    expect(shellWrites("gmt grdfilter dem.nc -Fg3 -Ggen/filtered.nc", "/repo")).toEqual(["/repo/gen/filtered.nc"]);
    expect(shellWrites("gmt grdblend a.nc b.nc -Ggen/blended.nc", "/repo")).toEqual(["/repo/gen/blended.nc"]);
    expect(shellWrites("gmt grdclip dem.nc -Sb0/NaN -Ggen/clipped.nc", "/repo")).toEqual(["/repo/gen/clipped.nc"]);
    expect(shellWrites("cd gen && gmt grdcut ../dem.nc -R0/10/0/10 -Gsubset.nc", "/repo")).toEqual(["/repo/gen/subset.nc"]);
    expect(shellWrites("sudo gmt surface points.xyz -R0/10/0/10 -I1m -Ggen/surface.nc", "/repo")).toEqual(["/repo/gen/surface.nc"]);
    expect(shellWrites("gmt --help", "/repo")).toEqual([]);
    expect(shellWrites("gmt grdinfo dem.nc", "/repo")).toEqual([]);
    expect(shellWrites("gmt grdcut dem.nc -R0/10/0/10 -G-", "/repo")).toEqual([]);
    expect(shellWrites("gmt grdcut dem.nc -R0/10/0/10 -G/dev/null", "/repo")).toEqual([]);
    expect(shellWrites("gmt surface points.xyz -Ghttps://example.com/surface.nc", "/repo")).toEqual([]);
    expect(shellWrites("gmt xyz2grd points.xyz -G$OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
