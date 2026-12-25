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

describe("shellWrites anvi'o programs", () => {
  it("counts the file an anvi'o program names in each option form", () => {
    expect(shellWrites("anvi-profile -c contigs.db -o gen/out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("anvi-gen-contigs-database -f contigs.fa -o gen/contigs.db", "/repo")).toEqual(["/repo/gen/contigs.db"]);
    expect(shellWrites("anvi-summarize -c contigs.db -p profile.db --output-dir gen/summary", "/repo")).toEqual(["/repo/gen/summary"]);
    expect(shellWrites("anvi-export-table -p profile.db --table t -o=gen/t.txt", "/repo")).toEqual(["/repo/gen/t.txt"]);
    expect(shellWrites("anvi-get-sequences-for-gene-calls -c contigs.db -ogen/genes.fa", "/repo")).toEqual(["/repo/gen/genes.fa"]);
    expect(shellWrites("anvi-gen-variability-profile -c contigs.db -p profile.db -O gen/var", "/repo")).toEqual(["/repo/gen/var"]);
    expect(shellWrites("anvi-export-locus -c contigs.db --output-dir=gen/locus", "/repo")).toEqual(["/repo/gen/locus"]);
    expect(shellWrites("anvi-export-locus -c contigs.db --fasta gen/locus.fa", "/repo")).toEqual(["/repo/gen/locus.fa"]);
    expect(shellWrites("sudo /usr/bin/anvi-script-reformat-fasta in.fa -o gen/out.fa", "/repo")).toEqual(["/repo/gen/out.fa"]);
    expect(shellWrites("env FOO=1 anvi-profile -c contigs.db --output gen/out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("cd gen && anvi-profile -c contigs.db -o out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("anvi-gen-genomes-storage -i list.txt -o gen/genomes.db --output-prefix gen/prefix", "/repo"))
      .toEqual(["/repo/gen/genomes.db", "/repo/gen/prefix"]);
  });

  it("does not count a run naming no new local file", () => {
    expect(shellWrites("anvi-profile --help", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db --list-collections", "/repo")).toEqual([]);
    expect(shellWrites("command -v anvi-profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-export-table -p profile.db --table t -o -", "/repo")).toEqual([]);
    expect(shellWrites("anvi-export-table -p profile.db -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("anvi-export-table -p profile.db -o https://example.com/t.txt", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o ~root/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -p gen/profile.db", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db --output-d gen/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -- -o gen/out", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
