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

describe("shellWrites lidar-pointcloud", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("pdal translate scan.las gen/scan.laz", "/repo")).toEqual(["/repo/gen/scan.laz"]);
    expect(shellWrites("pdal translate scan.las gen/scan.ply", "/repo")).toEqual(["/repo/gen/scan.ply"]);
    expect(shellWrites("las2las -i scan.las -o gen/filtered.las", "/repo")).toEqual(["/repo/gen/filtered.las"]);
    expect(shellWrites("lasmerge -i a.las b.las -o gen/merged.las", "/repo")).toEqual(["/repo/gen/merged.las"]);
    expect(shellWrites("laszip -i scan.las -o gen/scan.laz", "/repo")).toEqual(["/repo/gen/scan.laz"]);
    expect(shellWrites("lasground -i scan.las -o gen/ground.las", "/repo")).toEqual(["/repo/gen/ground.las"]);
    expect(shellWrites("lasheight -i scan.las -o gen/heights.las", "/repo")).toEqual(["/repo/gen/heights.las"]);
    expect(shellWrites("lasclassify -i scan.las -o gen/classified.las", "/repo")).toEqual(["/repo/gen/classified.las"]);
    expect(shellWrites("las2txt -i scan.las -o gen/scan.txt", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("txt2las -i scan.txt -o gen/scan.las", "/repo")).toEqual(["/repo/gen/scan.las"]);
    expect(shellWrites("las2dem -i scan.las -o gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("lasgrid -i scan.las -o gen/grid.tif", "/repo")).toEqual(["/repo/gen/grid.tif"]);
    expect(shellWrites("lascanopy -i scan.las -o gen/canopy.csv", "/repo")).toEqual(["/repo/gen/canopy.csv"]);
    expect(shellWrites("lasboundary -i scan.las -o gen/boundary.shp", "/repo")).toEqual(["/repo/gen/boundary.shp"]);
    expect(shellWrites("lasclip -i scan.las -poly clip.shp -o gen/clipped.las", "/repo")).toEqual(["/repo/gen/clipped.las"]);
    expect(shellWrites("lasthin -i scan.las -o gen/thinned.las", "/repo")).toEqual(["/repo/gen/thinned.las"]);
    expect(shellWrites("lastile -i scan.las -odir gen/tiles", "/repo")).toEqual(["/repo/gen/tiles"]);
    expect(shellWrites("las2las -i scan.las -odir gen/out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("cd gen && lasmerge -i ../a.las ../b.las -o merged.las", "/repo")).toEqual(["/repo/gen/merged.las"]);
    expect(shellWrites("sudo laszip -i scan.las -o gen/scan.laz", "/repo")).toEqual(["/repo/gen/scan.laz"]);
    expect(shellWrites("lasinfo -i scan.las", "/repo")).toEqual([]);
    expect(shellWrites("pdal info scan.las", "/repo")).toEqual([]);
    expect(shellWrites("las2las -i scan.las -o -", "/repo")).toEqual([]);
    expect(shellWrites("lasmerge -i a.las -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("laszip -i scan.las -o https://example.com/scan.laz", "/repo")).toEqual([]);
    expect(shellWrites("lasground -i scan.las -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("las2las --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
