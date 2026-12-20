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

// Option spellings follow the tools' own documentation: EnergyPlus -d/--output-directory (default the
// current directory), -w weather and -p/-s output naming
// (https://docs.idfkit.com/v25.1/essentials/using-energyplus/running-energyplus/), OpenStudio
// run -w workflow.osw filling the run/ directory beside the workflow
// (https://hub.docker.com/r/nrel/openstudio), GridLAB-D gridlabd model.glm with recorder files in the
// working directory (https://gridlab-d.readthedocs.io/en/docs/docs/2.0%20-%20New%20Users/Tutorial/2.2.1%20-%20Overview/),
// OpenDSS opendsscmd filename.dss running the script and exiting
// (https://opendss.epri.com/OpenDSSFPCBuild.html), OpenFAST openfast InputFile.fst generating an
// .out/.outb output file (https://openfast.readthedocs.io/en/v4.0.5/source/working.html#running-parametric-studies-and-design-load-cases-dlc),
// HAWC2 run on a .htc input with relative paths resolved from the working directory
// (https://hawc2.pages.windenergy.dtu.dk/documentation/hawc2-manual/03-getting_started.html), OPM Flow
// flow [OPTIONS] [ECL_DECK_FILENAME] with --output-dir for result files
// (https://manpages.debian.org/bookworm/libopm-simulators-bin/flow.1.en.html), and TRNSYS TrnEXE
// deck.dck leaving the deck's .lst beside it (https://pypi.org/project/trnrun/0.9.1/).
describe("shellWrites energy and power-system simulation tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file an energy or power-system simulation tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["energyplus -w gen/weather.epw -d gen/out gen/model.idf", ["/repo/gen/out"]],
    ["energyplus -w gen/weather.epw -r gen/model.idf", ["/repo"]],
    ["energyplus --output-directory=gen/out --weather gen/weather.epw gen/model.idf", ["/repo/gen/out"]],
    ["energyplus -dgen/out -p building -s C gen/model.idf", ["/repo/gen/out"]],
    ["energyplus", ["/repo"]],
    ["cd gen && energyplus model.idf", ["/repo/gen"]],
    ["energyplus -d $OUT gen/model.idf", []],
    ["energyplus -d https://example.com/out gen/model.idf", []],
    ["energyplus --convert-only gen/model.idf", ["/repo"]],
    ["openstudio run -w gen/workflow.osw", ["/repo/gen/run", "/repo/gen/out.osw"]],
    ["openstudio run --workflow gen/workflow.osw", ["/repo/gen/run", "/repo/gen/out.osw"]],
    ["openstudio --verbose run --debug -w workflow.osw", ["/repo/run", "/repo/out.osw"]],
    ["openstudio update -w gen/workflow.osw", ["/repo/gen/workflow.osw"]],
    ["openstudio measure --update gen/measures/led", ["/repo/gen/measures/led"]],
    ["openstudio list_measures", []],
    ["openstudio", []],
    ["trnexe gen/plant.dck /h", ["/repo/gen/plant.lst"]],
    ["TrnEXE64.exe gen/plant.dck", ["/repo/gen/plant.lst"]],
    ["trnsys gen/plant.trd", ["/repo/gen/plant.lst"]],
    ["expandobjects", ["/repo"]],
    ["readvarseso gen/eplusout.rvi", ["/repo"]],
    ["epmacro gen/model.imf", ["/repo/gen/model.idf"]],
    ["idfversionupdater gen/model.idf", ["/repo/gen/model.idf"]],
    ["bps -mode simulation -file gen/building.cfg", ["/repo"]],
    ["bps gen/notes.txt", []],
    ["eplaunch gen/model.idf", []],
    ["rpict -vp 0 0 1 gen/room.oct", []],
    ["oconv gen/room.rad", []],
    ["gridlabd gen/feeder.glm", ["/repo"]],
    ["gridlabd -o gen/feeder.out gen/feeder.glm", ["/repo/gen/feeder.out", "/repo"]],
    ["gridlabd --output=gen/feeder.out gen/feeder.glm", ["/repo/gen/feeder.out", "/repo"]],
    ["gridlabd -W gen/run gen/feeder.glm", ["/repo/gen/run"]],
    ["gridlabd -output gen/feeder.out gen/feeder.glm", ["/repo/gen/feeder.out", "/repo"]],
    ["gridlabd --validate", ["/repo/validate.txt"]],
    ["gridlabd fire_report -y=2014-2021 -u=PGE -s=CA -o=gen/fires.csv", ["/repo/gen/fires.csv"]],
    ["gridlabd --modhelp powerflow:node", []],
    ["gridlabd --example powerflow:node", []],
    ["gridlabd --globals", []],
    ["gridlabd", []],
    ["opendsscmd gen/feeder.dss", ["/repo"]],
    ["opendss gen/feeder.dss /nogui", ["/repo"]],
    ["opendsscmd -f gen/feeder.dss", ["/repo"]],
    ["opendsscmd", []],
    ["atp gen/line.atp", ["/repo/gen/line.lis", "/repo/gen/line.pl4"]],
    ["emtp gen/line.atp", ["/repo/gen/line.lis", "/repo/gen/line.pl4"]],
    ["tpbig gen/line.atp", ["/repo/gen/line.lis", "/repo/gen/line.pl4"]],
    ["atp gen/notes.txt", []],
    ["atp", []],
    ["pl42mat gen/line.pl4", ["/repo/gen/line.mat"]],
    ["atpdraw gen/line.acp", []],
    ["pscad gen/grid.pscx", []],
    ["openfast gen/turbine.fst", ["/repo/gen/turbine.out"]],
    ["mpirun -np 8 openfast gen/turbine.fst", ["/repo/gen/turbine.out"]],
    ["fast.farm gen/farm.fstf", ["/repo/gen/farm.out"]],
    ["openfast gen/notes.txt", []],
    ["openfast", []],
    ["turbsim gen/wind.inp", ["/repo/gen/wind.bts"]],
    ["turbsim", ["/repo/TurbSim.bts"]],
    ["aerodyn_driver gen/blade.dvr", ["/repo/gen/blade.out"]],
    ["beamdyn_driver gen/blade.dvr", ["/repo/gen/blade.out"]],
    ["hydrodyn_driver gen/platform.dvr", ["/repo/gen/platform.out"]],
    ["moordyn_driver gen/lines.dvr", ["/repo/gen/lines.out"]],
    ["hawc2 gen/turbine.htc", ["/repo"]],
    ["HAWC2MB.exe gen/turbine.htc", ["/repo"]],
    ["hawcstab2 gen/turbine.htc", ["/repo"]],
    ["hawc2 gen/notes.txt", []],
    ["flex5 gen/turbine.inp", ["/repo"]],
    ["bladed gen/turbine.prj", []],
    ["xfoil gen/airfoil.inp", []],
    ["flow gen/case.DATA", ["/repo/gen"]],
    ["flow gen/case.DATA --output-dir=gen/out", ["/repo/gen/out"]],
    ["mpirun -n 16 flow gen/case.DATA --output-dir gen/out", ["/repo/gen/out"]],
    ["flow --ecl-deck-file-name=gen/case.DATA", ["/repo/gen"]],
    ["flow_blackoil gen/case.DATA", ["/repo/gen"]],
    ["flow_comp gen/case.DATA --output-dir gen/out", ["/repo/gen/out"]],
    ["flow gen/notes.txt", []],
    ["flow", []],
    ["eclipse gen/case.DATA", ["/repo/gen/case.PRT"]],
    ["eclipse gen/notes.txt", []],
    ["frontsim gen/case.DATA", ["/repo/gen/case.PRT"]],
    ["intersect gen/case.DATA", ["/repo/gen/case.PRT"]],
    ["imex -f gen/case.dat", ["/repo/gen/case.out"]],
    ["gem gen/case.dat", ["/repo/gen/case.out"]],
    ["stars -f gen/case.dat -wd gen/out", ["/repo/gen/out"]],
    ["gem", []],
    ["stars gen/notes.txt", []],
    ["waiwera gen/geothermal.json", ["/repo/gen/geothermal.h5"]],
    ["waiwera gen/notes.txt", []],
    ["petrel gen/field.pet", []],
    ["uo run --feature gen/feature.json --scenario gen/scenario.csv", ["/repo"]],
    ["uo process --default --feature gen/feature.json --scenario gen/scenario.csv", ["/repo"]],
    ["uo opendss --feature gen/feature.json --scenario gen/scenario.csv", ["/repo"]],
    ["urbanopt run --config gen/config.json", ["/repo"]],
    ["uo gen/notes.txt", []],
    ["uo run", []],
    ["omc -s gen/Plant.mo", ["/repo"]],
    ["omc gen/run.mos", []],
    ["omc -i", []],
    ["psse34 gen/grid.sav", []],
    ["powerfactory gen/grid.pfd", []],
    ["etap gen/plant.oti", []],
    ["cyme gen/feeder.cym", []],
    ["pandapower gen/grid.py", []],
    ["sam gen/pv.lk", []],
    ["pvsyst gen/pv.prj", []],
    ["homerpro gen/microgrid.homer", []],
    ["leap gen/plan.leap", []],
    ["plexos gen/market.xml", []],
    ["windpro gen/farm.wpo", []],
    ["qblade gen/turbine.qpr", []],
    ["orcaflex gen/mooring.dat", []],
    ["aspenplus gen/plant.apw", []],
    ["hysys gen/plant.hsc", []],
    ["dwsim gen/plant.dwxml", []],
    ["dymola gen/plant.mo", []],
    ["refprop gen/fluid.fld", []],
    ["conda run -n energy energyplus -d gen/out gen/model.idf", ["/repo/gen/out"]],
    ["srun --output=gen/grid.log -n 16 gridlabd gen/feeder.glm", ["/repo/gen/grid.log", "/repo"]],
    ["xvfb-run -a -e gen/xvfb.err openstudioapp gen/model.osm", ["/repo/gen/xvfb.err"]],
    ["timeout 3600 energyplus -d gen/out gen/model.idf", ["/repo/gen/out"]],
    ["uvx turbsim gen/wind.inp", ["/repo/gen/wind.bts"]],
    ["python3 turbsim.py gen/wind.inp", ["/repo/gen/wind.bts"]],
    ["energyplus --help", []],
    ["gridlabd --version", []],
    ["openfast /h", []],
    ["energyplus -d gen/out gen/model.idf --dry-run", []],
    ["constructor gen/model.idf", []],
    ["toString gen/feeder.glm", []],
    ["__proto__ gen/case.DATA", []],
    ["hasOwnProperty gen/turbine.fst", []],
    ["energyplus -d gen/out --constructor gen/other gen/model.idf", ["/repo/gen/out"]],
    ["gridlabd --toString gen/other gen/feeder.glm", ["/repo"]],
    ["pnpm run simulate", []],
    ["echo energyplus", []],
    ["ls gen", []],
    ["cat gen/model.idf", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
