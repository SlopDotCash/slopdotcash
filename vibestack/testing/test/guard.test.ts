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

// Option spellings follow the tools' own documentation: samtools sort -o and merge's output
// operand, index/faidx beside the input (https://www.htslib.org/doc/samtools.html), bcftools
// -o for the file and -O for the output type, index beside the VCF and isec -p
// (https://www.htslib.org/doc/bcftools.html), tabix creating the .tbi beside its operand when
// no region follows (https://www.htslib.org/doc/tabix.html), bwa index writing its five index
// files and mem streaming to stdout (https://manpages.debian.org/stretch/bwa/bwa.1.en.html),
// STAR --outFileNamePrefix and --runMode genomeGenerate --genomeDir
// (https://raw.githubusercontent.com/alexdobin/STAR/2.7.9a/source/parametersDefault), fastp
// -o/-O with fastp.html/fastp.json reports by default
// (https://raw.githubusercontent.com/OpenGene/fastp/v0.24.1/README.md), salmon/kallisto index
// -i written and quant -o (https://lobehub.com/skills/gptomics-bioskills-alignment-free-quant),
// featureCounts -o plus its .summary
// (https://manpages.debian.org/stretch/subread/featureCounts.1.en.html), GATK/Picard -O/O= and
// -M/M= (https://gatk.broadinstitute.org/hc/en-us/articles/30332022936475-MarkDuplicates-Picard),
// freebayes -v/--vcf instead of stdout
// (https://manpages.debian.org/testing/freebayes/freebayes.1.en.html), makeblastdb -out prefix
// and blastn -out (https://skillmd.com/skills/alterlab-ieu/alterlab-blast), vsearch --centroids/
// --uc output files (https://manpages.debian.org/bullseye/vsearch/vsearch.1.en.html), kraken2
// --output/--report with --db read (https://ampersandtutorials.com/bioinformatics/kraken2-bracken-metagenomics/),
// and hifiasm -o prefix (https://eukaryotic-genome-assembly.github.io/handsOn_2/).
describe("shellWrites sequencing and genomics tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a sequencing or genomics tool writes", () => {
    const cases: [string, string[]][] = [
    ["samtools sort -o gen/aln.sorted.bam gen/aln.bam", ["/repo/gen/aln.sorted.bam"]],
    ["samtools view -b -O BAM -o gen/aln.bam gen/aln.sam", ["/repo/gen/aln.bam"]],
    ["samtools view -o gen/kept.bam -U gen/rejected.bam gen/aln.bam", ["/repo/gen/kept.bam", "/repo/gen/rejected.bam"]],
    ["samtools view gen/aln.bam chr1:100-200", []],
    ["samtools merge gen/merged.bam gen/a.bam gen/b.bam", ["/repo/gen/merged.bam"]],
    ["samtools index gen/aln.sorted.bam", ["/repo/gen/aln.sorted.bam.bai"]],
    ["samtools index -c gen/aln.cram", ["/repo/gen/aln.cram.csi"]],
    ["samtools index gen/aln.bam gen/custom.bai", ["/repo/gen/custom.bai"]],
    ["samtools faidx gen/ref.fa", ["/repo/gen/ref.fa.fai"]],
    ["samtools faidx gen/ref.fa.gz", ["/repo/gen/ref.fa.gz.fai", "/repo/gen/ref.fa.gz.gzi"]],
    ["samtools faidx gen/ref.fa chr1:1-100", []],
    ["samtools fqidx gen/reads.fq", ["/repo/gen/reads.fq.fqi"]],
    ["samtools dict -o gen/ref.dict gen/ref.fa", ["/repo/gen/ref.dict"]],
    ["samtools dict gen/ref.fa", []],
    ["samtools fastq -1 gen/r1.fq -2 gen/r2.fq -s gen/single.fq gen/aln.bam", ["/repo/gen/r1.fq", "/repo/gen/r2.fq", "/repo/gen/single.fq"]],
    ["samtools fixmate -m gen/name.bam gen/fixed.bam", ["/repo/gen/fixed.bam"]],
    ["samtools markdup -f gen/markdup.stats gen/in.bam gen/out.bam", ["/repo/gen/out.bam", "/repo/gen/markdup.stats"]],
    ["samtools mpileup -f gen/ref.fa -o gen/pileup.bcf gen/aln.bam", ["/repo/gen/pileup.bcf"]],
    ["samtools flagstat gen/aln.bam", []],
    ["samtools stats gen/aln.bam", []],
    ["samtools tview gen/aln.bam gen/ref.fa", []],
    ["bcftools call -m -O z -o gen/calls.vcf.gz gen/pileup.bcf", ["/repo/gen/calls.vcf.gz"]],
    ["bcftools view -i 'QUAL>30' gen/calls.vcf.gz", []],
    ["bcftools norm -f gen/ref.fa -o gen/norm.vcf gen/calls.vcf", ["/repo/gen/norm.vcf"]],
    ["bcftools merge -o gen/merged.vcf.gz gen/a.vcf.gz gen/b.vcf.gz", ["/repo/gen/merged.vcf.gz"]],
    ["bcftools query -f '%CHROM %POS\\n' -o gen/sites.txt gen/calls.vcf.gz", ["/repo/gen/sites.txt"]],
    ["bcftools index gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz.csi"]],
    ["bcftools index -t gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz.tbi"]],
    ["bcftools isec -p gen/isec gen/a.vcf.gz gen/b.vcf.gz", ["/repo/gen/isec"]],
    ["bcftools stats gen/calls.vcf.gz", []],
    ["tabix -p vcf gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz.tbi"]],
    ["tabix gen/calls.vcf.gz chr1:100-200", []],
    ["tabix -l gen/calls.vcf.gz", []],
    ["bgzip gen/calls.vcf", ["/repo/gen/calls.vcf.gz"]],
    ["bgzip -d gen/calls.vcf.gz", ["/repo/gen/calls.vcf"]],
    ["bgzip -c gen/calls.vcf", []],
    ["bgzip -i gen/calls.vcf", ["/repo/gen/calls.vcf.gz", "/repo/gen/calls.vcf.gz.gzi"]],
    ["htsfile gen/aln.bam", []],
    ["bwa index gen/ref.fa", ["/repo/gen/ref.fa.amb", "/repo/gen/ref.fa.ann", "/repo/gen/ref.fa.bwt", "/repo/gen/ref.fa.pac", "/repo/gen/ref.fa.sa"]],
    ["bwa index -p gen/bwa-index gen/ref.fa", ["/repo/gen/bwa-index.amb", "/repo/gen/bwa-index.ann", "/repo/gen/bwa-index.bwt", "/repo/gen/bwa-index.pac", "/repo/gen/bwa-index.sa"]],
    ["bwa mem -t 8 gen/ref.fa gen/r1.fq gen/r2.fq", []],
    ["bwa-mem2 index gen/ref.fa", ["/repo/gen/ref.fa.0123", "/repo/gen/ref.fa.amb", "/repo/gen/ref.fa.ann", "/repo/gen/ref.fa.bwt.2bit.64", "/repo/gen/ref.fa.pac"]],
    ["bowtie2 -x gen/index -1 gen/r1.fq -2 gen/r2.fq -S gen/aln.sam", ["/repo/gen/aln.sam"]],
    ["bowtie2 -x gen/index -U gen/reads.fq", []],
    ["bowtie2-build gen/ref.fa gen/index", ["/repo/gen/index.1.bt2", "/repo/gen/index.2.bt2", "/repo/gen/index.3.bt2", "/repo/gen/index.4.bt2", "/repo/gen/index.rev.1.bt2", "/repo/gen/index.rev.2.bt2"]],
    ["bowtie2-inspect gen/index", []],
    ["hisat2 -x gen/index -1 gen/r1.fq -2 gen/r2.fq -S gen/aln.sam", ["/repo/gen/aln.sam"]],
    ["hisat2-build gen/ref.fa gen/index", ["/repo/gen/index.1.ht2", "/repo/gen/index.2.ht2", "/repo/gen/index.3.ht2", "/repo/gen/index.4.ht2", "/repo/gen/index.5.ht2", "/repo/gen/index.6.ht2", "/repo/gen/index.7.ht2", "/repo/gen/index.8.ht2"]],
    ["STAR --runMode genomeGenerate --genomeDir gen/star-index --genomeFastaFiles gen/ref.fa --sjdbGTFfile gen/genes.gtf", ["/repo/gen/star-index"]],
    ["STAR --genomeDir gen/star-index --readFilesIn gen/r1.fq.gz gen/r2.fq.gz --readFilesCommand zcat --outFileNamePrefix gen/sample_ --outSAMtype BAM SortedByCoordinate", ["/repo/gen/sample_Aligned.sortedByCoord.out.bam", "/repo/gen/sample_Log.out"]],
    ["STAR --genomeDir gen/star-index --readFilesIn gen/reads.fq", ["/repo/Aligned.out.sam", "/repo/Log.out"]],
    ["minimap2 -d gen/ref.mmi gen/ref.fa", ["/repo/gen/ref.mmi"]],
    ["minimap2 -ax map-ont gen/ref.mmi gen/reads.fq", []],
    ["fastqc --outdir gen/qc gen/sample_1.fastq.gz", ["/repo/gen/qc/sample_1_fastqc.html", "/repo/gen/qc/sample_1_fastqc.zip"]],
    ["fastqc gen/sample.fastq.gz", ["/repo/gen/sample_fastqc.html", "/repo/gen/sample_fastqc.zip"]],
    ["multiqc gen/qc -o gen/multiqc", ["/repo/gen/multiqc/multiqc_report.html", "/repo/gen/multiqc/multiqc_data"]],
    ["multiqc gen/qc", ["/repo/multiqc_report.html", "/repo/multiqc_data"]],
    ["fastp -i gen/r1.fq.gz -I gen/r2.fq.gz -o gen/trim1.fq.gz -O gen/trim2.fq.gz", ["/repo/gen/trim1.fq.gz", "/repo/gen/trim2.fq.gz", "/repo/fastp.html", "/repo/fastp.json"]],
    ["fastp -i gen/r1.fq -o gen/trim.fq -h gen/report.html -j gen/report.json", ["/repo/gen/trim.fq", "/repo/gen/report.html", "/repo/gen/report.json"]],
    ["cutadapt -a AGATCGGAAGAGC -o gen/trimmed.fq.gz gen/reads.fq.gz", ["/repo/gen/trimmed.fq.gz"]],
    ["cutadapt -a AGATCGGAAGAGC gen/reads.fq.gz", []],
    ["trimmomatic PE gen/r1.fq.gz gen/r2.fq.gz gen/1P.fq.gz gen/1U.fq.gz gen/2P.fq.gz gen/2U.fq.gz LEADING:3 TRAILING:3 MINLEN:36", ["/repo/gen/1P.fq.gz", "/repo/gen/1U.fq.gz", "/repo/gen/2P.fq.gz", "/repo/gen/2U.fq.gz"]],
    ["java -jar trimmomatic-0.39.jar SE -trimlog gen/trim.log gen/reads.fq.gz gen/trimmed.fq.gz SLIDINGWINDOW:4:15", ["/repo/gen/trimmed.fq.gz", "/repo/gen/trim.log"]],
    ["trim_galore --paired --output_dir gen/trimmed gen/r1.fq.gz gen/r2.fq.gz", ["/repo/gen/trimmed/r1_val_1.fq.gz", "/repo/gen/trimmed/r2_val_2.fq.gz"]],
    ["trim_galore gen/reads.fq.gz", ["/repo/gen/reads_trimmed.fq.gz"]],
    ["salmon index -t gen/transcripts.fa -i gen/salmon-index", ["/repo/gen/salmon-index"]],
    ["salmon quant -i gen/salmon-index -l A -1 gen/r1.fq -2 gen/r2.fq -o gen/quant", ["/repo/gen/quant"]],
    ["kallisto index -i gen/kallisto.idx gen/transcripts.fa", ["/repo/gen/kallisto.idx"]],
    ["kallisto quant -i gen/kallisto.idx -o gen/quant gen/r1.fq gen/r2.fq", ["/repo/gen/quant"]],
    ["kallisto h5dump gen/quant/abundance.h5", []],
    ["featureCounts -a gen/genes.gtf -o gen/counts.txt gen/aln.bam", ["/repo/gen/counts.txt", "/repo/gen/counts.txt.summary"]],
    ["stringtie gen/aln.bam -G gen/genes.gtf -o gen/transcripts.gtf -A gen/abundance.tsv", ["/repo/gen/transcripts.gtf", "/repo/gen/abundance.tsv"]],
    ["stringtie gen/aln.bam", []],
    ["rsem-calculate-expression --paired-end gen/r1.fq gen/r2.fq gen/rsem-index gen/sample", ["/repo/gen/sample.genes.results", "/repo/gen/sample.isoforms.results"]],
    ["rsem-prepare-reference --gtf gen/genes.gtf gen/ref.fa gen/rsem-index", ["/repo/gen/rsem-index"]],
    ["htseq-count -f bam gen/aln.bam gen/genes.gtf", []],
    ["gatk HaplotypeCaller -R gen/ref.fa -I gen/aln.bam -O gen/calls.g.vcf.gz -ERC GVCF", ["/repo/gen/calls.g.vcf.gz"]],
    ["gatk MarkDuplicates -I gen/aln.bam -O gen/dedup.bam -M gen/metrics.txt", ["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]],
    ["gatk IndexFeatureFile -I gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz.tbi"]],
    ["picard MarkDuplicates I=gen/aln.bam O=gen/dedup.bam M=gen/metrics.txt", ["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]],
    ["java -jar gatk-package-4.2.6.0-local.jar HaplotypeCaller -I gen/aln.bam -O gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz"]],
    ["java -jar picard.jar CreateSequenceDictionary R=gen/ref.fa O=gen/ref.dict", ["/repo/gen/ref.dict"]],
    ["picard BuildBamIndex I=gen/aln.bam", ["/repo/gen/aln.bai"]],
    ["freebayes -f gen/ref.fa -v gen/calls.vcf gen/aln.bam", ["/repo/gen/calls.vcf"]],
    ["freebayes -f gen/ref.fa gen/aln.bam", []],
    ["run_deepvariant --model_type=WGS --ref=gen/ref.fa --reads=gen/aln.bam --output_vcf=gen/calls.vcf.gz --output_gvcf=gen/calls.g.vcf.gz", ["/repo/gen/calls.vcf.gz", "/repo/gen/calls.g.vcf.gz"]],
    ["snippy --outdir gen/snippy --ref gen/ref.fa --R1 gen/r1.fq --R2 gen/r2.fq", ["/repo/gen/snippy/snps.vcf", "/repo/gen/snippy/snps.consensus.fa"]],
    ["prokka --outdir gen/prokka --prefix sample gen/contigs.fa", ["/repo/gen/prokka/sample.gff", "/repo/gen/prokka/sample.faa"]],
    ["blastn -query gen/query.fa -db gen/db -outfmt 6 -out gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["blastp -query gen/query.faa -db gen/db -outfmt 6", []],
    ["blastx -query gen/query.fa -db gen/db -out gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["tblastn -query gen/query.faa -db gen/db -out gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["tblastx -query gen/query.fa -db gen/db -out gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["blastdbcmd -db gen/db -entry all -out gen/entries.fa", ["/repo/gen/entries.fa"]],
    ["makeblastdb -in gen/ref.fa -dbtype nucl -parse_seqids -out gen/db", ["/repo/gen/db.nhr", "/repo/gen/db.nin", "/repo/gen/db.nsq"]],
    ["makeblastdb -in gen/proteins.faa -dbtype prot", ["/repo/gen/proteins.faa.phr", "/repo/gen/proteins.faa.pin", "/repo/gen/proteins.faa.psq"]],
    ["diamond makedb --in gen/proteins.faa -d gen/diamond-db", ["/repo/gen/diamond-db.dmnd"]],
    ["diamond blastp -d gen/diamond-db -q gen/query.faa -o gen/hits.tsv --outfmt 6 qseqid sseqid", ["/repo/gen/hits.tsv"]],
    ["mmseqs createdb gen/proteins.faa gen/protDB", ["/repo/gen/protDB"]],
    ["mmseqs easy-search gen/query.faa gen/target.faa gen/hits.tsv gen/tmp", ["/repo/gen/hits.tsv"]],
    ["mmseqs convertalis gen/queryDB gen/targetDB gen/resultDB gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["bedtools getfasta -fi gen/ref.fa -bed gen/regions.bed -fo gen/regions.fa", ["/repo/gen/regions.fa"]],
    ["bedtools intersect -a gen/a.bed -b gen/b.bed", []],
    ["bedtools bamtofastq -i gen/aln.bam -fq gen/r1.fq -fq2 gen/r2.fq", ["/repo/gen/r1.fq", "/repo/gen/r2.fq"]],
    ["seqkit grep -p chr1 -o gen/chr1.fa gen/ref.fa", ["/repo/gen/chr1.fa"]],
    ["seqkit stats gen/reads.fq", []],
    ["seqtk seq -a gen/reads.fq", []],
    ["vsearch --cluster_fast gen/seqs.fa --centroids gen/centroids.fa --uc gen/clusters.uc --id 0.97", ["/repo/gen/clusters.uc", "/repo/gen/centroids.fa"]],
    ["vsearch --fastq_filter gen/reads.fq --fastqout gen/filtered.fq --fastq_maxee 1.0", ["/repo/gen/filtered.fq"]],
    ["cd-hit -i gen/proteins.faa -o gen/clustered.faa -c 0.9", ["/repo/gen/clustered.faa", "/repo/gen/clustered.faa.clstr"]],
    ["cd-hit-est -i gen/seqs.fa -o gen/clustered.fa -c 0.95", ["/repo/gen/clustered.fa", "/repo/gen/clustered.fa.clstr"]],
    ["mash sketch -o gen/sketch gen/ref.fa", ["/repo/gen/sketch.msh"]],
    ["mash dist gen/a.msh gen/b.msh", []],
    ["kraken2 --db gen/kraken-db --report gen/report.txt --output gen/classified.txt gen/reads.fq", ["/repo/gen/classified.txt", "/repo/gen/report.txt"]],
    ["kraken2 --db gen/kraken-db gen/reads.fq", []],
    ["kraken2-build --build --db gen/kraken-db", ["/repo/gen/kraken-db"]],
    ["bracken -d gen/kraken-db -i gen/report.txt -o gen/abundance.txt -r 150 -l S", ["/repo/gen/abundance.txt"]],
    ["spades.py --pe1-1 gen/r1.fq --pe1-2 gen/r2.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["metaspades.py -1 gen/r1.fq -2 gen/r2.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["rnaspades.py -1 gen/r1.fq -2 gen/r2.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["megahit -1 gen/r1.fq -2 gen/r2.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["megahit -1 gen/r1.fq -2 gen/r2.fq", ["/repo/megahit_out"]],
    ["flye --nano-hq gen/reads.fq --genome-size 5m --out-dir gen/assembly", ["/repo/gen/assembly"]],
    ["unicycler -1 gen/r1.fq -2 gen/r2.fq -l gen/long.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["hifiasm -o gen/asm -t 32 gen/hifi.fq.gz", ["/repo/gen/asm.bp.p_ctg.gfa"]],
    ["canu -p sample -d gen/canu genomeSize=5m -pacbio-hifi gen/hifi.fq.gz", ["/repo/gen/canu/sample.contigs.fasta"]],
    ["clustalo -i gen/seqs.fa -o gen/alignment.fa", ["/repo/gen/alignment.fa"]],
    ["muscle -align gen/seqs.fa -output gen/alignment.fa", ["/repo/gen/alignment.fa"]],
    ["mafft --auto gen/seqs.fa", []],
    ["iqtree2 -s gen/alignment.fa -pre gen/tree -m GTR -B 1000", ["/repo/gen/tree.treefile", "/repo/gen/tree.iqtree", "/repo/gen/tree.log"]],
    ["iqtree -s gen/alignment.fa", ["/repo/gen/alignment.fa.treefile", "/repo/gen/alignment.fa.iqtree", "/repo/gen/alignment.fa.log"]],
    ["raxml-ng --msa gen/alignment.fa --prefix gen/tree --model GTR --search", ["/repo/gen/tree.raxml.bestTree", "/repo/gen/tree.raxml.log"]],
    ["fasttree gen/alignment.fa", []],
    ["fasttreemp -nt gen/alignment.fa", []],
    ["seqret -sequence gen/in.fa -outseq gen/out.fa", ["/repo/gen/out.fa"]],
    ["transeq -sequence gen/in.fa -outseq gen/protein.faa", ["/repo/gen/protein.faa"]],
    ["revseq -sequence gen/in.fa -outseq gen/revcomp.fa", ["/repo/gen/revcomp.fa"]],
    ["getorf -sequence gen/in.fa -outseq gen/orfs.faa", ["/repo/gen/orfs.faa"]],
    ["needle -asequence gen/a.fa -bsequence gen/b.fa -outfile gen/align.txt", ["/repo/gen/align.txt"]],
    ["water -asequence gen/a.fa -bsequence gen/b.fa -outfile gen/align.txt", ["/repo/gen/align.txt"]],
    ["fasterq-dump SRR12345678 --split-files -O gen/fastq", ["/repo/gen/fastq/SRR12345678_1.fastq", "/repo/gen/fastq/SRR12345678_2.fastq"]],
    ["fastq-dump --split-files -O gen/fastq SRR12345678", ["/repo/gen/fastq/SRR12345678_1.fastq", "/repo/gen/fastq/SRR12345678_2.fastq"]],
    ["prefetch SRR12345678 -O gen/sra", ["/repo/gen/sra/SRR12345678/SRR12345678.sra"]],
    ["checkm2 predict --input gen/bins --output-directory gen/checkm2", ["/repo/gen/checkm2"]],
    ["gtdbtk classify_wf --genome_dir gen/bins --out_dir gen/gtdbtk", ["/repo/gen/gtdbtk"]],
    ["conda run -n bio samtools sort -o gen/aln.sorted.bam gen/aln.bam", ["/repo/gen/aln.sorted.bam"]],
    ["timeout 3600 bwa index gen/ref.fa", ["/repo/gen/ref.fa.amb", "/repo/gen/ref.fa.ann", "/repo/gen/ref.fa.bwt", "/repo/gen/ref.fa.pac", "/repo/gen/ref.fa.sa"]],
    ["python3 spades.py -o gen/assembly", ["/repo/gen/assembly"]],
    ["xvfb-run -a -e gen/xvfb.err fastqc --outdir gen/qc gen/sample.fastq.gz", ["/repo/gen/xvfb.err", "/repo/gen/qc/sample_fastqc.html", "/repo/gen/qc/sample_fastqc.zip"]],
    ["env OMP_NUM_THREADS=4 samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["nice -n 10 samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["env -u FOO nice -n 10 samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["apptainer exec img.sif samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["singularity exec --bind gen:/data --cleanenv img.sif samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["apptainer exec -B gen:/data -e img.sif samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["apptainer --silent exec img.sif env OMP_NUM_THREADS=4 samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["conda run -n bio nice -n 10 samtools sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["apptainer exec img.sif echo hi", []],
    ["apptainer exec img.sif", []],
    ["env OMP_NUM_THREADS=4 echo hi", []],
    ["nice -n 10 echo hi", []],
    ["mmseqs easy-search --search-type 2 gen/query.faa gen/target.faa gen/hits.tsv gen/tmp", ["/repo/gen/hits.tsv"]],
    ["mmseqs easy-search --unknown-opt gen/value gen/query.faa gen/target.faa gen/hits.tsv gen/tmp", ["/repo/gen/hits.tsv"]],
    ["mmseqs easy-search --exhaustive-search gen/query.faa gen/target.faa gen/hits.tsv gen/tmp", ["/repo/gen/hits.tsv"]],
    ["trimmomatic -threads 4 PE gen/r1.fq.gz gen/r2.fq.gz gen/1P.fq.gz gen/1U.fq.gz gen/2P.fq.gz gen/2U.fq.gz LEADING:3", ["/repo/gen/1P.fq.gz", "/repo/gen/1U.fq.gz", "/repo/gen/2P.fq.gz", "/repo/gen/2U.fq.gz"]],
    ["trimmomatic PE -unknownopt gen/value gen/r1.fq.gz gen/r2.fq.gz gen/1P.fq.gz gen/1U.fq.gz gen/2P.fq.gz gen/2U.fq.gz", ["/repo/gen/1P.fq.gz", "/repo/gen/1U.fq.gz", "/repo/gen/2P.fq.gz", "/repo/gen/2U.fq.gz"]],
    ["seqret gen/in.fa gen/out.fa -sformat fasta", ["/repo/gen/out.fa"]],
    ["seqret gen/in.fa gen/out.fa -unknownqual gen/value", ["/repo/gen/out.fa"]],
    ["bcftools query -f --help -o gen/sites.txt gen/calls.vcf.gz", ["/repo/gen/sites.txt"]],
    ["bcftools query --format --help -o gen/sites.txt gen/calls.vcf.gz", ["/repo/gen/sites.txt"]],
    ["bcftools query -f %CHROM -o gen/sites.txt --help", []],
    ["snippy --outdir gen/snippy --ref --dry-run", ["/repo/gen/snippy/snps.vcf", "/repo/gen/snippy/snps.consensus.fa"]],
    ["snippy --force --dry-run --outdir gen/snippy --ref gen/ref.fa", []],
    ["trim_galore --paired --help gen/r1.fq.gz gen/r2.fq.gz", []],
    ["samtools sort -o gen/out.bam gen/in.bam -- --help", ["/repo/gen/out.bam"]],
    ["samtools sort --help", []],
    ["salmon quant --help", []],
    ["fastp --help", []],
    ["snippy --dry-run --outdir gen/snippy --ref gen/ref.fa", []],
    ["samtools sort -o $OUT gen/aln.bam", []],
    ["bcftools call -o https://example.com/calls.vcf gen/pileup.bcf", []],
    ["samtools sort -o - gen/aln.bam", []],
    ["pnpm run align", []],
    ["constructor -o gen/out.fa gen/in.fa", []],
    ["samtools --constructor -o gen/out.bam gen/in.bam", []],
    ["echo gen/aln.bam > gen/list.txt", ["/repo/gen/list.txt"]],
    ["samtools sort -o gen/aln.sorted.bam gen/aln.bam | tee gen/log.txt", ["/repo/gen/aln.sorted.bam", "/repo/gen/log.txt"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
