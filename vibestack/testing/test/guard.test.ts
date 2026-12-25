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

describe("shellWrites anvi'o", () => {
  it("counts the output options of any anvi program", () => {
    expect(shellWrites("anvi-profile -c contigs.db -o gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("anvi-gen-contigs-database -f gen/fa --output-db gen/contigs.db", "/repo")).toEqual(["/repo/gen/contigs.db"]);
    expect(shellWrites("anvi-export-sequences -c contigs.db --fasta-output gen/seqs.fa", "/repo")).toEqual(["/repo/gen/seqs.fa"]);
    expect(shellWrites("anvi-summarize -p profile.db --output-dir=gen/summary", "/repo")).toEqual(["/repo/gen/summary"]);
    expect(shellWrites("anvi-run-hmms -c contigs.db -Ogen/hmm", "/repo")).toEqual(["/repo/gen/hmm"]);
    expect(shellWrites("anvi-export-functions -c contigs.db -o=gen/fns.txt", "/repo")).toEqual(["/repo/gen/fns.txt"]);
    expect(shellWrites("anvi-script-x --outfile gen/x.txt --output-prefix gen/y", "/repo")).toEqual(["/repo/gen/x.txt", "/repo/gen/y"]);
  });
  it("counts an unambiguous long-option abbreviation", () => {
    expect(shellWrites("anvi-export-sequences -c contigs.db --fasta gen/seqs.fa", "/repo")).toEqual(["/repo/gen/seqs.fa"]);
  });
  it("does not count runs naming no new local file", () => {
    expect(shellWrites("anvi-profile --help -o gen/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile --list-collections -o gen/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o -", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -o ~other/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db --output-d gen/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c contigs.db -- -o gen/out", "/repo")).toEqual([]);
    expect(shellWrites("anvi-profile -c gen/contigs.db -p gen/profile.db", "/repo")).toEqual([]);
    expect(shellWrites("r.out.gdal input=dem output=gen/dem.tif", "/repo")).toEqual([]);
  });
  it("resolves wrappers and cd like redirects", () => {
    expect(shellWrites("env FOO=1 anvi-profile -c contigs.db -o gen/profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("cd gen && anvi-profile -c contigs.db -o profile", "/repo")).toEqual(["/repo/gen/profile"]);
  });
});
