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

describe("shellWrites hpc-scheduler", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("sbatch -o gen/job.out run.sh", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("sbatch --output=gen/job.out --error=gen/job.err run.sh", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("sbatch -ogen/job.out -egen/job.err run.sh", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("sbatch --output gen/job-%j.out run.sh", "/repo")).toEqual(["/repo/gen/job-%j.out"]);
    expect(shellWrites("qsub -o gen/job.out -e gen/job.err run.sh", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("qsub -q batch -o gen/job.out run.sh", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("bsub -o gen/job.out -e gen/job.err ./run", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("bsub -q normal -o gen/job.out ./run", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("msub -o gen/job.out -e gen/job.err run.sh", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("oarsub -O gen/job.out -E gen/job.err ./run", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("flux batch --output=gen/job.out --error=gen/job.err run.sh", "/repo")).toEqual(["/repo/gen/job.out", "/repo/gen/job.err"]);
    expect(shellWrites("flux submit --output gen/job.out ./run", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("cd gen && sbatch -o job.out ../run.sh", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("sudo sbatch -o gen/job.out run.sh", "/repo")).toEqual(["/repo/gen/job.out"]);
    expect(shellWrites("sbatch --help", "/repo")).toEqual([]);
    expect(shellWrites("qsub -o - run.sh", "/repo")).toEqual([]);
    expect(shellWrites("sbatch -o /dev/null run.sh", "/repo")).toEqual([]);
    expect(shellWrites("bsub -o https://example.com/job.out ./run", "/repo")).toEqual([]);
    expect(shellWrites("sbatch -o $OUT run.sh", "/repo")).toEqual([]);
    expect(shellWrites("sbatch run.sh", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
