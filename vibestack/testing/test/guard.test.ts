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

describe("shellWrites proteomics and mass spectrometry tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a proteomics or mass spectrometry tool writes, and nothing for stdout, print, help, dry-run or neighbouring-family runs", () => {
    expect(shellWrites("diann --f gen/run1.mzML --f gen/run2.mzML --lib gen/lib.tsv --threads 8 --out gen/report.tsv --qvalue 0.01 --matrices", "/repo")).toEqual(["/repo/gen/report.tsv"]);
    expect(shellWrites("diann --f gen/run.mzML --lib gen/lib.tsv --out gen/report.parquet --out-lib gen/lib-out.tsv --gen-spec-lib", "/repo")).toEqual(["/repo/gen/report.parquet","/repo/gen/lib-out.tsv"]);
    expect(shellWrites("diann --f gen/run.mzML --lib gen/lib.tsv", "/repo")).toEqual([]);
    expect(shellWrites("fragpipe --headless --workflow gen/lfq.workflow --manifest gen/lfq.fp-manifest --workdir gen/results --threads 32 --ram 120", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("fragpipe --headless --workflow gen/lfq.workflow --manifest gen/lfq.fp-manifest --workdir gen/results --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("fragpipe --workflow gen/lfq.workflow --manifest gen/lfq.fp-manifest --workdir gen/results", "/repo")).toEqual([]);
    expect(shellWrites("crux tide-search --output-dir gen/crux gen/run.ms2 gen/yeast.fasta", "/repo")).toEqual(["/repo/gen/crux"]);
    expect(shellWrites("crux tide-search gen/run.ms2 gen/yeast.fasta", "/repo")).toEqual(["/repo/crux-output"]);
    expect(shellWrites("crux pipeline --output-dir=gen/crux gen/run.mzML gen/db.fasta", "/repo")).toEqual(["/repo/gen/crux"]);
    expect(shellWrites("crux percolator --only-psms T gen/psms.pin", "/repo")).toEqual(["/repo/crux-output"]);
    expect(shellWrites("crux tide-index --seed 1 --output-dir gen/idx gen/small-yeast.fasta yeast-idx", "/repo")).toEqual(["/repo/gen/idx"]);
    expect(shellWrites("crux make-pin --output-dir gen/pin gen/search.target.txt", "/repo")).toEqual(["/repo/gen/pin"]);
    expect(shellWrites("crux version", "/repo")).toEqual([]);
    expect(shellWrites("percolator --results-psms gen/psms.tsv --decoy-results-psms gen/decoy.tsv --weights gen/weights.tsv gen/in.pin", "/repo")).toEqual(["/repo/gen/psms.tsv","/repo/gen/decoy.tsv","/repo/gen/weights.tsv"]);
    expect(shellWrites("percolator --results-peptides gen/peptides.tsv --num-threads 4 gen/in.pin", "/repo")).toEqual(["/repo/gen/peptides.tsv"]);
    expect(shellWrites("percolator gen/in.pin", "/repo")).toEqual([]);
    expect(shellWrites("comet -Pgen/comet.params -Dgen/db.fasta gen/run1.mzML gen/run2.mzML", "/repo")).toEqual(["/repo/run1.pep.xml","/repo/run2.pep.xml"]);
    expect(shellWrites("comet -P gen/comet.params gen/run.mzXML", "/repo")).toEqual(["/repo/run.pep.xml"]);
    expect(shellWrites("comet -p", "/repo")).toEqual([]);
    expect(shellWrites("SkylineCmd --in=gen/doc.sky --out=gen/copy.sky", "/repo")).toEqual(["/repo/gen/copy.sky"]);
    expect(shellWrites("SkylineCmd --in=gen/doc.sky --import-file=gen/run.raw --save", "/repo")).toEqual(["/repo/gen/doc.sky"]);
    expect(shellWrites("SkylineCmd --in=gen/doc.sky --share-zip=gen/doc.sky.zip", "/repo")).toEqual(["/repo/gen/doc.sky.zip"]);
    expect(shellWrites("SkylineRunner --in=gen/doc.sky --out=gen/copy.sky", "/repo")).toEqual(["/repo/gen/copy.sky"]);
    expect(shellWrites("SkylineCmd --in=gen/doc.sky", "/repo")).toEqual([]);
    expect(shellWrites("ThermoRawFileParser -i=gen/run.raw -o=gen/mzml -f=2", "/repo")).toEqual(["/repo/gen/mzml"]);
    expect(shellWrites("ThermoRawFileParser -i gen/run.raw -b gen/run.mzML", "/repo")).toEqual(["/repo/gen/run.mzML"]);
    expect(shellWrites("ThermoRawFileParser --input=gen/run.raw --output_directory=gen/mzml --format=2", "/repo")).toEqual(["/repo/gen/mzml"]);
    expect(shellWrites("ThermoRawFileParser -i=gen/run.raw --stdout", "/repo")).toEqual([]);
    expect(shellWrites("ThermoRawFileParser query -i=gen/run.raw", "/repo")).toEqual([]);
    expect(shellWrites("msconvert gen/run.raw --mzML --64 --zlib --filter \"peakPicking vendor msLevel=1-\" --outdir gen/mzml", "/repo")).toEqual(["/repo/gen/mzml"]);
    expect(shellWrites("msconvert gen/run.raw --mzXML -o gen/mzxml", "/repo")).toEqual(["/repo/gen/mzxml"]);
    expect(shellWrites("msconvert gen/run.raw --outfile gen/out.mzML", "/repo")).toEqual(["/repo/gen/out.mzML"]);
    expect(shellWrites("msconvert gen/run.raw", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("msconvert gen/run.raw -o -", "/repo")).toEqual([]);
    expect(shellWrites("pyprophet merge osw --template=gen/library.pqp --out=gen/merged.osw gen/a.osw gen/b.osw", "/repo")).toEqual(["/repo/gen/merged.osw"]);
    expect(shellWrites("pyprophet subsample --in=gen/merged.osw --out=gen/subsampled.osw --subsample_ratio=0.1", "/repo")).toEqual(["/repo/gen/subsampled.osw"]);
    expect(shellWrites("pyprophet score --in=gen/merged.osw --level=ms2", "/repo")).toEqual(["/repo/gen/merged.osw"]);
    expect(shellWrites("pyprophet score --in=gen/merged.osw --out=gen/scored.osw --level=ms1ms2", "/repo")).toEqual(["/repo/gen/scored.osw"]);
    expect(shellWrites("pyprophet infer peptide --in=gen/merged.osw", "/repo")).toEqual(["/repo/gen/merged.osw"]);
    expect(shellWrites("pyprophet export tsv --in=gen/merged.osw --out=gen/legacy.tsv", "/repo")).toEqual(["/repo/gen/legacy.tsv"]);
    expect(shellWrites("FileConverter -in gen/run.raw -out gen/run.mzML", "/repo")).toEqual(["/repo/gen/run.mzML"]);
    expect(shellWrites("FileConverter -in gen/run.mzML -out_type mzXML -out gen/run.mzXML", "/repo")).toEqual(["/repo/gen/run.mzXML"]);
    expect(shellWrites("FileConverter -write_ini gen/fileconverter.ini", "/repo")).toEqual(["/repo/gen/fileconverter.ini"]);
    expect(shellWrites("PeakPickerHiRes -in gen/run.mzML -out gen/picked.mzML -threads 4", "/repo")).toEqual(["/repo/gen/picked.mzML"]);
    expect(shellWrites("FeatureFinderCentroided -in gen/run.mzML -out gen/features.featureXML", "/repo")).toEqual(["/repo/gen/features.featureXML"]);
    expect(shellWrites("IDMapper -in gen/features.featureXML -id gen/ids.idXML -out gen/annotated.featureXML", "/repo")).toEqual(["/repo/gen/annotated.featureXML"]);
    expect(shellWrites("PeptideIndexer -in gen/ids.idXML -fasta gen/db.fasta -out gen/indexed.idXML", "/repo")).toEqual(["/repo/gen/indexed.idXML"]);
    expect(shellWrites("FalseDiscoveryRate -in gen/ids.idXML -out gen/fdr.idXML", "/repo")).toEqual(["/repo/gen/fdr.idXML"]);
    expect(shellWrites("ProteinInference -in gen/ids.idXML -out gen/proteins.idXML", "/repo")).toEqual(["/repo/gen/proteins.idXML"]);
    expect(shellWrites("Epifany -in gen/ids.idXML -out gen/epifany.idXML", "/repo")).toEqual(["/repo/gen/epifany.idXML"]);
    expect(shellWrites("CometAdapter -in gen/run.mzML -database gen/db.fasta -out gen/ids.idXML -pin_out gen/ids.pin", "/repo")).toEqual(["/repo/gen/ids.idXML","/repo/gen/ids.pin"]);
    expect(shellWrites("PercolatorAdapter -in gen/ids.idXML -out gen/percolator.idXML -out_pin gen/in.pin -weights gen/weights.tsv", "/repo")).toEqual(["/repo/gen/percolator.idXML","/repo/gen/in.pin","/repo/gen/weights.tsv"]);
    expect(shellWrites("OpenSwathWorkflow -in gen/run.mzML -tr gen/assay.traML -out_features gen/features.featureXML -out_chrom gen/chrom.mzML", "/repo")).toEqual(["/repo/gen/features.featureXML","/repo/gen/chrom.mzML"]);
    expect(shellWrites("OpenSwathWorkflow -in gen/run.mzML -tr gen/assay.traML -out_tsv gen/features.tsv", "/repo")).toEqual(["/repo/gen/features.tsv"]);
    expect(shellWrites("ProteomicsLFQ -in gen/run1.mzML -in gen/run2.mzML -out gen/consensus.consensusXML", "/repo")).toEqual(["/repo/gen/consensus.consensusXML"]);
    expect(shellWrites("MapAlignerPoseClustering -in gen/a.featureXML -in gen/b.featureXML -out gen/a_aligned.featureXML -out gen/b_aligned.featureXML", "/repo")).toEqual(["/repo/gen/a_aligned.featureXML","/repo/gen/b_aligned.featureXML"]);
    expect(shellWrites("FileMerger -in gen/a.mzML -in gen/b.mzML -out gen/merged.mzML", "/repo")).toEqual(["/repo/gen/merged.mzML"]);
    expect(shellWrites("DecoyDatabase -in gen/db.fasta -out gen/db_decoy.fasta", "/repo")).toEqual(["/repo/gen/db_decoy.fasta"]);
    expect(shellWrites("Digestor -in gen/db.fasta -out gen/digest.tsv", "/repo")).toEqual(["/repo/gen/digest.tsv"]);
    expect(shellWrites("QualityControl -in gen/in.mzTab -out gen/out.mzTab", "/repo")).toEqual(["/repo/gen/out.mzTab"]);
    expect(shellWrites("FLASHDeconv -in gen/run.mzML -out gen/deconv.tsv", "/repo")).toEqual(["/repo/gen/deconv.tsv"]);
    expect(shellWrites("OpenPepXL -in gen/run.mzML -database gen/db.fasta -out gen/crosslinks.idXML", "/repo")).toEqual(["/repo/gen/crosslinks.idXML"]);
    expect(shellWrites("timeout 60 FileConverter -in gen/run.raw -out gen/run.mzML", "/repo")).toEqual(["/repo/gen/run.mzML"]);
    expect(shellWrites("sudo diann --f gen/run.mzML --out gen/report.tsv", "/repo")).toEqual(["/repo/gen/report.tsv"]);
    expect(shellWrites("FileConverter -in gen/run.mzML", "/repo")).toEqual([]);
    expect(shellWrites("FileConverter --help", "/repo")).toEqual([]);
    expect(shellWrites("FileConverter -helphelp", "/repo")).toEqual([]);
    expect(shellWrites("diann --help", "/repo")).toEqual([]);
    expect(shellWrites("fragpipe --help", "/repo")).toEqual([]);
    expect(shellWrites("percolator --help", "/repo")).toEqual([]);
    expect(shellWrites("diann --f gen/run.mzML --out $OUT", "/repo")).toEqual([]);
    expect(shellWrites("FileConverter -in gen/run.mzML -out gen/*.mzML", "/repo")).toEqual([]);
    expect(shellWrites("FileInfo -in gen/run.mzML", "/repo")).toEqual([]);
    expect(shellWrites("TOPPView gen/run.mzML", "/repo")).toEqual([]);
    expect(shellWrites("OpenMSInfo", "/repo")).toEqual([]);
    expect(shellWrites("sage gen/db.fasta gen/run.mzML", "/repo")).toEqual([]);
    expect(shellWrites("alphadia --check", "/repo")).toEqual([]);
    expect(shellWrites("maxquant gen/mqpar.xml", "/repo")).toEqual([]);
    expect(shellWrites("spectronaut gen/run.raw", "/repo")).toEqual([]);
    expect(shellWrites("samtools sort -o gen/out.bam gen/in.bam", "/repo")).toEqual([]);
    expect(shellWrites("bcftools view -o gen/out.vcf gen/in.vcf", "/repo")).toEqual([]);
    expect(shellWrites("obabel gen/in.sdf -O gen/out.smi", "/repo")).toEqual([]);
    expect(shellWrites("gdal_translate gen/in.tif gen/out.tif", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -i in.mp4 gen/out.mp4", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app main.c", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("tar -cf gen/a.tar gen/a", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf in.md", "/repo")).toEqual([]);
    expect(shellWrites("plow -c 20 https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("onnxsim gen/model.onnx gen/model_sim.onnx", "/repo")).toEqual([]);
  });
});
