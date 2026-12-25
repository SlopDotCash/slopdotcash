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

describe("shellWrites SAGA tools", () => {
  it("counts the file a SAGA tool writes", () => {
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT gen/smooth.sgrd", "/repo")).toEqual(["/repo/gen/smooth.sgrd"]);
    expect(shellWrites("saga_cmd grid_calculus 1 -GRIDS dem.sgrd -RESULT=gen/calc.sgrd", "/repo")).toEqual(["/repo/gen/calc.sgrd"]);
    expect(shellWrites("saga_cmd shapes_polygons 1 -SHAPES in.shp -TARGET gen/out.shp", "/repo")).toEqual(["/repo/gen/out.shp"]);
    expect(shellWrites("saga_cmd io_gdal 0 -GRIDS dem.tif -OUTPUT gen/dem.sgrd", "/repo")).toEqual(["/repo/gen/dem.sgrd"]);
    expect(shellWrites("saga_cmd grid_tools 15 -INPUT dem.sgrd -OUT_GRID gen/merged.sgrd", "/repo")).toEqual(["/repo/gen/merged.sgrd"]);
    expect(shellWrites("saga_cmd shapes_tools 2 -SHAPES in.shp -OUT_SHAPES gen/out.shp", "/repo")).toEqual(["/repo/gen/out.shp"]);
    expect(shellWrites("saga_cmd table_tools 3 -TABLE in.dbf -OUT_TABLE gen/out.dbf", "/repo")).toEqual(["/repo/gen/out.dbf"]);
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT gen/a.sgrd -TARGET gen/b.sgrd", "/repo")).toEqual(["/repo/gen/a.sgrd", "/repo/gen/b.sgrd"]);
    expect(shellWrites("sudo saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT gen/smooth.sgrd", "/repo")).toEqual(["/repo/gen/smooth.sgrd"]);
    expect(shellWrites("cd gen && saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT smooth.sgrd", "/repo")).toEqual(["/repo/gen/smooth.sgrd"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT gen/dem.sgrd", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd --help", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd grid_filter", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT -", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd grid_filter 0 -INPUT dem.sgrd -RESULT $OUT/smooth.sgrd", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=gen/out.gpkg", "/repo")).toEqual([]);
  });
});
