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

describe("fix(guard): count the file a molecular-dynamics engine writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("pmemd -O -i md.in -o gen/md.out -p top.prmtop -c in.rst", "/repo")).toEqual(["/repo/gen/md.out"]);
    expect(shellWrites("pmemd -O -i md.in -o gen/md.out -r gen/md.rst -x gen/md.nc", "/repo")).toEqual(["/repo/gen/md.out", "/repo/gen/md.rst", "/repo/gen/md.nc"]);
    expect(shellWrites("sander -O -i min.in -o gen/min.out -r gen/min.rst", "/repo")).toEqual(["/repo/gen/min.out", "/repo/gen/min.rst"]);
    expect(shellWrites("sander -O -i md.in -o gen/md.out -inf gen/md.info", "/repo")).toEqual(["/repo/gen/md.out", "/repo/gen/md.info"]);
    expect(shellWrites("charmm -i run.inp -o gen/run.out", "/repo")).toEqual(["/repo/gen/run.out"]);
    expect(shellWrites("charmm -o gen/run.out -i run.inp", "/repo")).toEqual(["/repo/gen/run.out"]);
    expect(shellWrites("cpptraj -i analysis.in -o gen/analysis.log", "/repo")).toEqual(["/repo/gen/analysis.log"]);
    expect(shellWrites("cd gen && pmemd -O -i ../md.in -o md.out -r md.rst", "/repo")).toEqual(["/repo/gen/md.out", "/repo/gen/md.rst"]);
    expect(shellWrites("sudo sander -O -i md.in -o gen/md.out", "/repo")).toEqual(["/repo/gen/md.out"]);
    expect(shellWrites("pmemd --help", "/repo")).toEqual([]);
    expect(shellWrites("charmm -i run.inp -o -", "/repo")).toEqual([]);
    expect(shellWrites("sander -O -i md.in -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("pmemd -O -i md.in -o https://example.com/md.out", "/repo")).toEqual([]);
    expect(shellWrites("charmm -i run.inp -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("pmemd -O -i md.in", "/repo")).toEqual([]);
  });
});
