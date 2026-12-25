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
  it("counts the file an export module names across the export namespaces", () => {
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("v.out.ogr input=roads output=gen/roads.gpkg", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
    expect(shellWrites("r3.out.netcdf input=vol output=gen/vol.nc", "/repo")).toEqual(["/repo/gen/vol.nc"]);
    expect(shellWrites("d.out.file output=gen/map.png", "/repo")).toEqual(["/repo/gen/map.png"]);
    expect(shellWrites("t.rast.export input=series output=gen/series.tar.gz", "/repo")).toEqual(["/repo/gen/series.tar.gz"]);
    expect(shellWrites("t.vect.export input=roads output=gen/roads.zip", "/repo")).toEqual(["/repo/gen/roads.zip"]);
    expect(shellWrites("sudo /usr/bin/r.out.ascii input=dem output=gen/dem.txt", "/repo")).toEqual(["/repo/gen/dem.txt"]);
    expect(shellWrites("env FOO=1 v.out.ascii input=pts output=gen/pts.txt", "/repo")).toEqual(["/repo/gen/pts.txt"]);
    expect(shellWrites("cd gen && r.out.png input=dem output=map.png", "/repo")).toEqual(["/repo/gen/map.png"]);
  });

  it("counts the named non-export writers by their file key", () => {
    expect(shellWrites("ps.map input=map.txt output=gen/map.ps", "/repo")).toEqual(["/repo/gen/map.ps"]);
    expect(shellWrites("r.report map=dem output=gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("r.stats input=dem output=gen/stats.txt", "/repo")).toEqual(["/repo/gen/stats.txt"]);
    expect(shellWrites("r.pack input=dem output=gen/dem.pack", "/repo")).toEqual(["/repo/gen/dem.pack"]);
    expect(shellWrites("v.pack input=roads output=gen/roads.pack", "/repo")).toEqual(["/repo/gen/roads.pack"]);
    expect(shellWrites("d.mon start=cairo output=gen/map.png", "/repo")).toEqual(["/repo/gen/map.png"]);
    expect(shellWrites("v.out.postgis input=roads output=roads dsn=gen/roads.sql", "/repo")).toEqual(["/repo/gen/roads.sql"]);
    expect(shellWrites("db.out.ogr input=roads dsn=gen/roads.gpkg", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
  });

  it("does not count a run naming no new local file", () => {
    expect(shellWrites("r.out.gdal --help", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal --interface-description", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=-", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=/dev/null", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=https://example.com/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=/vsis3/bucket/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("v.out.ogr input=roads output=PG:dbname=roads", "/repo")).toEqual([]);
    expect(shellWrites("v.out.postgis input=roads output=roads dsn=PG:dbname=roads", "/repo")).toEqual([]);
    expect(shellWrites("d.mon stop=cairo output=gen/map.png", "/repo")).toEqual([]);
    expect(shellWrites("r.slope.aspect elevation=dem slope=gen/slope", "/repo")).toEqual([]);
    expect(shellWrites("r.in.gdal input=gen/dem.tif output=dem", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=$OUT", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=~root/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o gen/out", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
