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

describe("shellWrites EMBOSS sequence analysis tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file an EMBOSS sequence analysis tool writes, and nothing for stdout, print, help, derived or neighbouring-family runs", () => {
    expect(shellWrites("cons in.msf gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("cons -sequence in.msf -outseq gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("consambig in.msf -outseq fasta::gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("descseq in.fa gen/desc.fa", "/repo")).toEqual(["/repo/gen/desc.fa"]);
    expect(shellWrites("descseq in.fa -out gen/desc.fa", "/repo")).toEqual(["/repo/gen/desc.fa"]);
    expect(shellWrites("backtranseq in.pep gen/back.fa", "/repo")).toEqual(["/repo/gen/back.fa"]);
    expect(shellWrites("backtranambig -sequence in.pep -outseq gen/back.fa", "/repo")).toEqual(["/repo/gen/back.fa"]);
    expect(shellWrites("biosed in.fa gen/out.fa -target T -replace U", "/repo")).toEqual(["/repo/gen/out.fa"]);
    expect(shellWrites("cutseq in.fa -outseq gen/cut.fa", "/repo")).toEqual(["/repo/gen/cut.fa"]);
    expect(shellWrites("extractalign in.msf gen/region.fa", "/repo")).toEqual(["/repo/gen/region.fa"]);
    expect(shellWrites("extractfeat in.embl -type exon -outseq gen/exons.fa", "/repo")).toEqual(["/repo/gen/exons.fa"]);
    expect(shellWrites("maskseq in.fa gen/masked.fa", "/repo")).toEqual(["/repo/gen/masked.fa"]);
    expect(shellWrites("maskfeat -sequence in.embl -outseq gen/masked.fa", "/repo")).toEqual(["/repo/gen/masked.fa"]);
    expect(shellWrites("maskambignuc in.fa gen/masked.fa", "/repo")).toEqual(["/repo/gen/masked.fa"]);
    expect(shellWrites("maskambigprot in.pep gen/masked.pep", "/repo")).toEqual(["/repo/gen/masked.pep"]);
    expect(shellWrites("msbar in.fa gen/mut.fa", "/repo")).toEqual(["/repo/gen/mut.fa"]);
    expect(shellWrites("nthseqset in.msf gen/second.msf", "/repo")).toEqual(["/repo/gen/second.msf"]);
    expect(shellWrites("seqretsetall in.fa gen/all.fa", "/repo")).toEqual(["/repo/gen/all.fa"]);
    expect(shellWrites("sizeseq in.fa gen/sized.fa", "/repo")).toEqual(["/repo/gen/sized.fa"]);
    expect(shellWrites("skipredundant in.fa gen/unique.fa", "/repo")).toEqual(["/repo/gen/unique.fa"]);
    expect(shellWrites("splitsource in.fa gen/split.fa", "/repo")).toEqual(["/repo/gen/split.fa"]);
    expect(shellWrites("trimest in.embl gen/clean.embl", "/repo")).toEqual(["/repo/gen/clean.embl"]);
    expect(shellWrites("aligncopy in.msf gen/copy.msf", "/repo")).toEqual(["/repo/gen/copy.msf"]);
    expect(shellWrites("aligncopypair in.msf -outfile gen/pair.msf", "/repo")).toEqual(["/repo/gen/pair.msf"]);
    expect(shellWrites("antigenic in.pep gen/antigenic.txt", "/repo")).toEqual(["/repo/gen/antigenic.txt"]);
    expect(shellWrites("cai in.fa gen/cai.txt", "/repo")).toEqual(["/repo/gen/cai.txt"]);
    expect(shellWrites("checktrans in.embl gen/check.txt", "/repo")).toEqual(["/repo/gen/check.txt"]);
    expect(shellWrites("codcopy in.cut gen/out.cut", "/repo")).toEqual(["/repo/gen/out.cut"]);
    expect(shellWrites("compseq in.fa gen/comp.txt", "/repo")).toEqual(["/repo/gen/comp.txt"]);
    expect(shellWrites("cpgreport in.fa gen/cpg.txt", "/repo")).toEqual(["/repo/gen/cpg.txt"]);
    expect(shellWrites("cusp in.fa gen/cusp.cut", "/repo")).toEqual(["/repo/gen/cusp.cut"]);
    expect(shellWrites("distmat in.msf gen/dist.txt", "/repo")).toEqual(["/repo/gen/dist.txt"]);
    expect(shellWrites("dreg in.fa -outfile gen/dreg.txt", "/repo")).toEqual(["/repo/gen/dreg.txt"]);
    expect(shellWrites("emowse in.pep gen/mowse.txt", "/repo")).toEqual(["/repo/gen/mowse.txt"]);
    expect(shellWrites("entret in.embl gen/entry.txt", "/repo")).toEqual(["/repo/gen/entry.txt"]);
    expect(shellWrites("epestfind in.pep gen/pest.txt", "/repo")).toEqual(["/repo/gen/pest.txt"]);
    expect(shellWrites("eprimer32 in.fa gen/primers.txt", "/repo")).toEqual(["/repo/gen/primers.txt"]);
    expect(shellWrites("geecee in.fa gen/gc.txt", "/repo")).toEqual(["/repo/gen/gc.txt"]);
    expect(shellWrites("infoalign in.msf gen/info.txt", "/repo")).toEqual(["/repo/gen/info.txt"]);
    expect(shellWrites("infoalign in.msf -out gen/info.txt", "/repo")).toEqual(["/repo/gen/info.txt"]);
    expect(shellWrites("jaspscan in.fa gen/jasp.txt", "/repo")).toEqual(["/repo/gen/jasp.txt"]);
    expect(shellWrites("nohtml in.html gen/plain.txt", "/repo")).toEqual(["/repo/gen/plain.txt"]);
    expect(shellWrites("noreturn in.txt gen/plain.txt", "/repo")).toEqual(["/repo/gen/plain.txt"]);
    expect(shellWrites("nospace in.txt gen/plain.txt", "/repo")).toEqual(["/repo/gen/plain.txt"]);
    expect(shellWrites("notab in.txt gen/plain.txt", "/repo")).toEqual(["/repo/gen/plain.txt"]);
    expect(shellWrites("oddcomp in.fa gen/odd.txt", "/repo")).toEqual(["/repo/gen/odd.txt"]);
    expect(shellWrites("pepdigest in.pep gen/digest.txt", "/repo")).toEqual(["/repo/gen/digest.txt"]);
    expect(shellWrites("psiphi in.pdb gen/angles.txt", "/repo")).toEqual(["/repo/gen/angles.txt"]);
    expect(shellWrites("seqcount in.fa gen/count.txt", "/repo")).toEqual(["/repo/gen/count.txt"]);
    expect(shellWrites("showalign in.msf gen/show.txt", "/repo")).toEqual(["/repo/gen/show.txt"]);
    expect(shellWrites("showpep in.pep gen/show.txt", "/repo")).toEqual(["/repo/gen/show.txt"]);
    expect(shellWrites("textsearch in.fa gen/hits.txt", "/repo")).toEqual(["/repo/gen/hits.txt"]);
    expect(shellWrites("tfscan in.fa gen/tf.txt", "/repo")).toEqual(["/repo/gen/tf.txt"]);
    expect(shellWrites("diffseq a.fa b.fa gen/diff.txt", "/repo")).toEqual(["/repo/gen/diff.txt"]);
    expect(shellWrites("est2genome est.fa genome.fa gen/est.txt", "/repo")).toEqual(["/repo/gen/est.txt"]);
    expect(shellWrites("featreport in.embl in.gff gen/features.txt", "/repo")).toEqual(["/repo/gen/features.txt"]);
    expect(shellWrites("listor a.list b.list gen/union.list", "/repo")).toEqual(["/repo/gen/union.list"]);
    expect(shellWrites("needleall a.fa b.fa gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("profit profile.txt in.pep gen/profit.txt", "/repo")).toEqual(["/repo/gen/profit.txt"]);
    expect(shellWrites("stretcher a.fa b.fa gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("stretcher -asequence a.fa -bsequence b.fa -outfile gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("supermatcher a.fa b.fa gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("pasteseq a.fa b.fa gen/pasted.fa", "/repo")).toEqual(["/repo/gen/pasted.fa"]);
    expect(shellWrites("plotorf in.fa -graph ps -goutfile gen/orf.ps", "/repo")).toEqual(["/repo/gen/orf.ps"]);
    expect(shellWrites("cirdna in.fa -graph ps -goutfile gen/cir.ps", "/repo")).toEqual(["/repo/gen/cir.ps"]);
    expect(shellWrites("lindna in.fa -graph png -goutfile gen/lin.png", "/repo")).toEqual(["/repo/gen/lin.png"]);
    expect(shellWrites("isochore in.fa -graph ps -goutfile gen/iso.ps", "/repo")).toEqual(["/repo/gen/iso.ps"]);
    expect(shellWrites("hmoment in.pep -graph ps -goutfile gen/hmoment.ps", "/repo")).toEqual(["/repo/gen/hmoment.ps"]);
    expect(shellWrites("infoseq in.fa -outfile gen/info.txt", "/repo")).toEqual(["/repo/gen/info.txt"]);
    expect(shellWrites("edialign in.msf -outfile gen/align.txt -outseq gen/aligned.fa", "/repo")).toEqual(["/repo/gen/align.txt","/repo/gen/aligned.fa"]);
    expect(shellWrites("einverted in.fa -outfile gen/inv.txt -outseq gen/inv.fa", "/repo")).toEqual(["/repo/gen/inv.txt","/repo/gen/inv.fa"]);
    expect(shellWrites("coderet in.embl -outfile gen/report.txt -cdsoutseq gen/cds.fa -translationoutseq gen/prot.pep", "/repo")).toEqual(["/repo/gen/report.txt","/repo/gen/cds.fa","/repo/gen/prot.pep"]);
    expect(shellWrites("emma in.fa -outseq gen/tree.msf -dendoutfile gen/tree.dnd", "/repo")).toEqual(["/repo/gen/tree.msf","/repo/gen/tree.dnd"]);
    expect(shellWrites("notseq in.fa @exclude.list gen/kept.fa", "/repo")).toEqual(["/repo/gen/kept.fa"]);
    expect(shellWrites("notseq in.fa -exclude HBB -outseq gen/kept.fa -junkoutseq gen/junk.fa", "/repo")).toEqual(["/repo/gen/kept.fa","/repo/gen/junk.fa"]);
    expect(shellWrites("makenucseq gen/random.fa", "/repo")).toEqual(["/repo/gen/random.fa"]);
    expect(shellWrites("makeprotseq -outseq gen/random.pep", "/repo")).toEqual(["/repo/gen/random.pep"]);
    expect(shellWrites("newseq -sequence KKKEERADLIAY -outseq gen/new.pep", "/repo")).toEqual(["/repo/gen/new.pep"]);
    expect(shellWrites("cons in.msf -auto -osformat fasta -outseq gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("timeout 60 cons in.msf gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("cons in.msf", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf -stdout", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf -filter", "/repo")).toEqual([]);
    expect(shellWrites("cons -help", "/repo")).toEqual([]);
    expect(shellWrites("cons -version", "/repo")).toEqual([]);
    expect(shellWrites("infoseq in.fa", "/repo")).toEqual([]);
    expect(shellWrites("plotorf in.fa -graph ps", "/repo")).toEqual([]);
    expect(shellWrites("plotorf in.fa -graph x11", "/repo")).toEqual([]);
    expect(shellWrites("edialign in.msf", "/repo")).toEqual([]);
    expect(shellWrites("emma in.fa", "/repo")).toEqual([]);
    expect(shellWrites("makenucseq", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf $OUT", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf 'gen/*.fa'", "/repo")).toEqual([]);
    expect(shellWrites("needle a.fa b.fa gen/align.txt", "/repo")).toEqual([]);
    expect(shellWrites("water a.fa b.fa gen/align.txt", "/repo")).toEqual([]);
    expect(shellWrites("seqret in.fa gen/out.fa", "/repo")).toEqual([]);
    expect(shellWrites("getorf in.fa gen/orfs.fa", "/repo")).toEqual([]);
    expect(shellWrites("transeq in.fa gen/prot.pep", "/repo")).toEqual([]);
    expect(shellWrites("revseq in.fa gen/rev.fa", "/repo")).toEqual([]);
    expect(shellWrites("seqretsplit in.fa -outseq gen/split.fa", "/repo")).toEqual([]);
    expect(shellWrites("acdpretty cons", "/repo")).toEqual([]);
    expect(shellWrites("acdtable cons", "/repo")).toEqual([]);
    expect(shellWrites("embossversion", "/repo")).toEqual([]);
    expect(shellWrites("wossname alignment -outfile gen/hits.txt", "/repo")).toEqual([]);
    expect(shellWrites("showdb", "/repo")).toEqual([]);
    expect(shellWrites("yank in.fa list.txt", "/repo")).toEqual([]);
    expect(shellWrites("featcopy in.embl gen/features.gff", "/repo")).toEqual([]);
    expect(shellWrites("findkm in.txt -graph ps -goutfile gen/km.ps", "/repo")).toEqual([]);
    expect(shellWrites("samtools sort -o gen/out.bam gen/in.bam", "/repo")).toEqual([]);
    expect(shellWrites("bcftools view -o gen/out.vcf gen/in.vcf", "/repo")).toEqual([]);
    expect(shellWrites("diann --out gen/report.tsv", "/repo")).toEqual([]);
    expect(shellWrites("onnxsim gen/model.onnx gen/model_sim.onnx", "/repo")).toEqual([]);
    expect(shellWrites("tar -cf gen/a.tar gen/a", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf in.md", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app main.c", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
  });
});
