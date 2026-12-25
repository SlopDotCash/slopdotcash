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

describe("shellWrites proteomics or mass spectrometry tools", () => {
  it("counts the file a proteomics or mass spectrometry tool writes", () => {
    expect(shellWrites("diann --f gen/run.mzML --lib gen/lib.tsv --out gen/report.tsv", "/repo")).toEqual(["/repo/gen/report.tsv"]);
    expect(shellWrites("diann --f gen/run.mzML --out gen/report.parquet --out-lib gen/lib-out.tsv", "/repo")).toEqual(["/repo/gen/report.parquet", "/repo/gen/lib-out.tsv"]);
    expect(shellWrites("fragpipe --headless --workflow gen/lfq.workflow --manifest gen/lfq.fp-manifest --workdir gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("sage --output_directory gen/results gen/config.json gen/run.mzML", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("sage -o gen/results gen/config.json gen/run.mzML", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("OpenSwathWorkflow -in run.mzML -tr lib.tsv -out_tsv gen/features.tsv", "/repo")).toEqual(["/repo/gen/features.tsv"]);
    expect(shellWrites("comet -Pparams.txt -Ngen/search run.mzML", "/repo")).toEqual(["/repo/gen/search.pep.xml"]);
    expect(shellWrites("percolator --output-psms gen/psms.txt in.pin", "/repo")).toEqual(["/repo/gen/psms.txt"]);
    expect(shellWrites("crux tide-search --output-dir gen/results spectra.mzML index", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("tide-index --output-dir gen/index proteins.fasta", "/repo")).toEqual(["/repo/gen/index"]);
    expect(shellWrites("philosopher workspace --init gen/workspace", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("msfragger --output-dir gen/results params.txt run.mzML", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("sudo diann --f run.mzML --out gen/report.tsv", "/repo")).toEqual(["/repo/gen/report.tsv"]);
    expect(shellWrites("cd gen && diann --f run.mzML --out report.tsv", "/repo")).toEqual(["/repo/gen/report.tsv"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("diann --help", "/repo")).toEqual([]);
    expect(shellWrites("diann --f run.mzML --lib lib.tsv", "/repo")).toEqual([]);
    expect(shellWrites("fragpipe --headless --workdir gen/results --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("diann --f run.mzML --out -", "/repo")).toEqual([]);
    expect(shellWrites("diann --f run.mzML --out /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("crux version", "/repo")).toEqual([]);
    expect(shellWrites("diann --f run.mzML --out $OUT/report.tsv", "/repo")).toEqual([]);
  });
});
