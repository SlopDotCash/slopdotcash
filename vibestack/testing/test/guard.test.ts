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

describe("shellWrites GRASS GIS modules", () => {
  it("counts the file a GRASS export or report module writes", () => {
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("v.out.ogr input=roads output=gen/roads.gpkg", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
    expect(shellWrites("r3.out.netcdf input=cube output=gen/cube.nc", "/repo")).toEqual(["/repo/gen/cube.nc"]);
    expect(shellWrites("d.out.file output=gen/map.png", "/repo")).toEqual(["/repo/gen/map.png"]);
    expect(shellWrites("t.rast.export input=series output=gen/series.tar", "/repo")).toEqual(["/repo/gen/series.tar"]);
    expect(shellWrites("t.vect.export input=series output=gen/series.gpkg", "/repo")).toEqual(["/repo/gen/series.gpkg"]);
    expect(shellWrites("r.out.ascii input=dem out=gen/dem.asc", "/repo")).toEqual(["/repo/gen/dem.asc"]);
    expect(shellWrites("v.out.ascii input=points file=gen/points.txt", "/repo")).toEqual(["/repo/gen/points.txt"]);
    expect(shellWrites("r.out.xyz input=dem outfile=gen/dem.xyz", "/repo")).toEqual(["/repo/gen/dem.xyz"]);
    expect(shellWrites("ps.map input=gen/map.txt output=gen/map.ps", "/repo")).toEqual(["/repo/gen/map.ps"]);
    expect(shellWrites("r.report map=dem output=gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("r.stats input=dem output=gen/stats.txt", "/repo")).toEqual(["/repo/gen/stats.txt"]);
    expect(shellWrites("r.pack input=dem output=gen/dem.pack", "/repo")).toEqual(["/repo/gen/dem.pack"]);
    expect(shellWrites("v.pack input=roads output=gen/roads.pack", "/repo")).toEqual(["/repo/gen/roads.pack"]);
    expect(shellWrites("r3.pack input=cube output=gen/cube.pack", "/repo")).toEqual(["/repo/gen/cube.pack"]);
    expect(shellWrites("d.mon start=cairo output=gen/map.png", "/repo")).toEqual(["/repo/gen/map.png"]);
    expect(shellWrites("v.out.postgis input=roads dsn=gen/roads.sql output=roads", "/repo")).toEqual(["/repo/gen/roads.sql"]);
    expect(shellWrites("v.out.geopackage input=roads dsn=gen/roads.gpkg output=roads", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
    expect(shellWrites("db.out.ogr input=roads dsn=gen/roads.gpkg output=roads", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
    expect(shellWrites("sudo r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("cd gen && r.out.gdal input=dem output=dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
  });

  it("does not count GRASS runs naming no new local file", () => {
    expect(shellWrites("r.out.gdal --help", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal --interface-description output=gen/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=-", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=/dev/null", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=https://example.com/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=/vsis3/bucket/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("v.out.ogr input=roads output=PG:dbname=roads", "/repo")).toEqual([]);
    expect(shellWrites("d.mon stop=cairo output=gen/map.png", "/repo")).toEqual([]);
    expect(shellWrites("r.slope.aspect elevation=dem slope=gen/slope", "/repo")).toEqual([]);
    expect(shellWrites("r.in.gdal input=gen/dem.tif output=dem", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=$OUT/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=~other/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o gen/out", "/repo")).toEqual([]);
  });
});
