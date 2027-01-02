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

describe("shellWrites proteomics", () => {
  it("counts the file a proteomics or mass spectrometry tool writes, and only that file", () => {
    expect(shellWrites("msconvert run.raw -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("crux tide-search --output-dir gen spectra.mzML proteins.fasta", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("crux percolator --output-dir gen results.pin", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sage --output-directory gen config.json spectra.mzML", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("dia-nn --f run.raw --out gen/report.tsv --out-lib gen/library.tsv", "/repo")).toEqual(["/repo/gen/report.tsv", "/repo/gen/library.tsv"]);
    expect(shellWrites("thermorawfileparser -i run.raw -o gen -f 2", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("idconvert results.mzid -o gen/results.mzid", "/repo")).toEqual(["/repo/gen/results.mzid"]);
    expect(shellWrites("FileConverter -in run.mzML -out gen/run.mzXML", "/repo")).toEqual(["/repo/gen/run.mzXML"]);
    expect(shellWrites("FeatureFinderCentroided -in run.mzML -out gen/features.featureXML", "/repo")).toEqual(["/repo/gen/features.featureXML"]);
    expect(shellWrites("IDMapper -in features.featureXML -id ids.idXML -out gen/mapped.featureXML", "/repo")).toEqual(["/repo/gen/mapped.featureXML"]);
    expect(shellWrites("ProteinInference -in ids.idXML -out gen/inferred.idXML", "/repo")).toEqual(["/repo/gen/inferred.idXML"]);
    expect(shellWrites("PeptideIndexer -in ids.idXML -out gen/indexed.idXML", "/repo")).toEqual(["/repo/gen/indexed.idXML"]);
    expect(shellWrites("FalseDiscoveryRate -in ids.idXML -out gen/fdr.idXML", "/repo")).toEqual(["/repo/gen/fdr.idXML"]);
    expect(shellWrites("TextExporter -in run.mzML -out gen/run.txt", "/repo")).toEqual(["/repo/gen/run.txt"]);
    expect(shellWrites("xinteract -Ngen/interact.pep.xml results.pep.xml", "/repo")).toEqual(["/repo/gen/interact.pep.xml"]);
    expect(shellWrites("PeptideProphetParser gen/interact.pep.xml results.pep.xml", "/repo")).toEqual(["/repo/gen/interact.pep.xml"]);
    expect(shellWrites("cd gen && msconvert ../run.raw -o mzml", "/repo")).toEqual(["/repo/gen/mzml"]);
    expect(shellWrites("msconvert run.raw", "/repo")).toEqual([]);
    expect(shellWrites("FileConverter -in run.mzML", "/repo")).toEqual([]);
    expect(shellWrites("msconvert -o -", "/repo")).toEqual([]);
    expect(shellWrites("msconvert -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("msconvert -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("msconvert -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("msconvert --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
