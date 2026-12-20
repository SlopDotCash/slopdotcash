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

// Option spellings follow the tools' own documentation: WRF real.exe/wrf.exe write wrfinput/wrfout files in
// the run directory (https://www2.mmm.ucar.edu/wrf/users/wrf_users_guide/build/html/running_wrf.html),
// MET grid_stat fcst/obs/config operands with -outdir/-log
// (https://metplus.readthedocs.io/projects/met/en/main_v11.0/Users_Guide/grid-stat.html), EPA SWMM
// swmm5 inpfile rptfile outfile and EPANET runepanet inpfile rptfile [outfile]
// (https://www.openswmm.org/Topic/3223/swmm5-batch-runs-and-subarea-routing), and HYSPLIT hycs_std run in
// its working directory with concplot -i/-o attached options
// (https://www.ready.noaa.gov/documents/Tutorial/bash/disp_maps.sh).
describe("shellWrites weather, climate, ocean and hydrology tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a weather, climate, ocean or hydrology tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["./wrf.exe", ["/repo"]],
    ["./real.exe", ["/repo"]],
    ["./ideal.exe", ["/repo"]],
    ["./ndown.exe", ["/repo"]],
    ["geogrid.exe", ["/repo"]],
    ["ungrib.exe", ["/repo"]],
    ["metgrid.exe", ["/repo"]],
    ["mpirun -np 8 ./wrf.exe", ["/repo"]],
    ["mpiexec --hostfile hosts -np 16 ./real.exe", ["/repo"]],
    ["srun -n 32 ./wrf.exe", ["/repo"]],
    ["srun --output=gen/wrf.log -n 32 ./wrf.exe", ["/repo/gen/wrf.log", "/repo"]],
    ["cd gen/run && ./wrf.exe", ["/repo/gen/run"]],
    ["timeout 3600 ./wrf.exe", ["/repo"]],
    ["da_wrfvar.exe", ["/repo"]],
    ["obsproc.exe", ["/repo"]],
    ["wrf_hydro.exe", ["/repo"]],
    ["unipost.exe", ["/repo"]],
    ["arwpost.exe", ["/repo"]],
    ["read_wrf_nc wrfout_d01_2026-12-21_00:00:00", []],
    ["fv3.exe", ["/repo"]],
    ["ufs_model", ["/repo"]],
    ["chgres_cube", ["/repo"]],
    ["gsi.exe", ["/repo"]],
    ["atmosphere_model", ["/repo"]],
    ["init_atmosphere_model", ["/repo"]],
    ["./icon", ["/repo"]],
    ["cosmo", ["/repo"]],
    ["regcmMPI gen/regcm.in", ["/repo"]],
    ["terrain.exe gen/regcm.in", ["/repo"]],
    ["icbc gen/regcm.in", ["/repo"]],
    ["create_newcase --case gen/case --compset FHIST --res f09_f09_mg17", ["/repo/gen/case"]],
    ["create_newcase --case=gen/case2 --compset B1850 --machine derecho", ["/repo/gen/case2"]],
    ["jules.exe", ["/repo"]],
    ["lis gen/lis.config", ["/repo"]],
    ["vic_image -g gen/global.txt", ["/repo"]],
    ["snowmodel", ["/repo"]],
    ["fv3jedi_var.x gen/var.yaml", ["/repo"]],
    ["mpasjedi_var.x gen/var.yaml", ["/repo"]],
    ["obs2ioda -i gen/obs.txt -o gen/obs.nc", ["/repo/gen/obs.nc"]],
    ["gettrk in=gen/fcst.grb2 out=gen/tracks.atcf", ["/repo/gen/tracks.atcf"]],
    ["gettrk in=gen/fcst.grb2", []],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met", ["/repo/gen/met"]],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig", ["/repo"]],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met -log gen/grid.log -v 2", ["/repo/gen/met", "/repo/gen/grid.log"]],
    ["point_stat gen/fcst.grb2 gen/obs.nc PointStatConfig -outdir gen/met", ["/repo/gen/met"]],
    ["ensemble_stat gen/ens.grb2 gen/obs.grb2 EnsembleStatConfig -outdir gen/met", ["/repo/gen/met"]],
    ["MODE gen/fcst.grb2 gen/obs.grb2 MODEConfig -outdir gen/met", ["/repo/gen/met"]],
    ["tc_stat -lookin gen/tc -outdir gen/met", ["/repo/gen/met"]],
    ["series_analysis -fcst gen/fcst.grb2 -obs gen/obs.grb2 -config SeriesConfig -outdir gen/met", ["/repo/gen/met"]],
    ["wavelet_stat gen/fcst.grb2 gen/obs.grb2 WaveletConfig -outdir gen/met", ["/repo/gen/met"]],
    ["gen_vx_mask gen/grid.grb2 gen/land.poly gen/mask.nc", ["/repo/gen/mask.nc"]],
    ["pb2nc gen/obs.prepbufr gen/obs.nc", ["/repo/gen/obs.nc"]],
    ["ascii2nc gen/obs.txt gen/obs.nc", ["/repo/gen/obs.nc"]],
    ["plot_data_plane gen/fcst.grb2 gen/plot.ps -config gen/plot.config", ["/repo/gen/plot.ps"]],
    ["regrid_data_plane gen/fcst.grb2 gen/grid.txt gen/regridded.grb2", ["/repo/gen/regridded.grb2"]],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir $DEST", []],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir https://example.com/met", []],
    ["cctm", ["/repo"]],
    ["mcip", ["/repo"]],
    ["camx", ["/repo"]],
    ["chimere", ["/repo"]],
    ["gcclassic", ["/repo"]],
    ["hemco_standalone gen/hemco.cfg", ["/repo"]],
    ["anthro_emis", ["/repo"]],
    ["smkinven", ["/repo"]],
    ["smkmerge", ["/repo"]],
    ["m3merge", ["/repo"]],
    ["aermod", ["/repo"]],
    ["aermet", ["/repo"]],
    ["calpuff", ["/repo"]],
    ["hycs_std", ["/repo"]],
    ["hyts_std", ["/repo"]],
    ["flexpart gen/pathnames", ["/repo"]],
    ["ash3d gen/ash3d.inp", ["/repo"]],
    ["tephra2 gen/tephra2.conf gen/wind.txt gen/deposit.txt", ["/repo/gen/deposit.txt"]],
    ["concplot +g1 -icdump -ogen/plot", ["/repo/gen/plot"]],
    ["concplot +g1 -icdump -o gen/plot -j arlmap", ["/repo/gen/plot"]],
    ["gridplot +g1 -istatmap.bin -ogridplot.html", ["/repo/gridplot.html"]],
    ["parxplot +g1 -iPARDUMP -j arlmap -k1 -z80", []],
    ["c2array -c1.0E+12 -iINFILE -mgen/meas.txt -ogen/c2array.csv", ["/repo/gen/c2array.csv"]],
    ["splitsvg -iconcplot.html -ogen/temp.svg", ["/repo/gen/temp.svg"]],
    ["matrix.exe -isrm.bin -oSRM_cdump -y43.0 -x-75.0 -ms", ["/repo/SRM_cdump"]],
    ["nemo", ["/repo"]],
    ["opa", ["/repo"]],
    ["./oceanS gen/roms.in", ["/repo"]],
    ["srun -n 16 ./oceanS gen/roms.in", ["/repo"]],
    ["mom6", ["/repo"]],
    ["mitgcmuv", ["/repo"]],
    ["fvcom --casename=gen/bay", ["/repo"]],
    ["pschism gen/param.nml", ["/repo"]],
    ["adcirc", ["/repo"]],
    ["padcirc", ["/repo"]],
    ["adcprep -s 1", ["/repo"]],
    ["swanrun gen/swan.inp", ["/repo"]],
    ["swash gen/input.sws", ["/repo"]],
    ["funwave gen/input.txt", ["/repo"]],
    ["ww3_shel", ["/repo"]],
    ["ww3_grid", ["/repo"]],
    ["ww3_ounf", ["/repo"]],
    ["delft3d gen/flow.mdf", ["/repo"]],
    ["python3 telemac2d.py gen/river.cas", ["/repo"]],
    ["telemac3d gen/estuary.cas", ["/repo"]],
    ["tomawac gen/waves.cas", ["/repo"]],
    ["xbeach gen/params.txt", ["/repo"]],
    ["gotm gen/gotm.yaml", ["/repo"]],
    ["glm gen/glm.nml", ["/repo"]],
    ["tuflow gen/flood.tcf", ["/repo"]],
    ["lisflood gen/flood.par", ["/repo"]],
    ["swmm5 gen/city.inp gen/city.rpt gen/city.out", ["/repo/gen/city.rpt", "/repo/gen/city.out"]],
    ["swmm5 gen/city.inp gen/city.rpt", ["/repo/gen/city.rpt"]],
    ["runswmm gen/city.inp gen/city.rpt gen/city.out", ["/repo/gen/city.rpt", "/repo/gen/city.out"]],
    ["runepanet gen/network.inp gen/network.rpt gen/network.out", ["/repo/gen/network.rpt", "/repo/gen/network.out"]],
    ["runepanet gen/network.inp gen/network.rpt", ["/repo/gen/network.rpt"]],
    ["swatplus", ["/repo"]],
    ["mizuroute gen/control.txt", ["/repo"]],
    ["wflow gen/wflow.toml", ["/repo"]],
    ["mf6", ["/repo"]],
    ["mf6 -v", []],
    ["mf2005 gen/aquifer.nam", ["/repo/gen/aquifer.lst"]],
    ["mt3dusgs gen/plume.nam", ["/repo/gen/plume.out"]],
    ["modpath gen/particles.mpn", ["/repo/gen/particles.mpend"]],
    ["pflotran -pflotranin gen/plume.in", ["/repo"]],
    ["tough2 gen/geothermal.inp", ["/repo"]],
    ["wasp gen/lake.inp", ["/repo"]],
    ["efdc gen/efdc.inp", ["/repo"]],
    ["RadxConvert -params gen/radx.params -outdir gen/radar", ["/repo/gen/radar"]],
    ["Radx2Grid -params gen/radx.params -outpath gen/grid.nc", ["/repo/gen/grid.nc"]],
    ["RadxConvert -params gen/radx.params", []],
    ["RadxPrint -params gen/radx.params -f gen/sweep.nc", []],
    ["ncl gen/plot.ncl", []],
    ["grads -lbc 'run gen/plot.gs'", []],
    ["ferret -script gen/plot.jnl", []],
    ["panoply gen/fcst.nc", []],
    ["ncview gen/fcst.nc", []],
    ["metview gen/plot.py", []],
    ["cylc play gen/suite", []],
    ["rose suite-run", []],
    ["metplus -c gen/metplus.conf", []],
    ["parflow gen/flow.tcl", []],
    ["conda run -n wx grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met", ["/repo/gen/met"]],
    ["xvfb-run -a -e gen/xvfb.err panoply gen/fcst.nc", ["/repo/gen/xvfb.err"]],
    ["timeout 600 grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met", ["/repo/gen/met"]],
    ["grid_stat --help", []],
    ["wrf.exe --version", []],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig -outdir gen/met --dry-run", []],
    ["constructor gen/fcst.grb2 gen/met", []],
    ["toString gen/fcst.grb2 gen/met", []],
    ["__proto__ gen/fcst.grb2 gen/met", []],
    ["hasOwnProperty gen/fcst.grb2 gen/met", []],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig --constructor gen/met", ["/repo"]],
    ["grid_stat gen/fcst.grb2 gen/obs.grb2 GridStatConfig --toString gen/met", ["/repo"]],
    ["pnpm run forecast", []],
    ["tc qdisc show", []],
    ["tc qdisc add dev eth0 root netem delay 100ms", []],
    ["mode con: cols=80", []],
    ["real gen/namelist.input", []],
    ["terrain gen/regcm.in", []],
    ["matrix -isrm.bin -oSRM_cdump -y43.0 -x-75.0 -ms", []],
    ["./tc.exe", ["/repo"]],
    ["tc.exe", ["/repo"]],
    ["mpirun -np 4 ./tc.exe", ["/repo"]],
    ["mode.exe gen/fcst.grb2 gen/obs.grb2 MODEConfig -outdir gen/met", ["/repo/gen/met"]],
    ["echo wrf.exe", []],
    ["ls gen", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
