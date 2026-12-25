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

describe("shellWrites QGIS Processing algorithms", () => {
  it("counts the file a QGIS Processing algorithm writes", () => {
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=gen/out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
    expect(shellWrites("qgis_process run gdal:translate -- INPUT=in.tif OUTPUT=gen/out.tif", "/repo")).toEqual(["/repo/gen/out.tif"]);
    expect(shellWrites("qgis_process run native:clip -- INPUT=in.gpkg OVERLAY=mask.gpkg OUTPUT=gen/clipped.gpkg", "/repo")).toEqual(["/repo/gen/clipped.gpkg"]);
    expect(shellWrites("qgis_process run grass:r.slope.aspect -- elevation=dem OUTPUT=gen/slope.tif", "/repo")).toEqual(["/repo/gen/slope.tif"]);
    expect(shellWrites("qgis_process run native:reprojectlayer -- INPUT=in.gpkg TARGET_CRS=EPSG:3857 OUTPUT=gen/out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
    expect(shellWrites("qgis_process run native:splitvectorlayer -- INPUT=in.gpkg FIELD=name OUTPUT=gen/split", "/repo")).toEqual(["/repo/gen/split"]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=gen/out.gpkg OUTPUT_2=gen/out2.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg", "/repo/gen/out2.gpkg"]);
    expect(shellWrites("qgis_process --json-output gen/result.json run native:buffer -- INPUT=in.gpkg OUTPUT=gen/out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg", "/repo/gen/result.json"]);
    expect(shellWrites("sudo qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=gen/out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
    expect(shellWrites("cd gen && qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=out.gpkg", "/repo")).toEqual(["/repo/gen/out.gpkg"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("qgis_process list", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process help native:buffer", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=memory:buffered", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=TEMPORARY_OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=gen/in.gpkg OUTPUT=-", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run native:buffer -- INPUT=in.gpkg OUTPUT=$OUT/out.gpkg", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual([]);
  });
});
