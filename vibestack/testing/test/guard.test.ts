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

describe("shellWrites chemistry tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a chemistry or molecular-simulation tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["obabel gen/in.sdf -O gen/out.smi", ["/repo/gen/out.smi"]],
    ["obabel gen/in.sdf -osmi -O gen/out.smi", ["/repo/gen/out.smi"]],
    ["obabel -ixyz gen/in.aa -opdb -Ogen/out.bb", ["/repo/gen/out.bb"]],
    ["obabel gen/in.smi -O gen/out.sdf --gen3d --title ligand", ["/repo/gen/out.sdf"]],
    ["babel gen/in.xyz gen/out.pdb", ["/repo/gen/out.pdb"]],
    ["obabel gen/a.xyz gen/b.sdf -O gen/all.smi", ["/repo/gen/all.smi"]],
    ["obabel gen/in.sdf -osmi", []],
    ["obabel -L formats", []],
    ["obabel -V", []],
    ["molconvert sdf gen/in.mol -o gen/out.sdf", ["/repo/gen/out.sdf"]],
    ["molconvert sdf gen/in.mol", []],
    ["standardize gen/in.mol -o gen/out.mol -c gen/config.xml", ["/repo/gen/out.mol"]],
    ["indigo-depict gen/in.mol gen/out.png", ["/repo/gen/out.png"]],
    ["antechamber -i gen/in.mol2 -o gen/out.mol2 -fi mol2 -fo mol2 -c bcc -nc 0 -s 2", ["/repo/gen/out.mol2"]],
    ["parmchk2 -i gen/in.mol2 -o gen/out.frcmod -f mol2 -s gaff2", ["/repo/gen/out.frcmod"]],
    ["pdb4amber -i gen/in.pdb -o gen/out.pdb --reduce --dry", ["/repo/gen/out.pdb"]],
    ["mk_prepare_ligand.py -i gen/ligand.sdf -o gen/ligand.pdbqt", ["/repo/gen/ligand.pdbqt"]],
    ["python3 mk_prepare_ligand.py -i gen/ligand.sdf -o gen/ligand.pdbqt", ["/repo/gen/ligand.pdbqt"]],
    ["mk_prepare_receptor.py --read_pdb gen/receptor.pdb -o gen/receptor_prepared -p", ["/repo/gen/receptor_prepared"]],
    ["prepare_ligand4.py -l gen/ligand.sdf -o gen/ligand.pdbqt -A hydrogens", ["/repo/gen/ligand.pdbqt"]],
    ["prepare_receptor4.py -r gen/receptor.pdb -o gen/receptor.pdbqt -A hydrogens -U nphs", ["/repo/gen/receptor.pdbqt"]],
    ["prepare_gpf4.py -l gen/ligand.pdbqt -r gen/receptor.pdbqt -o gen/grid.gpf", ["/repo/gen/grid.gpf"]],
    ["prepare_dpf4.py -l gen/ligand.pdbqt -r gen/receptor.pdbqt -o gen/dock.dpf", ["/repo/gen/dock.dpf"]],
    ["ligprep -imae gen/in.mae -omae gen/out.mae -epik -ph 7.4 -pht 2 -s 32", ["/repo/gen/out.mae"]],
    ["epik -imae gen/in.mae -omae gen/out.mae -ph 7.4 -pht 2 -ms 32", ["/repo/gen/out.mae"]],
    ["structconvert gen/in.mae gen/out.pdb", ["/repo/gen/out.pdb"]],
    ["jaguar run gen/run.in", ["/repo/gen/run.out"]],
    ["acpype -i gen/ligand.mol2 -b ligand -o gmx -n 0 -a gaff2 -c bcc", ["/repo/ligand.acpype"]],
    ["acpype --input gen/heptane.mol --basename heptane --net_charge 0 --outtop gmx", ["/repo/heptane.acpype"]],
    ["acpype -p gen/topol.top -x gen/conf.gro -b ligand", ["/repo/ligand.acpype"]],
    ["LigParGen -i gen/in.mol -n ligand -o 0 -c 0 -r CM1A", ["/repo/ligand"]],
    ["moltemplate.sh gen/system.lt", ["/repo/gen/system.data"]],
    ["atomsk gen/in.lmp gen/out.xyz", ["/repo/gen/out.xyz"]],
    ["atomsk --create fcc 4.05 gen/Al.xsf", ["/repo/gen/Al.xsf"]],
    ["atomsk gen/in.xsf --duplicate 2 2 2 gen/big.xsf", ["/repo/gen/big.xsf"]],
    ["ase convert gen/in.xyz gen/out.cif", ["/repo/gen/out.cif"]],
    ["ase build -x fcc -a 4.05 Al gen/Al.xyz", ["/repo/gen/Al.xyz"]],
    ["ase info gen/in.xyz", []],
    ["phonopy --dim=\"2 2 2\" -c gen/POSCAR", ["/repo/SPOSCAR"]],
    ["phonopy --save gen/phonopy.yaml", ["/repo/phonopy.yaml"]],
    ["wannier90.x gen/si", ["/repo/gen/si.wout"]],
    ["wannier90.x -pp gen/si", ["/repo/gen/si.nnkp"]],
    ["postw90.x gen/si", ["/repo/gen/si.wpout"]],
    ["cubegen 0 mo=homo gen/run.fchk gen/homo.cube 80 h", ["/repo/gen/homo.cube"]],
    ["formchk gen/run.chk gen/run.fchk", ["/repo/gen/run.fchk"]],
    ["formchk gen/run.chk", ["/repo/gen/run.fchk"]],
    ["unfchk gen/run.fchk gen/run.chk", ["/repo/gen/run.chk"]],
    ["orca_2mkl gen/run -molden", ["/repo/gen/run.molden.input"]],
    ["g16 gen/run.gjf", ["/repo/gen/run.log"]],
    ["g09 gen/run.com", ["/repo/gen/run.log"]],
    ["orca gen/run.inp", ["/repo/gen/run.gbw"]],
    ["qchem gen/run.in gen/run.out", ["/repo/gen/run.out"]],
    ["qchem -p 4 gen/run.in gen/run.out gen/scratch", ["/repo/gen/run.out", "/repo/gen/scratch"]],
    ["psi4 gen/run.dat gen/run.out", ["/repo/gen/run.out"]],
    ["psi4 -i gen/run.dat -o gen/run.out -n 4", ["/repo/gen/run.out"]],
    ["psi4 gen/run.dat", ["/repo/output.dat"]],
    ["molpro -d gen/scratch gen/run.inp", ["/repo/gen/run.out", "/repo/gen/scratch"]],
    ["dalton gen/run.dal gen/run.mol", ["/repo/gen/run.out"]],
    ["dalton -o gen/run.out gen/run.dal gen/run.mol", ["/repo/gen/run.out"]],
    ["mopac gen/run.mop", ["/repo/gen/run.out", "/repo/gen/run.arc"]],
    ["xtb gen/in.xyz --gfn2 --opt", ["/repo/xtbopt.xyz"]],
    ["xtb gen/in.xyz --hess", ["/repo/hessian"]],
    ["xtb gen/in.xyz --md --input gen/md.inp", ["/repo/xtb.trj"]],
    ["xtb gen/in.xyz --namespace gen/run --opt", ["/repo/gen/run.xtbopt.xyz"]],
    ["xtb gen/in.xyz --chrg 0 --uhf 0", ["/repo/xtbrestart"]],
    ["xtb --version", []],
    ["crest gen/in.xyz --gfn2 --alpb water", ["/repo/crest_best.xyz"]],
    ["crest --cregen gen/conformers.xyz --ewin 6", ["/repo/crest_ensemble.xyz"]],
    ["cp2k.psmp -i gen/run.inp -o gen/run.out", ["/repo/gen/run.out"]],
    ["cp2k -i gen/run.inp", []],
    ["vasp_std", ["/repo/OUTCAR", "/repo/CONTCAR", "/repo/vasprun.xml"]],
    ["mpirun -np 4 vasp_std", ["/repo/OUTCAR", "/repo/CONTCAR", "/repo/vasprun.xml"]],
    ["castep.mpi gen/si", ["/repo/gen/si.castep"]],
    ["dftb+ gen/dftb_in.hsd", ["/repo/detailed.out"]],
    ["elk", ["/repo/INFO.OUT"]],
    ["crystal23 gen/run.d12", ["/repo/gen/run.out"]],
    ["yambo -i -F gen/yambo.in", ["/repo/gen/yambo.in"]],
    ["yambo -F gen/run.in -J gen/job", ["/repo/gen/job"]],
    ["p2y", ["/repo/SAVE"]],
    ["pw.x -in gen/run.in", []],
    ["abinit gen/run.abi", []],
    ["namd2 gen/run.namd", []],
    ["gmx grompp -f gen/md.mdp -c gen/conf.gro -p gen/topol.top -o gen/topol.tpr", ["/repo/gen/topol.tpr", "/repo/mdout.mdp"]],
    ["gmx grompp -f gen/md.mdp -c gen/conf.gro -p gen/topol.top", ["/repo/topol.tpr", "/repo/mdout.mdp"]],
    ["gmx grompp -f gen/md.mdp -c gen/conf.gro -o gen/topol.tpr -po gen/mdout.mdp -pp gen/processed.top -maxwarn 1", ["/repo/gen/topol.tpr", "/repo/gen/mdout.mdp", "/repo/gen/processed.top"]],
    ["gmx grompp -f gen/md.mdp -c gen/conf.gro -pp", ["/repo/topol.tpr", "/repo/mdout.mdp", "/repo/processed.top"]],
    ["gmx pdb2gmx -f gen/in.pdb -o gen/conf.gro -p gen/topol.top -i gen/posre.itp -ff amber99sb-ildn -water tip3p -ignh", ["/repo/gen/conf.gro", "/repo/gen/topol.top", "/repo/gen/posre.itp"]],
    ["gmx pdb2gmx -f gen/in.pdb -ignh", ["/repo/conf.gro", "/repo/topol.top", "/repo/posre.itp"]],
    ["gmx editconf -f gen/in.gro -o gen/box.gro -bt dodecahedron -d 1.0 -c", ["/repo/gen/box.gro"]],
    ["gmx solvate -cp gen/box.gro -cs spc216.gro -o gen/solv.gro -p gen/topol.top", ["/repo/gen/solv.gro", "/repo/gen/topol.top"]],
    ["gmx genion -s gen/ions.tpr -o gen/ions.gro -p gen/topol.top -pname NA -nname CL -neutral", ["/repo/gen/ions.gro", "/repo/gen/topol.top"]],
    ["gmx mdrun -s gen/topol.tpr -deffnm gen/run", ["/repo/gen/run"]],
    ["gmx mdrun -v -s gen/topol.tpr", ["/repo/md"]],
    ["mpirun -np 4 gmx_mpi mdrun -s gen/topol.tpr -deffnm gen/run -o gen/traj.trr -c gen/confout.gro", ["/repo/gen/confout.gro", "/repo/gen/traj.trr", "/repo/gen/run"]],
    ["gmx trjconv -f gen/traj.xtc -s gen/topol.tpr -o gen/fit.xtc -pbc mol -center", ["/repo/gen/fit.xtc"]],
    ["gmx trjcat -f gen/a.xtc gen/b.xtc -o gen/all.xtc", ["/repo/gen/all.xtc"]],
    ["gmx make_ndx -f gen/conf.gro -o gen/index.ndx", ["/repo/gen/index.ndx"]],
    ["gmx energy -f gen/ener.edr -o gen/energy.xvg", ["/repo/gen/energy.xvg"]],
    ["gmx energy -f gen/ener.edr", ["/repo/energy.xvg"]],
    ["gmx rms -f gen/traj.xtc -s gen/topol.tpr -o gen/rmsd.xvg -tu ns", ["/repo/gen/rmsd.xvg"]],
    ["gmx gyrate -f gen/traj.xtc -s gen/topol.tpr -o gen/gyrate.xvg", ["/repo/gen/gyrate.xvg"]],
    ["gmx sasa -f gen/traj.xtc -s gen/topol.tpr -o gen/sasa.xvg -oa gen/area.xvg", ["/repo/gen/sasa.xvg", "/repo/gen/area.xvg"]],
    ["gmx hbond -f gen/traj.xtc -s gen/topol.tpr -num gen/hbnum.xvg -a 30 -r 0.35", ["/repo/gen/hbnum.xvg"]],
    ["gmx mindist -f gen/traj.xtc -s gen/topol.tpr -od gen/mindist.xvg -pi", ["/repo/gen/mindist.xvg"]],
    ["gmx distance -f gen/traj.xtc -s gen/topol.tpr -select 'com of group Protein' -o gen/dist.xvg", ["/repo/gen/dist.xvg"]],
    ["gmx cluster -f gen/traj.xtc -s gen/topol.tpr -method gromos -cutoff 0.2 -o gen/clusters.pdb -g gen/cluster.log -dist gen/rmsd-dist.xvg", ["/repo/gen/clusters.pdb", "/repo/gen/cluster.log", "/repo/gen/rmsd-dist.xvg"]],
    ["gmx covar -f gen/traj.xtc -s gen/topol.tpr -o gen/eigenval.xvg -v gen/eigenvec.trr -ascii", ["/repo/gen/eigenval.xvg", "/repo/gen/eigenvec.trr"]],
    ["gmx anaeig -f gen/traj.xtc -s gen/topol.tpr -v gen/eigenvec.trr -proj gen/proj.xvg -first 1 -last 2", ["/repo/gen/proj.xvg"]],
    ["gmx sham -f gen/histo.xvg -o gen/gibbs.xvg -ls gen/landscape.xpm -ng 1", ["/repo/gen/gibbs.xvg", "/repo/gen/landscape.xpm"]],
    ["gmx wham -it gen/tpr-files.dat -if gen/pullf-files.dat -o gen/profile.xvg -hist gen/hist.xvg -unit kCal", ["/repo/gen/profile.xvg", "/repo/gen/hist.xvg"]],
    ["gmx bar -f gen/dhdl.xvg -o gen/bar.xvg -oi gen/barint.xvg -temp 300", ["/repo/gen/bar.xvg", "/repo/gen/barint.xvg"]],
    ["gmx select -f gen/conf.gro -s gen/topol.tpr -on gen/index.ndx -select 'group Protein'", ["/repo/gen/index.ndx"]],
    ["gmx dump -s gen/topol.tpr -om gen/md.mdp", ["/repo/gen/md.mdp"]],
    ["gmx check -f gen/traj.xtc", []],
    ["gmx dump -s gen/topol.tpr", []],
    ["gmx --version", []],
    ["grompp -f gen/md.mdp -c gen/conf.gro -o gen/topol.tpr", ["/repo/gen/topol.tpr", "/repo/mdout.mdp"]],
    ["lmp -in gen/run.in -log gen/run.log", ["/repo/gen/run.log"]],
    ["lmp_mpi -in gen/run.in", ["/repo/log.lammps"]],
    ["lmp -in gen/run.in -log none", []],
    ["mpiexec -n 8 lmp -in gen/run.in -log gen/run.log -screen none", ["/repo/gen/run.log"]],
    ["sander -O -i gen/md.in -o gen/md.out -p gen/topol.prmtop -c gen/conf.rst7 -r gen/md.rst7 -x gen/md.nc -inf gen/md.info", ["/repo/gen/md.out", "/repo/gen/md.rst7", "/repo/gen/md.info", "/repo/gen/md.nc"]],
    ["pmemd.cuda -O -i gen/md.in -p gen/topol.prmtop -c gen/conf.rst7", ["/repo/mdout", "/repo/restrt", "/repo/mdinfo"]],
    ["srun -n 4 -o gen/slurm.log pmemd.MPI -O -i gen/md.in -o gen/md.out -r gen/md.rst7 -inf gen/md.info", ["/repo/gen/slurm.log", "/repo/gen/md.out", "/repo/gen/md.rst7", "/repo/gen/md.info"]],
    ["cpptraj -p gen/topol.prmtop -i gen/analysis.in -o gen/analysis.log", ["/repo/gen/analysis.log"]],
    ["tleap -f gen/leap.in", ["/repo/leap.log"]],
    ["charmm -i gen/run.inp -o gen/run.out", ["/repo/gen/run.out"]],
    ["plumed sum_hills --hills gen/HILLS --outfile gen/fes.dat --mintozero", ["/repo/gen/fes.dat"]],
    ["plumed sum_hills --hills gen/HILLS", ["/repo/fes.dat"]],
    ["plumed driver --plumed gen/plumed.dat --mf_xtc gen/traj.xtc", []],
    ["pmx mutate -f gen/in.pdb -o gen/out.pdb --resid 42 --mutation ALA", ["/repo/gen/out.pdb"]],
    ["pmx gentop -p gen/topol.top -o gen/hybrid.top", ["/repo/gen/hybrid.top"]],
    ["pmx analyse -iA gen/dhdlA.xvg -iB gen/dhdlB.xvg -o gen/work.txt -oA gen/workA.txt -oB gen/workB.txt -w gen/overlap.png -t 300", ["/repo/gen/work.txt", "/repo/gen/workA.txt", "/repo/gen/workB.txt", "/repo/gen/overlap.png"]],
    ["catdcd -o gen/out.dcd -otype dcd gen/in.dcd", ["/repo/gen/out.dcd"]],
    ["mdconvert gen/in.dcd -o gen/out.h5 -t gen/top.pdb", ["/repo/gen/out.h5"]],
    ["pdb2pqr --ff=AMBER gen/in.pdb gen/out.pqr", ["/repo/gen/out.pqr"]],
    ["pdb2pqr --ff=AMBER --apbs-input --pdb-output=gen/out.pdb gen/in.pdb gen/out.pqr", ["/repo/gen/out.pqr", "/repo/gen/out.pdb", "/repo/gen/out.in"]],
    ["propka3 --pH 7.4 gen/in.pdb", ["/repo/gen/in.pka"]],
    ["mkdssp -i gen/in.pdb -o gen/out.dssp", ["/repo/gen/out.dssp"]],
    ["dssp gen/in.pdb gen/out.dssp", ["/repo/gen/out.dssp"]],
    ["naccess gen/in.pdb", ["/repo/gen/in.rsa"]],
    ["hbplus gen/in.pdb", ["/repo/gen/in.hb2"]],
    ["apbs gen/run.in", []],
    ["vina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --center_x -10 --center_y 5 --center_z 0 --size_x 20 --size_y 20 --size_z 20 --out gen/poses.pdbqt --log gen/vina.log --exhaustiveness 32", ["/repo/gen/poses.pdbqt", "/repo/gen/vina.log"]],
    ["vina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --config gen/box.txt", ["/repo/gen/ligand_out.pdbqt"]],
    ["vina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --score_only", []],
    ["qvina2 --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --out gen/poses.pdbqt", ["/repo/gen/poses.pdbqt"]],
    ["smina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --autobox_ligand gen/ligand.pdbqt --out gen/poses.pdbqt --minimize", ["/repo/gen/poses.pdbqt"]],
    ["gnina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --cnn_scoring rescore --out gen/poses.pdbqt --log gen/gnina.log", ["/repo/gen/poses.pdbqt", "/repo/gen/gnina.log"]],
    ["autodock_gpu --ffile gen/grid.fld --lfile gen/ligand.pdbqt --resnam gen/docked --nrun 100", ["/repo/gen/docked"]],
    ["autogrid4 -p gen/grid.gpf -l gen/grid.glg", ["/repo/gen/grid.glg"]],
    ["autodock4 -p gen/dock.dpf -l gen/dock.dlg", ["/repo/gen/dock.dlg"]],
    ["dock6 -i gen/dock.in -o gen/dock.out -v", ["/repo/gen/dock.out"]],
    ["rbdock -r gen/receptor.prm -p gen/dock.prm -n 50 -i gen/ligand.sd -o gen/docked -s 42", ["/repo/gen/docked"]],
    ["zdock -R gen/receptor.pdb -L gen/ligand.pdb -o gen/zdock.out -N 2000", ["/repo/gen/zdock.out"]],
    ["mark_sur gen/receptor.pdb gen/receptor_m.pdb", ["/repo/gen/receptor_m.pdb"]],
    ["rosetta_scripts -parser:protocol gen/protocol.xml -in:file:s gen/in.pdb -out:path:all gen/rosetta -out:suffix _rosetta -nstruct 10", ["/repo/gen/rosetta"]],
    ["relax -in:file:s gen/in.pdb -out:path:all gen/relaxed -out:file:scorefile gen/score.sc -nstruct 5", ["/repo/gen/relaxed", "/repo/gen/score.sc"]],
    ["colabfold_batch --num-recycle 3 --amber gen/in.fasta gen/predictions", ["/repo/gen/predictions"]],
    ["run_alphafold.py --fasta_paths=gen/in.fasta --output_dir=gen/predictions --model_preset=monomer", ["/repo/gen/predictions"]],
    ["dp train gen/input.json", ["/repo/model.ckpt", "/repo/lcurve.out"]],
    ["dp freeze -o gen/frozen.pb", ["/repo/gen/frozen.pb"]],
    ["dp freeze", ["/repo/frozen_model.pb"]],
    ["dp test -m gen/frozen.pb -s gen/data -d gen/detail -n 100", ["/repo/gen/detail"]],
    ["dp compress -i gen/frozen.pb -o gen/compressed.pb", ["/repo/gen/compressed.pb"]],
    ["mace_run_train --name=gen/mace --train_file=gen/train.xyz --valid_file=gen/valid.xyz --test_file=gen/test.xyz --device=cuda --ema", ["/repo/gen/mace.model"]],
    ["mace_eval_configs --configs gen/in.xyz --model gen/mace.model --output gen/out.xyz --device cuda", ["/repo/gen/out.xyz"]],
    ["chemprop train --data-path gen/data.csv --save-dir gen/model --task-type regression --epochs 30", ["/repo/gen/model"]],
    ["chemprop predict --test-path gen/test.csv --checkpoint-dir gen/model --preds-path gen/preds.csv", ["/repo/gen/preds.csv"]],
    ["chemprop_train --data_path gen/data.csv --save_dir gen/model --dataset_type regression", ["/repo/gen/model"]],
    ["conda run -n chem obabel gen/in.sdf -O gen/out.smi", ["/repo/gen/out.smi"]],
    ["uvx --from acpype acpype -i gen/ligand.mol2 -b ligand -o gmx", ["/repo/ligand.acpype"]],
    ["pnpm exec obabel gen/in.sdf -O gen/out.smi", ["/repo/gen/out.smi"]],
    ["pnpm run chem", []],
    ["obabel gen/in.sdf -O -", []],
    ["obabel gen/in.sdf -O $DEST", []],
    ["vina --receptor gen/receptor.pdbqt --ligand gen/ligand.pdbqt --out https://example.com/poses.pdbqt", []],
    ["gmx mdrun -s gen/topol.tpr -deffnm gen/run --dry-run", []],
    ["echo obabel gen/in.sdf -O gen/out.smi", []],
    ["cd gen && obabel in.sdf -O out.smi", ["/repo/gen/out.smi"]],
    ["constructor gen/out", []],
    ["toString gen/out", []],
    ["valueOf gen/out", []],
    ["hasOwnProperty gen/out", []],
    ["__proto__ gen/out", []],
    ["gmx constructor -o gen/out", []],
    ["gmx toString -o gen/out", []],
    ["gmx hasOwnProperty -o gen/out", []],
    ["gmx __proto__ -o gen/out", []],
    ["obabel gen/in.sdf --constructor=gen/out.smi", []],
    ["obabel gen/in.sdf --toString gen/out.smi -O gen/real.smi", ["/repo/gen/real.smi"]],
    ["gmx --constructor grompp -f gen/md.mdp -c gen/conf.gro -o gen/topol.tpr", ["/repo/gen/topol.tpr", "/repo/mdout.mdp"]],
    ["mpirun --constructor obabel gen/in.sdf -O gen/out.smi", ["/repo/gen/out.smi"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
