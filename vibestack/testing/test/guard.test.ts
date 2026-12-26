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

describe("shellWrites saga", () => {
  it("counts the file a SAGA tool writes, and only that file", () => {
    expect(shellWrites("saga_cmd shapes_polygons 6 -POLYGONS in.shp -OUTPUT gen/out.shp", "/repo")).toEqual(["/repo/gen/out.shp"]);
    expect(shellWrites("saga_cmd ta_morphometry 0 -ELEVATION dem.sgrd -SHADE gen/shade.sgrd -SLOPE gen/slope.sgrd -ASPECT gen/aspect.sgrd", "/repo")).toEqual(["/repo/gen/shade.sgrd", "/repo/gen/slope.sgrd", "/repo/gen/aspect.sgrd"]);
    expect(shellWrites("saga_cmd grid_tools 7 -INPUT dem.sgrd -OUTPUT=gen/resampled.sgrd", "/repo")).toEqual(["/repo/gen/resampled.sgrd"]);
    expect(shellWrites("saga_cmd shapes_grid 2 -GRID dem.sgrd -SHAPES points.shp -RESULT gen/points.shp", "/repo")).toEqual(["/repo/gen/points.shp"]);
    expect(shellWrites("saga_cmd io_gdal 0 -FILES in.tif -GRIDS gen/imported.sgrd -OUTPUT gen/imported.sgrd", "/repo")).toEqual(["/repo/gen/imported.sgrd"]);
    expect(shellWrites("saga_cmd grid_calculus 1 -GRIDS a.sgrd -RESULT gen/result.sgrd", "/repo")).toEqual(["/repo/gen/result.sgrd"]);
    expect(shellWrites("saga_cmd ta_hydrology 4 -ELEVATION dem.sgrd -TARGET gen/catchment.sgrd", "/repo")).toEqual(["/repo/gen/catchment.sgrd"]);
    expect(shellWrites("saga_cmd statistics_grid 1 -GRID dem.sgrd -TABLE_OUT gen/stats.dbf", "/repo")).toEqual(["/repo/gen/stats.dbf"]);
    expect(shellWrites("saga_cmd shapes_lines 3 -LINES in.shp -OUT_SHAPES gen/out.shp", "/repo")).toEqual(["/repo/gen/out.shp"]);
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -OUT_GRID gen/filtered.sgrd", "/repo")).toEqual(["/repo/gen/filtered.sgrd"]);
    expect(shellWrites("cd gen && saga_cmd shapes_polygons 6 -POLYGONS ../in.shp -OUTPUT out.shp", "/repo")).toEqual(["/repo/gen/out.shp"]);
    expect(shellWrites("sudo saga_cmd grid_tools 7 -INPUT dem.sgrd -OUTPUT gen/resampled.sgrd", "/repo")).toEqual(["/repo/gen/resampled.sgrd"]);
    expect(shellWrites("saga_cmd shapes_polygons 6 -POLYGONS in.shp", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd --help", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd lib 0 -OUTPUT -", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd lib 0 -OUTPUT /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd lib 0 -OUTPUT https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd lib 0 -OUTPUT $OUT", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
