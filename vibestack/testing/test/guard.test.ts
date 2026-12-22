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

describe("shellWrites GRASS GIS modules \u2014 spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the local file a GRASS module writes, and nothing for mapset map outputs, stdout, help or neighbouring-family runs", () => {
    expect(shellWrites("d.legend.vect output=gen/d.legend.vect-output.out", "/repo")).toEqual(["/repo/gen/d.legend.vect-output.out"]);
    expect(shellWrites("d.mon output=gen/d.mon-output.out", "/repo")).toEqual(["/repo/gen/d.mon-output.out"]);
    expect(shellWrites("d.out.file output=gen/d.out.file-output.out", "/repo")).toEqual(["/repo/gen/d.out.file-output.out"]);
    expect(shellWrites("d.polar output=gen/d.polar-output.out", "/repo")).toEqual(["/repo/gen/d.polar-output.out"]);
    expect(shellWrites("d.vect.thematic legendfile=gen/d.vect.thematic-legendfile.out", "/repo")).toEqual(["/repo/gen/d.vect.thematic-legendfile.out"]);
    expect(shellWrites("db.out.ogr output=gen/db.out.ogr-output.out", "/repo")).toEqual(["/repo/gen/db.out.ogr-output.out"]);
    expect(shellWrites("db.select output=gen/db.select-output.out", "/repo")).toEqual(["/repo/gen/db.select-output.out"]);
    expect(shellWrites("g.cairocomp output=gen/g.cairocomp-output.out", "/repo")).toEqual(["/repo/gen/g.cairocomp-output.out"]);
    expect(shellWrites("g.list output=gen/g.list-output.out", "/repo")).toEqual(["/repo/gen/g.list-output.out"]);
    expect(shellWrites("g.pnmcomp output=gen/g.pnmcomp-output.out", "/repo")).toEqual(["/repo/gen/g.pnmcomp-output.out"]);
    expect(shellWrites("g.pnmcomp output_mask=gen/g.pnmcomp-output_mask.out", "/repo")).toEqual(["/repo/gen/g.pnmcomp-output_mask.out"]);
    expect(shellWrites("g.ppmtopng output=gen/g.ppmtopng-output.out", "/repo")).toEqual(["/repo/gen/g.ppmtopng-output.out"]);
    expect(shellWrites("i.cluster reportfile=gen/i.cluster-reportfile.out", "/repo")).toEqual(["/repo/gen/i.cluster-reportfile.out"]);
    expect(shellWrites("i.oif output=gen/i.oif-output.out", "/repo")).toEqual(["/repo/gen/i.oif-output.out"]);
    expect(shellWrites("i.spectral output=gen/i.spectral-output.out", "/repo")).toEqual(["/repo/gen/i.spectral-output.out"]);
    expect(shellWrites("m.cogo output=gen/m.cogo-output.out", "/repo")).toEqual(["/repo/gen/m.cogo-output.out"]);
    expect(shellWrites("m.nviz.image output=gen/m.nviz.image-output.out", "/repo")).toEqual(["/repo/gen/m.nviz.image-output.out"]);
    expect(shellWrites("m.nviz.script output=gen/m.nviz.script-output.out", "/repo")).toEqual(["/repo/gen/m.nviz.script-output.out"]);
    expect(shellWrites("m.proj output=gen/m.proj-output.out", "/repo")).toEqual(["/repo/gen/m.proj-output.out"]);
    expect(shellWrites("ps.map output=gen/ps.map-output.out", "/repo")).toEqual(["/repo/gen/ps.map-output.out"]);
    expect(shellWrites("r.colors.out rules=gen/r.colors.out-rules.out", "/repo")).toEqual(["/repo/gen/r.colors.out-rules.out"]);
    expect(shellWrites("r.geomorphon profiledata=gen/r.geomorphon-profiledata.out", "/repo")).toEqual(["/repo/gen/r.geomorphon-profiledata.out"]);
    expect(shellWrites("r.horizon file=gen/r.horizon-file.out", "/repo")).toEqual(["/repo/gen/r.horizon-file.out"]);
    expect(shellWrites("r.in.gdal map_names_file=gen/r.in.gdal-map_names_file.out", "/repo")).toEqual(["/repo/gen/r.in.gdal-map_names_file.out"]);
    expect(shellWrites("r.in.wms capfile_output=gen/r.in.wms-capfile_output.out", "/repo")).toEqual(["/repo/gen/r.in.wms-capfile_output.out"]);
    expect(shellWrites("r.kappa output=gen/r.kappa-output.out", "/repo")).toEqual(["/repo/gen/r.kappa-output.out"]);
    expect(shellWrites("r.object.geometry output=gen/r.object.geometry-output.out", "/repo")).toEqual(["/repo/gen/r.object.geometry-output.out"]);
    expect(shellWrites("r.out.ascii output=gen/r.out.ascii-output.out", "/repo")).toEqual(["/repo/gen/r.out.ascii-output.out"]);
    expect(shellWrites("r.out.bin output=gen/r.out.bin-output.out", "/repo")).toEqual(["/repo/gen/r.out.bin-output.out"]);
    expect(shellWrites("r.out.gdal output=gen/r.out.gdal-output.out", "/repo")).toEqual(["/repo/gen/r.out.gdal-output.out"]);
    expect(shellWrites("r.out.gridatb output=gen/r.out.gridatb-output.out", "/repo")).toEqual(["/repo/gen/r.out.gridatb-output.out"]);
    expect(shellWrites("r.out.mat output=gen/r.out.mat-output.out", "/repo")).toEqual(["/repo/gen/r.out.mat-output.out"]);
    expect(shellWrites("r.out.mpeg output=gen/r.out.mpeg-output.out", "/repo")).toEqual(["/repo/gen/r.out.mpeg-output.out"]);
    expect(shellWrites("r.out.png output=gen/r.out.png-output.out", "/repo")).toEqual(["/repo/gen/r.out.png-output.out"]);
    expect(shellWrites("r.out.pov output=gen/r.out.pov-output.out", "/repo")).toEqual(["/repo/gen/r.out.pov-output.out"]);
    expect(shellWrites("r.out.ppm output=gen/r.out.ppm-output.out", "/repo")).toEqual(["/repo/gen/r.out.ppm-output.out"]);
    expect(shellWrites("r.out.ppm3 output=gen/r.out.ppm3-output.out", "/repo")).toEqual(["/repo/gen/r.out.ppm3-output.out"]);
    expect(shellWrites("r.out.vrml output=gen/r.out.vrml-output.out", "/repo")).toEqual(["/repo/gen/r.out.vrml-output.out"]);
    expect(shellWrites("r.out.vtk output=gen/r.out.vtk-output.out", "/repo")).toEqual(["/repo/gen/r.out.vtk-output.out"]);
    expect(shellWrites("r.out.xyz output=gen/r.out.xyz-output.out", "/repo")).toEqual(["/repo/gen/r.out.xyz-output.out"]);
    expect(shellWrites("r.pack output=gen/r.pack-output.out", "/repo")).toEqual(["/repo/gen/r.pack-output.out"]);
    expect(shellWrites("r.profile output=gen/r.profile-output.out", "/repo")).toEqual(["/repo/gen/r.profile-output.out"]);
    expect(shellWrites("r.quantile file=gen/r.quantile-file.out", "/repo")).toEqual(["/repo/gen/r.quantile-file.out"]);
    expect(shellWrites("r.regression.line output=gen/r.regression.line-output.out", "/repo")).toEqual(["/repo/gen/r.regression.line-output.out"]);
    expect(shellWrites("r.regression.multi output=gen/r.regression.multi-output.out", "/repo")).toEqual(["/repo/gen/r.regression.multi-output.out"]);
    expect(shellWrites("r.report output=gen/r.report-output.out", "/repo")).toEqual(["/repo/gen/r.report-output.out"]);
    expect(shellWrites("r.sim.sediment logfile=gen/r.sim.sediment-logfile.out", "/repo")).toEqual(["/repo/gen/r.sim.sediment-logfile.out"]);
    expect(shellWrites("r.sim.water logfile=gen/r.sim.water-logfile.out", "/repo")).toEqual(["/repo/gen/r.sim.water-logfile.out"]);
    expect(shellWrites("r.stats output=gen/r.stats-output.out", "/repo")).toEqual(["/repo/gen/r.stats-output.out"]);
    expect(shellWrites("r.stats.quantile file=gen/r.stats.quantile-file.out", "/repo")).toEqual(["/repo/gen/r.stats.quantile-file.out"]);
    expect(shellWrites("r.support savehistory=gen/r.support-savehistory.out", "/repo")).toEqual(["/repo/gen/r.support-savehistory.out"]);
    expect(shellWrites("r.topmodel output=gen/r.topmodel-output.out", "/repo")).toEqual(["/repo/gen/r.topmodel-output.out"]);
    expect(shellWrites("r.topmodel outtopidxstats=gen/r.topmodel-outtopidxstats.out", "/repo")).toEqual(["/repo/gen/r.topmodel-outtopidxstats.out"]);
    expect(shellWrites("r.univar output=gen/r.univar-output.out", "/repo")).toEqual(["/repo/gen/r.univar-output.out"]);
    expect(shellWrites("r.volume output=gen/r.volume-output.out", "/repo")).toEqual(["/repo/gen/r.volume-output.out"]);
    expect(shellWrites("r.what output=gen/r.what-output.out", "/repo")).toEqual(["/repo/gen/r.what-output.out"]);
    expect(shellWrites("r3.colors.out rules=gen/r3.colors.out-rules.out", "/repo")).toEqual(["/repo/gen/r3.colors.out-rules.out"]);
    expect(shellWrites("r3.mkdspf dspf=gen/r3.mkdspf-dspf.out", "/repo")).toEqual(["/repo/gen/r3.mkdspf-dspf.out"]);
    expect(shellWrites("r3.out.ascii output=gen/r3.out.ascii-output.out", "/repo")).toEqual(["/repo/gen/r3.out.ascii-output.out"]);
    expect(shellWrites("r3.out.bin output=gen/r3.out.bin-output.out", "/repo")).toEqual(["/repo/gen/r3.out.bin-output.out"]);
    expect(shellWrites("r3.out.netcdf output=gen/r3.out.netcdf-output.out", "/repo")).toEqual(["/repo/gen/r3.out.netcdf-output.out"]);
    expect(shellWrites("r3.out.v5d output=gen/r3.out.v5d-output.out", "/repo")).toEqual(["/repo/gen/r3.out.v5d-output.out"]);
    expect(shellWrites("r3.out.vtk output=gen/r3.out.vtk-output.out", "/repo")).toEqual(["/repo/gen/r3.out.vtk-output.out"]);
    expect(shellWrites("r3.support savehistory=gen/r3.support-savehistory.out", "/repo")).toEqual(["/repo/gen/r3.support-savehistory.out"]);
    expect(shellWrites("r3.univar output=gen/r3.univar-output.out", "/repo")).toEqual(["/repo/gen/r3.univar-output.out"]);
    expect(shellWrites("t.list output=gen/t.list-output.out", "/repo")).toEqual(["/repo/gen/t.list-output.out"]);
    expect(shellWrites("t.rast.export output=gen/t.rast.export-output.out", "/repo")).toEqual(["/repo/gen/t.rast.export-output.out"]);
    expect(shellWrites("t.rast.list output=gen/t.rast.list-output.out", "/repo")).toEqual(["/repo/gen/t.rast.list-output.out"]);
    expect(shellWrites("t.rast.out.vtk directory=gen/t.rast.out.vtk-directory.out", "/repo")).toEqual(["/repo/gen/t.rast.out.vtk-directory.out"]);
    expect(shellWrites("t.rast.univar output=gen/t.rast.univar-output.out", "/repo")).toEqual(["/repo/gen/t.rast.univar-output.out"]);
    expect(shellWrites("t.rast.what output=gen/t.rast.what-output.out", "/repo")).toEqual(["/repo/gen/t.rast.what-output.out"]);
    expect(shellWrites("t.rast3d.list output=gen/t.rast3d.list-output.out", "/repo")).toEqual(["/repo/gen/t.rast3d.list-output.out"]);
    expect(shellWrites("t.rast3d.univar output=gen/t.rast3d.univar-output.out", "/repo")).toEqual(["/repo/gen/t.rast3d.univar-output.out"]);
    expect(shellWrites("t.vect.export output=gen/t.vect.export-output.out", "/repo")).toEqual(["/repo/gen/t.vect.export-output.out"]);
    expect(shellWrites("t.vect.list output=gen/t.vect.list-output.out", "/repo")).toEqual(["/repo/gen/t.vect.list-output.out"]);
    expect(shellWrites("t.vect.univar output=gen/t.vect.univar-output.out", "/repo")).toEqual(["/repo/gen/t.vect.univar-output.out"]);
    expect(shellWrites("v.colors.out rules=gen/v.colors.out-rules.out", "/repo")).toEqual(["/repo/gen/v.colors.out-rules.out"]);
    expect(shellWrites("v.db.select file=gen/v.db.select-file.out", "/repo")).toEqual(["/repo/gen/v.db.select-file.out"]);
    expect(shellWrites("v.external.out savesettings=gen/v.external.out-savesettings.out", "/repo")).toEqual(["/repo/gen/v.external.out-savesettings.out"]);
    expect(shellWrites("v.net.salesman sequence=gen/v.net.salesman-sequence.out", "/repo")).toEqual(["/repo/gen/v.net.salesman-sequence.out"]);
    expect(shellWrites("v.out.ascii output=gen/v.out.ascii-output.out", "/repo")).toEqual(["/repo/gen/v.out.ascii-output.out"]);
    expect(shellWrites("v.out.dxf output=gen/v.out.dxf-output.out", "/repo")).toEqual(["/repo/gen/v.out.dxf-output.out"]);
    expect(shellWrites("v.out.lidar output=gen/v.out.lidar-output.out", "/repo")).toEqual(["/repo/gen/v.out.lidar-output.out"]);
    expect(shellWrites("v.out.ogr output=gen/v.out.ogr-output.out", "/repo")).toEqual(["/repo/gen/v.out.ogr-output.out"]);
    expect(shellWrites("v.out.pov output=gen/v.out.pov-output.out", "/repo")).toEqual(["/repo/gen/v.out.pov-output.out"]);
    expect(shellWrites("v.out.svg output=gen/v.out.svg-output.out", "/repo")).toEqual(["/repo/gen/v.out.svg-output.out"]);
    expect(shellWrites("v.out.vtk output=gen/v.out.vtk-output.out", "/repo")).toEqual(["/repo/gen/v.out.vtk-output.out"]);
    expect(shellWrites("v.pack output=gen/v.pack-output.out", "/repo")).toEqual(["/repo/gen/v.pack-output.out"]);
    expect(shellWrites("v.ppa output=gen/v.ppa-output.out", "/repo")).toEqual(["/repo/gen/v.ppa-output.out"]);
    expect(shellWrites("v.profile output=gen/v.profile-output.out", "/repo")).toEqual(["/repo/gen/v.profile-output.out"]);
    expect(shellWrites("r.out.gdal --overwrite input=dem output=gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("grass -c gen/project --exec r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual(["/repo/gen/dem.tif"]);
    expect(shellWrites("grass --exec v.out.ogr input=roads output=gen/roads.gpkg", "/repo")).toEqual(["/repo/gen/roads.gpkg"]);
    expect(shellWrites("r.out.png input=dem output='gen/my map.png'", "/repo")).toEqual(["/repo/gen/my map.png"]);
    expect(shellWrites("cd gen && r.out.ascii input=dem output=dem.txt", "/repo")).toEqual(["/repo/gen/dem.txt"]);
    expect(shellWrites("r.topmodel output=gen/top.out outtopidxstats=gen/stats.txt", "/repo")).toEqual(["/repo/gen/top.out","/repo/gen/stats.txt"]);
    expect(shellWrites("g.pnmcomp input=a.ppm output=gen/out.ppm output_mask=gen/mask.pgm", "/repo")).toEqual(["/repo/gen/out.ppm","/repo/gen/mask.pgm"]);
    expect(shellWrites("r.out.gdal input=dem output=gen/first.tif output=gen/second.tif", "/repo")).toEqual(["/repo/gen/second.tif"]);
    expect(shellWrites("r.in.gdal input=dem.tif output=dem map_names_file=gen/names.txt", "/repo")).toEqual(["/repo/gen/names.txt"]);
    expect(shellWrites("r.stats.quantile input=dem output=quantiles file=gen/quantiles.txt", "/repo")).toEqual(["/repo/gen/quantiles.txt"]);
    expect(shellWrites("v.profile input=roads output=gen/profile.txt map_output=profile_line", "/repo")).toEqual(["/repo/gen/profile.txt"]);
    expect(shellWrites("t.rast.out.vtk input=strds directory=gen/vtk", "/repo")).toEqual(["/repo/gen/vtk"]);
    expect(shellWrites("r.slope.aspect elevation=dem slope=slope aspect=aspect", "/repo")).toEqual([]);
    expect(shellWrites("r.in.gdal input=dem.tif output=dem", "/repo")).toEqual([]);
    expect(shellWrites("r.mapcalc 'slope = tan(dem)'", "/repo")).toEqual([]);
    expect(shellWrites("v.buffer input=roads output=buffered distance=100", "/repo")).toEqual([]);
    expect(shellWrites("r.stats.quantile input=dem output=quantiles", "/repo")).toEqual([]);
    expect(shellWrites("v.net.salesman input=roads output=tour", "/repo")).toEqual([]);
    expect(shellWrites("r.geomorphon elevation=dem forms=forms", "/repo")).toEqual([]);
    expect(shellWrites("r.sim.water elevation=dem depth=depth discharge=discharge", "/repo")).toEqual([]);
    expect(shellWrites("r.regression.multi mapx=a,b mapy=c residuals=residuals estimates=estimates", "/repo")).toEqual([]);
    expect(shellWrites("t.rast.export input=strds directory=gen", "/repo")).toEqual([]);
    expect(shellWrites("r.out.ascii input=dem output=-", "/repo")).toEqual([]);
    expect(shellWrites("r.profile input=dem coordinates=1,2 output=-", "/repo")).toEqual([]);
    expect(shellWrites("v.profile input=roads output=-", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal --help", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=$OUT", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output='gen/*.tif'", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem", "/repo")).toEqual([]);
    expect(shellWrites("r.out.fake input=dem output=gen/out.tif", "/repo")).toEqual([]);
    expect(shellWrites("grass --exec r.slope.aspect elevation=dem slope=slope", "/repo")).toEqual([]);
    expect(shellWrites("grass gen/project", "/repo")).toEqual([]);
    expect(shellWrites("qgis_process run grass:r.out.gdal --input=dem --output=gen/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("saga_cmd ta_lighting 0 -SHADE=gen/shade.tif", "/repo")).toEqual([]);
    expect(shellWrites("whitebox_tools -r=Slope --dem=dem.tif --output=gen/slope.tif", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -O gen/out.vcf", "/repo")).toEqual([]);
    expect(shellWrites("gdal_translate dem.tif gen/out.tif", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -o gen/profile", "/repo")).toEqual([]);
    expect(shellWrites("samtools sort -o gen/out.bam in.bam", "/repo")).toEqual([]);
  });
});
