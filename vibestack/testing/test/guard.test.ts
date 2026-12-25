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

describe("fix(guard): count the file a molecular-docking tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("vina --receptor rec.pdbqt --ligand lig.pdbqt --out gen/docked.pdbqt", "/repo")).toEqual(["/repo/gen/docked.pdbqt"]);
    expect(shellWrites("vina --receptor rec.pdbqt --ligand lig.pdbqt --out gen/docked.pdbqt --log gen/vina.log", "/repo")).toEqual(["/repo/gen/docked.pdbqt", "/repo/gen/vina.log"]);
    expect(shellWrites("gnina -r rec.pdb -l lig.sdf -o gen/docked.sdf", "/repo")).toEqual(["/repo/gen/docked.sdf"]);
    expect(shellWrites("gnina --receptor rec.pdb --ligand lig.sdf --out=gen/docked.sdf", "/repo")).toEqual(["/repo/gen/docked.sdf"]);
    expect(shellWrites("smina -r rec.pdb -l lig.sdf -o gen/docked.sdf --log gen/smina.log", "/repo")).toEqual(["/repo/gen/docked.sdf", "/repo/gen/smina.log"]);
    expect(shellWrites("qvina2 --receptor rec.pdbqt --ligand lig.pdbqt --out gen/docked.pdbqt", "/repo")).toEqual(["/repo/gen/docked.pdbqt"]);
    expect(shellWrites("rbdock -i lig.sd -o gen/docked -p dock.prm", "/repo")).toEqual(["/repo/gen/docked"]);
    expect(shellWrites("cd gen && vina --receptor ../rec.pdbqt --ligand ../lig.pdbqt --out docked.pdbqt", "/repo")).toEqual(["/repo/gen/docked.pdbqt"]);
    expect(shellWrites("sudo gnina -r rec.pdb -l lig.sdf -o gen/docked.sdf", "/repo")).toEqual(["/repo/gen/docked.sdf"]);
    expect(shellWrites("vina --help", "/repo")).toEqual([]);
    expect(shellWrites("gnina -r rec.pdb -l lig.sdf -o -", "/repo")).toEqual([]);
    expect(shellWrites("smina -r rec.pdb -l lig.sdf -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("vina --receptor rec.pdbqt --ligand lig.pdbqt --out https://example.com/docked.pdbqt", "/repo")).toEqual([]);
    expect(shellWrites("qvina2 --receptor rec.pdbqt --ligand lig.pdbqt --out $OUT", "/repo")).toEqual([]);
    expect(shellWrites("vina --receptor rec.pdbqt --ligand lig.pdbqt", "/repo")).toEqual([]);
  });
});
