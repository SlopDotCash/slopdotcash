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

describe("shellWrites qgis-processing", () => {
  it("counts the file a QGIS Processing algorithm writes, and only that file", () => {
    expect(shellWrites("qgis_process run native:buffer --INPUT=in.gpkg --DISTANCE=10 --OUTPUT=gen/buffered.gpkg", "/repo")).toEqual(["/repo/gen/buffered.gpkg"]);
    expect(shellWrites("qgis_process run native:clip --INPUT=in.gpkg --OVERLAY=mask.gpkg --OUTPUT=gen/clipped.gpkg", "/repo")).toEqual(["/repo/gen/clipped.gpkg"]);
    expect(shellWrites("qgis_process run gdal:translate --INPUT=in.tif --OUTPUT=gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("qgis_process run gdal:warpreproject --INPUT=in.tif --TARGET_CRS=EPSG:3857 --OUTPUT=gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("qgis_process run native:rastercalculator --LAYERS=in.tif --EXPRESSION=A*2 --OUTPUT=gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("qgis_process run native:joinattributestable --INPUT=in.gpkg --INPUT_2=table.csv --OUTPUT=gen/joined.gpkg", "/repo")).toEqual(["/repo/gen/joined.gpkg"]);
    expect(shellWrites("qgis_process run native:fieldcalculator --INPUT=in.gpkg --FIELD_NAME=area --OUTPUT=gen/out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
    expect(shellWrites("qgis_process run saga:slopeaspectcurvature --ELEVATION=dem.tif --SLOPE=gen/slope.tif --OUTPUT=gen/slope.tif", "/repo")).toEqual(["/repo/gen/slope.tif"]);
    expect(shellWrites("qgis_process run native:basicstatisticsforfields --INPUT=in.gpkg --FIELD_NAME=area --OUTPUT_HTML=gen/stats.html", "/repo")).toEqual(["/repo/gen/stats.html"]);
    expect(shellWrites("qgis_process run native:exporttospreadsheet --INPUT=in.gpkg --OUTPUT=gen/table.xlsx", "/repo")).toEqual(["/repo/gen/table.xlsx"]);
    expect(shellWrites("qgis_process run native:package --LAYERS=in.gpkg --OUTPUT=gen/package.gpkg", "/repo")).toEqual(["/repo/gen/package.gpkg"]);
    expect(shellWrites("cd gen && qgis_process run native:buffer --INPUT=../in.gpkg --OUTPUT=buffered.gpkg", "/repo")).toEqual(["/repo/gen/buffered.gpkg"]);
    expect(shellWrites("sudo qgis_process run native:buffer --INPUT=in.gpkg --OUTPUT=gen/buffered.gpkg", "/repo")).toEqual(["/repo/gen/buffered.gpkg"]);
    expect(shellWrites("qgis_process run native:buffer --INPUT=in.gpkg --OUTPUT=temporary:", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process list", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer --INPUT=in.gpkg", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer --OUTPUT=-", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer --OUTPUT=/dev/null", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer --OUTPUT=https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer --OUTPUT=$OUT", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
