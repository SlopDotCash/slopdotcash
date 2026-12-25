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

describe("shellWrites gdal-ogr", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("gdal_translate in.tif gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("gdal_translate -of PNG in.tif gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("gdalwarp -t_srs EPSG:3857 in.tif gen/warped.tif", "/repo")).toEqual(["/repo/gen/warped.tif"]);
    expect(shellWrites("gdal_rasterize -a value shapes.geojson gen/raster.tif", "/repo")).toEqual(["/repo/gen/raster.tif"]);
    expect(shellWrites("gdal_contour -a elev dem.tif gen/contours.geojson", "/repo")).toEqual(["/repo/gen/contours.geojson"]);
    expect(shellWrites("gdal_grid points.geojson gen/grid.tif", "/repo")).toEqual(["/repo/gen/grid.tif"]);
    expect(shellWrites("gdal_proximity.py mask.tif gen/proximity.tif", "/repo")).toEqual(["/repo/gen/proximity.tif"]);
    expect(shellWrites("gdal_sieve.py classified.tif gen/sieved.tif", "/repo")).toEqual(["/repo/gen/sieved.tif"]);
    expect(shellWrites("gdal_polygonize.py classified.tif gen/polygons.geojson", "/repo")).toEqual(["/repo/gen/polygons.geojson"]);
    expect(shellWrites("gdal_calc.py -A a.tif -B b.tif --calc=A+B --outfile=gen/sum.tif", "/repo")).toEqual(["/repo/gen/sum.tif"]);
    expect(shellWrites("gdal_merge.py -o gen/merged.tif a.tif b.tif", "/repo")).toEqual(["/repo/gen/merged.tif"]);
    expect(shellWrites("gdalbuildvrt gen/mosaic.vrt a.tif b.tif", "/repo")).toEqual(["/repo/gen/mosaic.vrt"]);
    expect(shellWrites("gdal2tiles.py in.tif gen/tiles", "/repo")).toEqual(["/repo/gen/tiles"]);
    expect(shellWrites("ogr2ogr gen/out.geojson in.geojson", "/repo")).toEqual(["/repo/gen/out.geojson"]);
    expect(shellWrites("ogr2ogr -f GeoJSON gen/out.geojson in.shp", "/repo")).toEqual(["/repo/gen/out.geojson"]);
    expect(shellWrites("ogr2ogr -t_srs EPSG:4326 gen/out.gpkg in.geojson", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
    expect(shellWrites("gdal_retile.py -targetDir gen/tiles in.tif", "/repo")).toEqual(["/repo/gen/tiles"]);
    expect(shellWrites("cd gen && gdal_translate ../in.tif out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("sudo ogr2ogr gen/out.geojson in.geojson", "/repo")).toEqual(["/repo/gen/out.geojson"]);
    expect(shellWrites("gdalinfo in.tif", "/repo")).toEqual([]);
    expect(shellWrites("ogrinfo in.geojson", "/repo")).toEqual([]);
    expect(shellWrites("gdal_translate in.tif -", "/repo")).toEqual([]);
    expect(shellWrites("ogr2ogr /dev/null in.geojson", "/repo")).toEqual([]);
    expect(shellWrites("gdal_merge.py -o https://example.com/merged.tif a.tif", "/repo")).toEqual([]);
    expect(shellWrites("gdal_calc.py -A a.tif --outfile=$OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
