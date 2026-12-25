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
  it("counts the file or directory an anvi'o output option names", () => {
    expect(shellWrites("anvi-profile -c gen/contigs.db -o gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("anvi-gen-contigs-database -f gen.fa --output-db gen/contigs.db", "/repo")).toEqual(["/repo/gen/contigs.db"]);
    expect(shellWrites("anvi-export-sequences -c gen/contigs.db --fasta-output gen/seqs.fa", "/repo")).toEqual(["/repo/gen/seqs.fa"]);
    expect(shellWrites("anvi-export-sequences -c gen/contigs.db --fasta gen/seqs.fa", "/repo")).toEqual(["/repo/gen/seqs.fa"]);
    expect(shellWrites("anvi-summarize -p gen/profile.db --output-dir=gen/summary", "/repo")).toEqual(["/repo/gen/summary"]);
    expect(shellWrites("anvi-script-reformat-fasta gen.fa -o gen/out.fa", "/repo")).toEqual(["/repo/gen/out.fa"]);
    expect(shellWrites("anvi-gen-genomes-storage -e gen/list.txt -O gen/storage.db", "/repo")).toEqual(["/repo/gen/storage.db"]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -ogen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o=gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("anvi-export-functions -c gen/contigs.db --outfile gen/functions.txt", "/repo")).toEqual(["/repo/gen/functions.txt"]);
    expect(shellWrites("anvi-export-misc-data -p gen/profile.db --output-file-prefix gen/misc", "/repo")).toEqual(["/repo/gen/misc"]);
    expect(shellWrites("anvi-split -p gen/profile.db -c gen/contigs.db --output-prefix gen/split --fasta-output gen/split.fa", "/repo")).toEqual(["/repo/gen/split", "/repo/gen/split.fa"]);
    expect(shellWrites("sudo anvi-profile -c gen/contigs.db -o gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("env FOO=1 anvi-profile -c gen/contigs.db --out-dir gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("cd gen && anvi-profile -c contigs.db -o profile", "/repo")).toEqual(["/repo/gen/profile"]);
  });

  it("does not count anvi'o runs naming no new local file", () => {
    expect(shellWrites("anvi-profile --help", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile --list-collections -o gen/profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -p gen/profile.db", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o -", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o https://example.com/profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o $OUT/profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -o ~other/profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db --output-d gen/profile", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -- -o gen/profile", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual([]);
  });
});
