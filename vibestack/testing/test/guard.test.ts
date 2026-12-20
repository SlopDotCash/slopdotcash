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

// Option spellings follow the tools' own documentation: OpenFOAM solvers take -case dir instead of
// the cwd and fill the case with time directories (https://manpages.debian.org/unstable/openfoam/overSimpleFoam.1.en.html),
// SU2 modules run as SU2_CFD config.cfg and write restart/solution files
// (https://su2code.github.io/docs/Execution/), Abaqus job= names every file the analysis generates
// (https://abaqus.uclouvain.be/English/SIMACAEEXCRefMap/simaexc-c-analysisproc.htm), COMSOL batch
// -inputfile/-outputfile/-batchlog, overwriting the input when no output is named
// (https://doc.comsol.com/6.1/doc/com.comsol.help.comsol/comsol_ref_running.37.32.html), CalculiX
// ccx jobname reads jobname.inp and writes jobname.dat/.frd
// (https://web.mit.edu/calculix_v2.7/CalculiX/ccx_2.7/doc/ccx/node160.html), FEBio -i/-p/-o
// (https://help.febio.org/docs/FEBioUser-4-9/UM49-Section-2.3.html), and Dakota -input/-output/-error
// (https://snl-dakota.github.io/docs/6.24.0/users/usingdakota/running/commandline.html).
describe("shellWrites CFD, structural and engineering-simulation tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a CFD, structural or engineering-simulation tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["simpleFoam -case gen/wing", ["/repo/gen/wing"]],
    ["simpleFoam", ["/repo"]],
    ["cd gen/wing && simpleFoam", ["/repo/gen/wing"]],
    ["pimpleFoam -case gen/wing -parallel", ["/repo/gen/wing"]],
    ["mpirun -np 8 pimpleFoam -parallel -case gen/wing", ["/repo/gen/wing"]],
    ["srun --output=gen/foam.log -n 32 simpleFoam -case gen/wing", ["/repo/gen/foam.log", "/repo/gen/wing"]],
    ["interFoam -case=gen/dam", ["/repo/gen/dam"]],
    ["rhoSimpleFoam -case gen/nozzle", ["/repo/gen/nozzle"]],
    ["chtMultiRegionFoam -case gen/heat", ["/repo/gen/heat"]],
    ["buoyantPimpleFoam -case gen/room", ["/repo/gen/room"]],
    ["potentialFoam -case gen/wing -writephi", ["/repo/gen/wing"]],
    ["foamRun -solver simpleFoam -case gen/wing", ["/repo/gen/wing"]],
    ["simpleFoam -case gen/wing -dry-run", []],
    ["simpleFoam -case $CASE", []],
    ["simpleFoam -case https://example.com/wing", []],
    ["blockMesh -case gen/wing", ["/repo/gen/wing"]],
    ["snappyHexMesh -case gen/wing -overwrite", ["/repo/gen/wing"]],
    ["decomposePar -case gen/wing", ["/repo/gen/wing"]],
    ["reconstructPar -case gen/wing -latestTime", ["/repo/gen/wing"]],
    ["foamToVTK -case gen/wing", ["/repo/gen/wing"]],
    ["postProcess -case gen/wing -func wallShearStress", ["/repo/gen/wing"]],
    ["topoSet -case gen/wing", ["/repo/gen/wing"]],
    ["setFields -case gen/wing", ["/repo/gen/wing"]],
    ["transformPoints -case gen/wing -scale (2 2 2)", ["/repo/gen/wing"]],
    ["fluentMeshToFoam gen/wing.msh -case gen/wing", ["/repo/gen/wing"]],
    ["checkMesh -case gen/wing", []],
    ["checkMesh -case gen/wing -writeAllFields", ["/repo/gen/wing"]],
    ["surfaceCheck gen/wing.stl", []],
    ["foamDictionary gen/wing/system/controlDict -entry endTime", []],
    ["foamDictionary gen/wing/system/controlDict -set 'endTime 10'", ["/repo/gen/wing/system/controlDict"]],
    ["surfaceConvert gen/wing.stl gen/wing.vtk", ["/repo/gen/wing.vtk"]],
    ["surfaceTransformPoints gen/wing.stl gen/wing2.stl", ["/repo/gen/wing2.stl"]],
    ["SU2_CFD gen/wing.cfg", ["/repo"]],
    ["mpirun -n 8 SU2_CFD gen/wing.cfg", ["/repo"]],
    ["SU2_DEF gen/wing.cfg", ["/repo"]],
    ["SU2_SOL gen/wing.cfg", ["/repo"]],
    ["SU2_CFD -d", []],
    ["code_saturne create --case gen/pipe", ["/repo/gen/pipe"]],
    ["code_saturne run --case gen/pipe", ["/repo/gen/pipe"]],
    ["code_saturne gui", []],
    ["converge", ["/repo"]],
    ["nekrs --setup gen/channel.par", ["/repo"]],
    ["cfx5solve -def gen/flow.def", ["/repo"]],
    ["cfx5solve -def gen/flow.def -initial gen/flow.res", ["/repo"]],
    ["acusolve -pb gen/wing -inp gen/wing.inp", ["/repo"]],
    ["fluent 3ddp -g -t4 -i gen/run.jou", []],
    ["starccm+ -batch gen/macro.java gen/wing.sim", []],
    ["cfx5pre -batch gen/pre.ccl", []],
    ["abaqus job=beam input=gen/beam.inp cpus=4 interactive", ["/repo"]],
    ["abaqus job=crash datacheck", ["/repo"]],
    ["abaqus fetch job=beam", ["/repo/beam.inp"]],
    ["abaqus cae noGUI=gen/build.py", []],
    ["abaqus python gen/post.py", []],
    ["abaqus help", []],
    ["mapdl -b -i gen/model.inp -o gen/solution.out", ["/repo/gen/solution.out", "/repo"]],
    ["ansys251 -b -j beam -i gen/beam.dat -o gen/beam.out", ["/repo/gen/beam.out", "/repo"]],
    ["mapdl -b -dir gen/run -i gen/model.inp -o gen/solution.out", ["/repo/gen/solution.out", "/repo/gen/run"]],
    ["mapdl", []],
    ["comsol batch -inputfile gen/heat.mph -outputfile gen/heat-out.mph -batchlog gen/heat.log", ["/repo/gen/heat-out.mph", "/repo/gen/heat.log"]],
    ["comsol batch -inputfile gen/heat.mph", ["/repo/gen/heat.mph"]],
    ["comsolbatch -inputfile gen/heat.mph -outputfile gen/heat-out.mph", ["/repo/gen/heat-out.mph"]],
    ["comsol compile gen/Model.java", ["/repo/gen/Model.class"]],
    ["comsol mphserver", []],
    ["lsdyna i=gen/crash.k ncpu=4", ["/repo"]],
    ["mpirun -np 36 mppdyna i=gen/crash.k jobid=crash", ["/repo"]],
    ["lsdyna i=gen/crash.k o=gen/crash.out", ["/repo", "/repo/gen/crash.out"]],
    ["ccx gen/beam", ["/repo/gen/beam.dat", "/repo/gen/beam.frd"]],
    ["ccx -i gen/beam", ["/repo/gen/beam.dat", "/repo/gen/beam.frd"]],
    ["febio4 -i gen/tissue.feb -p gen/tissue.xplt -o gen/tissue.log", ["/repo/gen/tissue.xplt", "/repo/gen/tissue.log"]],
    ["febio4 -i gen/tissue.feb", ["/repo/gen/tissue.xplt", "/repo/gen/tissue.log"]],
    ["nastran gen/beam.bdf", ["/repo/gen/beam.f06"]],
    ["optistruct gen/bracket.fem", ["/repo/gen/bracket.out"]],
    ["radioss -i gen/crash_0000.rad", ["/repo"]],
    ["starter_linux64_gf -i gen/crash_0000.rad", ["/repo"]],
    ["engine_linux64_gf -i gen/crash_0001.rad", ["/repo"]],
    ["pamcrash -inp gen/crash.pc -outdir gen/out", ["/repo/gen/out"]],
    ["pamcrash -inp gen/crash.pc", ["/repo"]],
    ["madymo gen/occupant.xml", ["/repo"]],
    ["marc -j gen/beam -v no", ["/repo/gen/beam.out"]],
    ["elmersolver gen/heat.sif", ["/repo"]],
    ["ElmerGrid 14 2 gen/mesh.unv -out gen/meshdir", ["/repo/gen/meshdir"]],
    ["ElmerGrid 14 2 gen/mesh.unv", ["/repo/gen/mesh"]],
    ["getdp gen/motor.pro -solve Analysis", ["/repo/gen/motor.res"]],
    ["as_run gen/beam.export", ["/repo"]],
    ["actran -i gen/cabin.edat", ["/repo"]],
    ["adams2024_1 ru-solver gen/suspension.acf", ["/repo"]],
    ["adams view", []],
    ["motionsolve gen/suspension.xml", ["/repo"]],
    ["carsim gen/vehicle.par", ["/repo"]],
    ["magmasoft gen/casting.def", ["/repo"]],
    ["procast gen/casting.p.dat", ["/repo"]],
    ["deform3d gen/forging.key", ["/repo"]],
    ["pamstamp gen/panel.pc", ["/repo"]],
    ["moldex3d gen/mould.mfe", ["/repo"]],
    ["rocky gen/chute.rocky", ["/repo"]],
    ["dakota -input gen/study.in -output gen/study.out -error gen/study.err", ["/repo", "/repo/gen/study.out", "/repo/gen/study.err"]],
    ["dakota gen/study.in", ["/repo"]],
    ["dakota -help", []],
    ["paraview gen/wing.foam", []],
    ["tecplot -b gen/plot.mcr", []],
    ["ensight gen/wing.case", []],
    ["lsprepost c=gen/post.cfile", []],
    ["cgx -b gen/model.fbd", []],
    ["hypermesh -batch gen/mesh.tcl", []],
    ["patran -sfp gen/model.ses", []],
    ["pointwise -b gen/mesh.glf", []],
    ["salome -t gen/build.py", []],
    ["freefem++ -nw gen/heat.edp", []],
    ["runwb2 -B -F gen/project.wbpj -R gen/update.wbjn", []],
    ["flac3d gen/slope.f3dat", []],
    ["conda run -n eng simpleFoam -case gen/wing", ["/repo/gen/wing"]],
    ["xvfb-run -a -e gen/xvfb.err paraview gen/wing.foam", ["/repo/gen/xvfb.err"]],
    ["timeout 3600 simpleFoam -case gen/wing", ["/repo/gen/wing"]],
    ["uvx dakota -input gen/study.in -output gen/study.out", ["/repo", "/repo/gen/study.out"]],
    ["simpleFoam --help", []],
    ["SU2_CFD --version", []],
    ["constructor gen/wing.cfg", []],
    ["toString gen/wing.cfg", []],
    ["__proto__ gen/wing.cfg", []],
    ["hasOwnProperty gen/wing.cfg", []],
    ["comsol batch -inputfile gen/heat.mph --constructor gen/out.mph", ["/repo/gen/heat.mph"]],
    ["comsol batch -inputfile gen/heat.mph --toString gen/out.mph", ["/repo/gen/heat.mph"]],
    ["icoFoam -case gen/cavity", ["/repo/gen/cavity"]],
    ["reactingFoam -case gen/flame", ["/repo/gen/flame"]],
    ["multiphaseEulerFoam -case gen/bubble", ["/repo/gen/bubble"]],
    ["simpleFoam -case gen/wing -region fluid", ["/repo/gen/wing"]],
    ["blockMesh", ["/repo"]],
    ["foamToEnsight -case gen/wing", ["/repo/gen/wing"]],
    ["mergeMeshes -case gen/wing gen/wing2", ["/repo/gen/wing"]],
    ["splitMeshRegions -case gen/wing -cellZones", ["/repo/gen/wing"]],
    ["SU2_GEO gen/wing.cfg", ["/repo"]],
    ["SU2_CFD", []],
    ["code_saturne run", ["/repo"]],
    ["powerflow gen/vehicle.cfg", ["/repo"]],
    ["flow3d gen/casting.inp", ["/repo"]],
    ["abaqus make library=gen/umat.f", ["/repo"]],
    ["abaqus", []],
    ["comsol -np 4 batch -inputfile gen/heat.mph -outputfile gen/heat-out.mph", ["/repo/gen/heat-out.mph"]],
    ["comsol", []],
    ["lsdyna", []],
    ["ccx", []],
    ["febio4 -i gen/tissue.feb -pgen/tissue.xplt", ["/repo/gen/tissue.xplt", "/repo/gen/tissue.log"]],
    ["nastran gen/beam.bdf scratch=yes", ["/repo/gen/beam.f06"]],
    ["getdp gen/motor.pro -solve Analysis -o gen/motor.res", ["/repo/gen/motor.res"]],
    ["adams solver gen/suspension.acf", ["/repo"]],
    ["simpack gen/vehicle.spck", ["/repo"]],
    ["forge gen/forging.for", ["/repo"]],
    ["forge forging.for", ["/repo"]],
    ["forge test", []],
    ["forge build", []],
    ["forge -vvv test", []],
    ["forge script gen/Deploy.s.sol", []],
    ["forge fmt", []],
    ["forge --root gen/contracts test", []],
    ["forge", []],
    ["elmersolver", []],
    ["elmersolver -v", []],
    ["nekrs", []],
    ["simpack", []],
    ["polyflow", []],
    ["dytran", []],
    ["cm", []],
    ["cm status", []],
    ["cm gen/testrun", ["/repo"]],
    ["impact", []],
    ["impact gen/model.in", ["/repo"]],
    ["magma", []],
    ["magma gen/script.m", []],
    ["magma gen/casting.def", ["/repo"]],
    ["converge gen/case", ["/repo"]],
    ["autoform gen/panel.afd", ["/repo"]],
    ["edem gen/chute.dem", ["/repo"]],
    ["dakota -i gen/study.in -o gen/study.out", ["/repo", "/repo/gen/study.out"]],
    ["hyperview gen/beam.h3d", []],
    ["visit -cli -s gen/plot.py", []],
    ["simpleFoam --constructor gen/wing", ["/repo"]],
    ["pnpm run simulate", []],
    ["echo simpleFoam", []],
    ["ls gen", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
