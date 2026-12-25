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

describe("shellWrites bioinformatics tools", () => {
  it("counts the file a bioinformatics tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["tee gen/f", ["/repo/gen/f"]],
    ["samtools view -b -o gen/out.bam gen/in.sam", ["/repo/gen/out.bam"]],
    ["samtools view -bh -U gen/unselected.bam -o gen/out.bam gen/in.bam chr1:1-1000", ["/repo/gen/out.bam", "/repo/gen/unselected.bam"]],
    ["samtools sort -@ 8 -o gen/sorted.bam gen/in.bam", ["/repo/gen/sorted.bam"]],
    ["samtools sort -n -T gen/tmp -O BAM -o gen/namesort.bam gen/in.bam", ["/repo/gen/namesort.bam"]],
    ["samtools merge -f gen/merged.bam gen/a.bam gen/b.bam", ["/repo/gen/merged.bam"]],
    ["samtools merge -o gen/merged.bam gen/a.bam gen/b.bam", ["/repo/gen/merged.bam"]],
    ["samtools collate -o gen/collated.bam gen/in.bam", ["/repo/gen/collated.bam"]],
    ["samtools fixmate -m gen/in.bam gen/out.bam", ["/repo/gen/out.bam"]],
    ["samtools markdup -r -f gen/stats.txt gen/in.bam gen/out.bam", ["/repo/gen/out.bam", "/repo/gen/stats.txt"]],
    ["samtools index gen/in.bam", ["/repo/gen/in.bam.bai"]],
    ["samtools index -c gen/in.cram", ["/repo/gen/in.cram.csi"]],
    ["samtools index gen/in.bam gen/custom.bai", ["/repo/gen/custom.bai"]],
    ["samtools faidx gen/ref.fa", ["/repo/gen/ref.fa.fai"]],
    ["samtools dict -o gen/ref.dict gen/ref.fa", ["/repo/gen/ref.dict"]],
    ["samtools fastq -1 gen/r1.fq -2 gen/r2.fq -0 gen/other.fq -s gen/single.fq gen/in.bam", ["/repo/gen/r1.fq", "/repo/gen/r2.fq", "/repo/gen/other.fq", "/repo/gen/single.fq"]],
    ["samtools import -o gen/out.bam gen/reads.fq", ["/repo/gen/out.bam"]],
    ["samtools addreplacerg -r ID:sample -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["samtools depth -o gen/depth.txt gen/in.bam", ["/repo/gen/depth.txt"]],
    ["samtools coverage -o gen/coverage.txt gen/in.bam", ["/repo/gen/coverage.txt"]],
    ["samtools mpileup -f gen/ref.fa -o gen/pileup.txt gen/in.bam", ["/repo/gen/pileup.txt"]],
    ["samtools flagstat gen/in.bam", []],
    ["samtools idxstats gen/in.bam", []],
    ["samtools view -h gen/in.bam", []],
    ["samtools view -b gen/in.sam > gen/out.bam", ["/repo/gen/out.bam"]],
    ["samtools sort -o - gen/in.bam", []],
    ["samtools sort -o $DEST gen/in.bam", []],
    ["bcftools view -Oz -o gen/out.vcf.gz gen/in.vcf", ["/repo/gen/out.vcf.gz"]],
    ["bcftools norm -f gen/ref.fa -m -any -Oz -o gen/norm.vcf.gz gen/in.vcf.gz", ["/repo/gen/norm.vcf.gz"]],
    ["bcftools filter -i 'QUAL>20' -o gen/filtered.vcf gen/in.vcf", ["/repo/gen/filtered.vcf"]],
    ["bcftools annotate -a gen/annot.vcf.gz -c ID -o gen/out.vcf gen/in.vcf", ["/repo/gen/out.vcf"]],
    ["bcftools merge -o gen/merged.vcf.gz -Oz gen/a.vcf.gz gen/b.vcf.gz", ["/repo/gen/merged.vcf.gz"]],
    ["bcftools concat -a -Oz -o gen/all.vcf.gz gen/a.vcf.gz gen/b.vcf.gz", ["/repo/gen/all.vcf.gz"]],
    ["bcftools call -m -v -Oz -o gen/calls.vcf.gz gen/in.bcf", ["/repo/gen/calls.vcf.gz"]],
    ["bcftools mpileup -f gen/ref.fa -Ou -o gen/pileup.bcf gen/in.bam", ["/repo/gen/pileup.bcf"]],
    ["bcftools consensus -f gen/ref.fa -o gen/consensus.fa gen/in.vcf.gz", ["/repo/gen/consensus.fa"]],
    ["bcftools query -f '%CHROM\\t%POS\\n' -o gen/sites.txt gen/in.vcf", ["/repo/gen/sites.txt"]],
    ["bcftools index gen/in.vcf.gz", ["/repo/gen/in.vcf.gz.csi"]],
    ["bcftools index -t gen/in.vcf.gz", ["/repo/gen/in.vcf.gz.tbi"]],
    ["bcftools index -o gen/custom.csi gen/in.bcf", ["/repo/gen/custom.csi"]],
    ["bcftools isec -p gen/isec gen/a.vcf.gz gen/b.vcf.gz", ["/repo/gen/isec"]],
    ["bcftools stats gen/in.vcf.gz", []],
    ["bcftools head gen/in.vcf.gz", []],
    ["bcftools view gen/in.vcf.gz", []],
    ["bedtools getfasta -fi gen/ref.fa -bed gen/in.bed -fo gen/out.fa", ["/repo/gen/out.fa"]],
    ["bedtools maskfasta -fi gen/ref.fa -bed gen/in.bed -fo gen/masked.fa", ["/repo/gen/masked.fa"]],
    ["bedtools bamtofastq -i gen/in.bam -fq gen/r1.fq -fq2 gen/r2.fq", ["/repo/gen/r1.fq", "/repo/gen/r2.fq"]],
    ["bedtools split -i gen/in.bed -p gen/pieces -n 4", ["/repo/gen/pieces"]],
    ["bedtools intersect -a gen/a.bed -b gen/b.bed", []],
    ["bedtools merge -i gen/in.bed > gen/merged.bed", ["/repo/gen/merged.bed"]],
    ["gatk HaplotypeCaller -R gen/ref.fa -I gen/in.bam -O gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz"]],
    ["gatk Mutect2 -R gen/ref.fa -I gen/tumor.bam -O gen/somatic.vcf.gz", ["/repo/gen/somatic.vcf.gz"]],
    ["gatk MarkDuplicates -I gen/in.bam -O gen/dedup.bam -M gen/metrics.txt", ["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]],
    ["gatk BaseRecalibrator -R gen/ref.fa -I gen/in.bam --known-sites gen/dbsnp.vcf -O gen/recal.table", ["/repo/gen/recal.table"]],
    ["gatk CreateSequenceDictionary -R gen/ref.fa -O gen/ref.dict", ["/repo/gen/ref.dict"]],
    ["gatk IndexFeatureFile -I gen/in.vcf.gz", ["/repo/gen/in.vcf.gz.tbi"]],
    ["gatk --java-options -Xmx4g SortSam -I gen/in.bam -O gen/sorted.bam", ["/repo/gen/sorted.bam"]],
    ["picard MarkDuplicates I=gen/in.bam O=gen/dedup.bam M=gen/metrics.txt", ["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]],
    ["java -jar /opt/picard.jar SortSam I=gen/in.bam O=gen/sorted.bam SORT_ORDER=coordinate", ["/repo/gen/sorted.bam"]],
    ["picard BuildBamIndex I=gen/in.bam", ["/repo/gen/in.bam.bai"]],
    ["picard SamToFastq I=gen/in.bam FASTQ=gen/r1.fq SECOND_END_FASTQ=gen/r2.fq", ["/repo/gen/r1.fq", "/repo/gen/r2.fq"]],
    ["picard CollectInsertSizeMetrics I=gen/in.bam O=gen/metrics.txt H=gen/histogram.pdf", ["/repo/gen/metrics.txt", "/repo/gen/histogram.pdf"]],
    ["gatk --help", []],
    ["blastn -query gen/q.fa -db gen/db -out gen/hits.tsv -outfmt 6 -evalue 1e-5", ["/repo/gen/hits.tsv"]],
    ["blastp -query gen/q.fa -db nr -out gen/hits.txt -num_threads 8", ["/repo/gen/hits.txt"]],
    ["makeblastdb -in gen/ref.fa -dbtype nucl -out gen/refdb", ["/repo/gen/refdb"]],
    ["blastdbcmd -db gen/refdb -entry chr1 -out gen/chr1.fa", ["/repo/gen/chr1.fa"]],
    ["windowmasker -in gen/ref.fa -mk_counts -out gen/counts.txt", ["/repo/gen/counts.txt"]],
    ["blastn -query gen/q.fa -db gen/db -out -", []],
    ["bwa index -p gen/refidx gen/ref.fa", ["/repo/gen/refidx"]],
    ["bwa index gen/ref.fa", ["/repo/gen/ref.fa"]],
    ["bwa mem -t 8 gen/ref.fa gen/r1.fq gen/r2.fq", []],
    ["bowtie2 -x gen/idx -1 gen/r1.fq -2 gen/r2.fq -S gen/out.sam", ["/repo/gen/out.sam"]],
    ["bowtie2 -x gen/idx -U gen/reads.fq --un gen/unmapped.fq", ["/repo/gen/unmapped.fq"]],
    ["bowtie2-build gen/ref.fa gen/idx", ["/repo/gen/idx"]],
    ["hisat2 -x gen/idx -1 gen/r1.fq -2 gen/r2.fq -S gen/out.sam --summary-file gen/summary.txt", ["/repo/gen/out.sam", "/repo/gen/summary.txt"]],
    ["hisat2-build -p 8 gen/ref.fa gen/idx", ["/repo/gen/idx"]],
    ["minimap2 -ax map-ont -t 8 -o gen/out.sam gen/ref.fa gen/reads.fq", ["/repo/gen/out.sam"]],
    ["minimap2 -d gen/ref.mmi gen/ref.fa", ["/repo/gen/ref.mmi"]],
    ["minimap2 -ax sr gen/ref.fa gen/r1.fq gen/r2.fq", []],
    ["STAR --runMode genomeGenerate --genomeDir gen/staridx --genomeFastaFiles gen/ref.fa --sjdbGTFfile gen/annot.gtf", ["/repo/gen/staridx"]],
    ["STAR --genomeDir gen/staridx --readFilesIn gen/r1.fq gen/r2.fq --outFileNamePrefix gen/run_ --outSAMtype BAM SortedByCoordinate", ["/repo/gen/run_"]],
    ["STAR --genomeDir gen/staridx --readFilesIn gen/r1.fq", ["/repo/Log.out"]],
    ["lastdb gen/lastdb gen/ref.fa", ["/repo/gen/lastdb"]],
    ["subread-align -i gen/idx -r gen/r1.fq -R gen/r2.fq -o gen/out.bam -T 8", ["/repo/gen/out.bam"]],
    ["subread-buildindex -o gen/idx gen/ref.fa", ["/repo/gen/idx"]],
    ["featureCounts -a gen/annot.gtf -o gen/counts.txt -T 8 gen/in.bam", ["/repo/gen/counts.txt"]],
    ["pbmm2 align --preset HIFI --sort gen/ref.fa gen/reads.bam gen/out.bam", ["/repo/gen/out.bam"]],
    ["fastqc -o gen/qc gen/reads.fastq.gz", ["/repo/gen/qc"]],
    ["fastqc gen/reads.fastq.gz", ["/repo/gen/reads_fastqc.html"]],
    ["multiqc -o gen/report gen/qc", ["/repo/gen/report/multiqc_report.html"]],
    ["multiqc gen/qc", ["/repo/multiqc_report.html"]],
    ["fastp -i gen/r1.fq -I gen/r2.fq -o gen/clean1.fq -O gen/clean2.fq", ["/repo/gen/clean1.fq", "/repo/gen/clean2.fq", "/repo/fastp.html", "/repo/fastp.json"]],
    ["fastp -i gen/r1.fq -o gen/clean.fq -h gen/report.html -j gen/report.json", ["/repo/gen/clean.fq", "/repo/gen/report.html", "/repo/gen/report.json"]],
    ["cutadapt -a AGATCGGAAGAGC -o gen/trimmed.fq gen/reads.fq", ["/repo/gen/trimmed.fq"]],
    ["cutadapt -a AGATCGGAAGAGC -A AGATCGGAAGAGC -o gen/r1.fq -p gen/r2.fq gen/in1.fq gen/in2.fq", ["/repo/gen/r1.fq", "/repo/gen/r2.fq"]],
    ["cutadapt -a AGATCGGAAGAGC gen/reads.fq", []],
    ["trimmomatic PE -threads 8 gen/r1.fq gen/r2.fq gen/r1P.fq gen/r1U.fq gen/r2P.fq gen/r2U.fq LEADING:3 TRAILING:3 SLIDINGWINDOW:4:15 MINLEN:36", ["/repo/gen/r1P.fq", "/repo/gen/r1U.fq", "/repo/gen/r2P.fq", "/repo/gen/r2U.fq"]],
    ["java -jar /opt/trimmomatic-0.39.jar SE gen/reads.fq gen/trimmed.fq LEADING:3 MINLEN:36", ["/repo/gen/trimmed.fq"]],
    ["trim_galore --paired -o gen/trimmed gen/r1.fq gen/r2.fq", ["/repo/gen/trimmed"]],
    ["sickle pe -f gen/r1.fq -r gen/r2.fq -t sanger -o gen/r1.trim.fq -p gen/r2.trim.fq -s gen/single.fq", ["/repo/gen/r1.trim.fq", "/repo/gen/r2.trim.fq", "/repo/gen/single.fq"]],
    ["seqkit seq -o gen/out.fa gen/in.fa", ["/repo/gen/out.fa"]],
    ["seqkit split -O gen/pieces gen/in.fa", ["/repo/gen/pieces"]],
    ["seqtk seq -A gen/in.fq", []],
    ["bbduk.sh in=gen/reads.fq out=gen/clean.fq ref=gen/adapters.fa stats=gen/stats.txt", ["/repo/gen/clean.fq", "/repo/gen/stats.txt"]],
    ["bbmap.sh in=gen/reads.fq ref=gen/ref.fa out=gen/out.sam covstats=gen/cov.txt", ["/repo/gen/out.sam", "/repo/gen/cov.txt"]],
    ["fastq_quality_trimmer -t 20 -l 30 -i gen/in.fq -o gen/out.fq", ["/repo/gen/out.fq"]],
    ["prinseq-lite.pl -fastq gen/in.fq -out_good gen/good -out_bad gen/bad -min_len 50", ["/repo/gen/good", "/repo/gen/bad"]],
    ["spades.py -1 gen/r1.fq -2 gen/r2.fq -o gen/assembly -t 8", ["/repo/gen/assembly"]],
    ["python3 spades.py --careful -s gen/reads.fq -o gen/assembly", ["/repo/gen/assembly"]],
    ["megahit -1 gen/r1.fq -2 gen/r2.fq -o gen/megahit_out", ["/repo/gen/megahit_out"]],
    ["megahit -r gen/reads.fq", ["/repo/megahit_out"]],
    ["flye --pacbio-hifi gen/reads.fq --out-dir gen/flye_out --genome-size 5m", ["/repo/gen/flye_out"]],
    ["canu -p genome -d gen/canu_out genomeSize=5m -pacbio gen/reads.fq", ["/repo/gen/canu_out"]],
    ["hifiasm -o gen/asm -t 16 gen/reads.fq", ["/repo/gen/asm"]],
    ["unicycler -1 gen/r1.fq -2 gen/r2.fq -o gen/unicycler_out", ["/repo/gen/unicycler_out"]],
    ["skesa --reads gen/r1.fq,gen/r2.fq --contigs_out gen/contigs.fa", ["/repo/gen/contigs.fa"]],
    ["velveth gen/velvet 31 -fastq -shortPaired gen/r1.fq gen/r2.fq", ["/repo/gen/velvet"]],
    ["velvetg gen/velvet -cov_cutoff auto", ["/repo/gen/velvet"]],
    ["prokka --outdir gen/prokka --prefix sample gen/contigs.fa", ["/repo/gen/prokka"]],
    ["bakta --db gen/bakta_db --output gen/bakta_out gen/contigs.fa", ["/repo/gen/bakta_out"]],
    ["quast.py -o gen/quast -r gen/ref.fa gen/contigs.fa", ["/repo/gen/quast"]],
    ["busco -i gen/contigs.fa -o sample -m genome -l bacteria_odb10 --out_path gen/busco", ["/repo/gen/busco/sample"]],
    ["checkm lineage_wf -t 8 -x fa gen/bins gen/checkm_out", ["/repo/gen/checkm_out"]],
    ["gtdbtk classify_wf --genome_dir gen/bins --out_dir gen/gtdbtk_out --cpus 8", ["/repo/gen/gtdbtk_out"]],
    ["salmon index -t gen/transcripts.fa -i gen/salmon_idx", ["/repo/gen/salmon_idx"]],
    ["salmon quant -i gen/salmon_idx -l A -1 gen/r1.fq -2 gen/r2.fq -o gen/quant", ["/repo/gen/quant"]],
    ["kallisto index -i gen/kallisto.idx gen/transcripts.fa", ["/repo/gen/kallisto.idx"]],
    ["kallisto quant -i gen/kallisto.idx -o gen/quant -b 100 gen/r1.fq gen/r2.fq", ["/repo/gen/quant"]],
    ["stringtie gen/in.bam -o gen/transcripts.gtf -A gen/abundance.tab -p 8", ["/repo/gen/transcripts.gtf", "/repo/gen/abundance.tab"]],
    ["gffread gen/annot.gff -o gen/annot.gtf -w gen/transcripts.fa", ["/repo/gen/annot.gtf", "/repo/gen/transcripts.fa"]],
    ["gffcompare -o gen/compare -r gen/ref.gtf gen/in.gtf", ["/repo/gen/compare"]],
    ["rsem-prepare-reference --gtf gen/annot.gtf gen/ref.fa gen/rsem_ref", ["/repo/gen/rsem_ref"]],
    ["rsem-calculate-expression --paired-end gen/r1.fq gen/r2.fq gen/rsem_ref gen/sample", ["/repo/gen/sample"]],
    ["freebayes -f gen/ref.fa -b gen/in.bam -v gen/calls.vcf", ["/repo/gen/calls.vcf"]],
    ["octopus -R gen/ref.fa -I gen/in.bam -o gen/calls.vcf.gz", ["/repo/gen/calls.vcf.gz"]],
    ["lofreq call -f gen/ref.fa -o gen/calls.vcf gen/in.bam", ["/repo/gen/calls.vcf"]],
    ["run_deepvariant --model_type=WGS --ref=gen/ref.fa --reads=gen/in.bam --output_vcf=gen/calls.vcf.gz --output_gvcf=gen/calls.g.vcf.gz", ["/repo/gen/calls.vcf.gz", "/repo/gen/calls.g.vcf.gz"]],
    ["configManta.py --bam gen/in.bam --referenceFasta gen/ref.fa --runDir gen/manta", ["/repo/gen/manta"]],
    ["vep -i gen/in.vcf -o gen/annotated.vcf --cache --species homo_sapiens --stats_file gen/vep_stats.txt", ["/repo/gen/annotated.vcf", "/repo/gen/vep_stats.txt"]],
    ["table_annovar.pl gen/in.avinput gen/humandb -out gen/annotated -buildver hg38 -protocol refGene -operation g", ["/repo/gen/annotated"]],
    ["java -jar /opt/snpEff.jar ann -stats gen/stats.html GRCh38.99 gen/in.vcf", ["/repo/gen/stats.html"]],
    ["hmmsearch --tblout gen/hits.tbl -o gen/hits.out -E 1e-5 gen/profile.hmm gen/proteins.fa", ["/repo/gen/hits.out", "/repo/gen/hits.tbl"]],
    ["hmmscan --domtblout gen/dom.tbl gen/Pfam-A.hmm gen/proteins.fa", ["/repo/gen/dom.tbl"]],
    ["hmmbuild gen/profile.hmm gen/alignment.sto", ["/repo/gen/profile.hmm"]],
    ["hmmpress gen/Pfam-A.hmm", ["/repo/gen/Pfam-A.hmm.h3f"]],
    ["hmmalign -o gen/aligned.sto gen/profile.hmm gen/seqs.fa", ["/repo/gen/aligned.sto"]],
    ["cmsearch --tblout gen/hits.tbl gen/model.cm gen/seqs.fa", ["/repo/gen/hits.tbl"]],
    ["diamond blastp -d gen/db -q gen/proteins.fa -o gen/hits.tsv -f 6", ["/repo/gen/hits.tsv"]],
    ["diamond makedb --in gen/proteins.fa -d gen/db", ["/repo/gen/db"]],
    ["diamond view -a gen/hits.daa -o gen/hits.tsv", ["/repo/gen/hits.tsv"]],
    ["mmseqs easy-search gen/query.fa gen/target.fa gen/result.tsv gen/tmp", ["/repo/gen/result.tsv"]],
    ["mmseqs createdb gen/seqs.fa gen/seqdb", ["/repo/gen/seqdb"]],
    ["mmseqs easy-cluster gen/seqs.fa gen/clusters gen/tmp", ["/repo/gen/clusters"]],
    ["foldseek easy-search gen/query.pdb gen/targetdb gen/result.tsv gen/tmp", ["/repo/gen/result.tsv"]],
    ["cd-hit -i gen/seqs.fa -o gen/clustered.fa -c 0.9", ["/repo/gen/clustered.fa"]],
    ["vsearch --derep_fulllength gen/in.fa --output gen/derep.fa --sizeout", ["/repo/gen/derep.fa"]],
    ["vsearch --usearch_global gen/in.fa --db gen/ref.fa --blast6out gen/hits.tsv --id 0.97", ["/repo/gen/hits.tsv"]],
    ["muscle -align gen/in.fa -output gen/aligned.fa", ["/repo/gen/aligned.fa"]],
    ["clustalo -i gen/in.fa -o gen/aligned.fa --threads 8", ["/repo/gen/aligned.fa"]],
    ["kalign -i gen/in.fa -o gen/aligned.fa", ["/repo/gen/aligned.fa"]],
    ["famsa gen/in.fa gen/aligned.fa", ["/repo/gen/aligned.fa"]],
    ["mafft --auto gen/in.fa", []],
    ["FastTree -nt -gtr -log gen/fasttree.log gen/aligned.fa", ["/repo/gen/fasttree.log"]],
    ["FastTree -nt gen/aligned.fa", []],
    ["iqtree2 -s gen/aligned.fa -m GTR+G --prefix gen/run -B 1000", ["/repo/gen/run.treefile"]],
    ["iqtree2 -s gen/aligned.fa -m GTR+G", ["/repo/gen/aligned.fa.treefile"]],
    ["raxmlHPC -s gen/aligned.fa -n run1 -m GTRGAMMA -w gen/raxml", ["/repo/gen/raxml/RAxML_bestTree.run1"]],
    ["raxml-ng --msa gen/aligned.fa --model GTR+G --prefix gen/run", ["/repo/gen/run.raxml.bestTree"]],
    ["plink --bfile gen/data --make-bed --out gen/filtered --maf 0.05", ["/repo/gen/filtered"]],
    ["plink2 --pfile gen/data --freq --out gen/freq", ["/repo/gen/freq"]],
    ["vcftools --gzvcf gen/in.vcf.gz --freq --out gen/freq", ["/repo/gen/freq"]],
    ["angsd -bam gen/bamlist.txt -out gen/glf -doGlf 2 -GL 1", ["/repo/gen/glf"]],
    ["admixture gen/data.bed 3", ["/repo/data.3.Q"]],
    ["treemix -i gen/freq.gz -o gen/treemix_out -m 2", ["/repo/gen/treemix_out"]],
    ["kraken2 --db gen/kraken_db --output gen/kraken.out --report gen/kraken.report gen/reads.fq", ["/repo/gen/kraken.out", "/repo/gen/kraken.report"]],
    ["kraken2-build --db gen/kraken_db --build --threads 8", ["/repo/gen/kraken_db"]],
    ["bracken -d gen/kraken_db -i gen/kraken.report -o gen/bracken.out -w gen/bracken.report", ["/repo/gen/bracken.out", "/repo/gen/bracken.report"]],
    ["centrifuge -x gen/idx -U gen/reads.fq -S gen/classification.tsv --report-file gen/report.tsv", ["/repo/gen/classification.tsv", "/repo/gen/report.tsv"]],
    ["kaiju -t gen/nodes.dmp -f gen/kaiju.fmi -i gen/reads.fq -o gen/kaiju.out", ["/repo/gen/kaiju.out"]],
    ["metaphlan gen/reads.fq --input_type fastq -o gen/profile.txt", ["/repo/gen/profile.txt"]],
    ["humann --input gen/reads.fq --output gen/humann_out --threads 8", ["/repo/gen/humann_out"]],
    ["qiime tools import --type SampleData[SequencesWithQuality] --input-path gen/reads.fq --output-path gen/reads.qza", ["/repo/gen/reads.qza"]],
    ["qiime feature-table summarize --i-table gen/table.qza --o-visualization gen/table.qzv", ["/repo/gen/table.qzv"]],
    ["sourmash sketch dna -o gen/sig.zip gen/genome.fa", ["/repo/gen/sig.zip"]],
    ["macs2 callpeak -t gen/treat.bam -c gen/control.bam -n sample --outdir gen/macs2", ["/repo/gen/macs2/sample_peaks.xls"]],
    ["macs2 bdgcmp -t gen/treat.bdg -c gen/control.bdg -o gen/score.bdg -m ppois", ["/repo/gen/score.bdg"]],
    ["makeTagDirectory gen/tagdir gen/in.bam", ["/repo/gen/tagdir"]],
    ["findPeaks gen/tagdir -o gen/peaks.txt -style factor", ["/repo/gen/peaks.txt"]],
    ["bamCoverage -b gen/in.bam -o gen/coverage.bw --normalizeUsing CPM", ["/repo/gen/coverage.bw"]],
    ["computeMatrix reference-point -S gen/coverage.bw -R gen/regions.bed -o gen/matrix.gz", ["/repo/gen/matrix.gz"]],
    ["plotHeatmap -m gen/matrix.gz -o gen/heatmap.png", ["/repo/gen/heatmap.png"]],
    ["bismark --genome gen/bisulfite_genome -1 gen/r1.fq -2 gen/r2.fq --output_dir gen/bismark_out", ["/repo/gen/bismark_out"]],
    ["MethylDackel extract gen/ref.fa gen/in.bam -o gen/methylation", ["/repo/gen/methylation"]],
    ["bedGraphToBigWig gen/in.bedgraph gen/chrom.sizes gen/out.bw", ["/repo/gen/out.bw"]],
    ["bedToBigBed gen/in.bed gen/chrom.sizes gen/out.bb", ["/repo/gen/out.bb"]],
    ["twoBitToFa gen/genome.2bit gen/genome.fa", ["/repo/gen/genome.fa"]],
    ["liftOver gen/in.bed gen/hg19ToHg38.chain gen/out.bed gen/unmapped.bed", ["/repo/gen/out.bed", "/repo/gen/unmapped.bed"]],
    ["CrossMap.py bed gen/hg19ToHg38.chain gen/in.bed gen/out.bed", ["/repo/gen/out.bed"]],
    ["bgzip gen/in.vcf", ["/repo/gen/in.vcf.gz"]],
    ["bgzip -d gen/in.vcf.gz", ["/repo/gen/in.vcf"]],
    ["bgzip -c gen/in.vcf", []],
    ["tabix -p vcf gen/in.vcf.gz", ["/repo/gen/in.vcf.gz.tbi"]],
    ["tabix gen/in.vcf.gz chr1:1-1000", []],
    ["tabix -l gen/in.vcf.gz", []],
    ["dorado basecaller dna_r10.4.1_e8.2_400bps_hac gen/pod5 --output-dir gen/dorado_out", ["/repo/gen/dorado_out"]],
    ["guppy_basecaller -i gen/fast5 -s gen/guppy_out -c dna_r9.4.1_450bps_hac.cfg", ["/repo/gen/guppy_out"]],
    ["medaka_consensus -i gen/reads.fq -d gen/draft.fa -o gen/medaka_out", ["/repo/gen/medaka_out"]],
    ["nanopolish index -d gen/fast5 gen/reads.fq", ["/repo/gen/reads.fq.index"]],
    ["whatshap phase -o gen/phased.vcf --reference gen/ref.fa gen/in.vcf gen/in.bam", ["/repo/gen/phased.vcf"]],
    ["cellranger count --id=sample --transcriptome=gen/refdata --fastqs=gen/fastqs --sample=sample", ["/repo/sample"]],
    ["kb count -i gen/index.idx -g gen/t2g.txt -x 10xv3 -o gen/kb_out gen/r1.fq gen/r2.fq", ["/repo/gen/kb_out"]],
    ["colabfold_batch gen/seqs.fa gen/colabfold_out", ["/repo/gen/colabfold_out"]],
    ["fasterq-dump --split-files -O gen/fastqs SRR1234567", ["/repo/gen/fastqs"]],
    ["prefetch -O gen/sra SRR1234567", ["/repo/gen/sra"]],
    ["primer3_core -output=gen/primers.txt gen/input.txt", ["/repo/gen/primers.txt"]],
    ["seqret gen/in.fa gen/out.fa", ["/repo/gen/out.fa"]],
    ["needle -asequence gen/a.fa -bsequence gen/b.fa -outfile gen/aligned.txt", ["/repo/gen/aligned.txt"]],
    ["transeq gen/in.fa gen/proteins.fa", ["/repo/gen/proteins.fa"]],
    ["pepstats -sequence gen/proteins.fa -outfile gen/stats.txt", ["/repo/gen/stats.txt"]],
    ["conda run -n bio samtools sort -o gen/sorted.bam gen/in.bam", ["/repo/gen/sorted.bam"]],
    ["mamba run -n bio cutadapt -o gen/trimmed.fq gen/reads.fq", ["/repo/gen/trimmed.fq"]],
    ["uvx --from cutadapt cutadapt -o gen/trimmed.fq gen/reads.fq", ["/repo/gen/trimmed.fq"]],
    ["pnpm exec cutadapt -o gen/trimmed.fq gen/reads.fq", ["/repo/gen/trimmed.fq"]],
    ["pnpm run bio", []],
    ["sudo samtools index gen/in.bam", ["/repo/gen/in.bam.bai"]],
    ["fastqc --help", []],
    ["spades.py --help", []],
    ["samtools sort -o https://example.com/out.bam gen/in.bam", []],
    ["echo samtools sort -o gen/out.bam gen/in.bam", []],
    ["cd gen && samtools index in.bam", ["/repo/gen/in.bam.bai"]],
    ["constructor gen/out.bam", []],
    ["toString gen/out.bam", []],
    ["hasOwnProperty gen/out.bam", []],
    ["valueOf gen/out.bam", []],
    ["__proto__ gen/out.bam", []],
    ["samtools --constructor sort -o gen/out.bam gen/in.bam", ["/repo/gen/out.bam"]],
    ["cutadapt --constructor -o gen/trimmed.fq gen/reads.fq", ["/repo/gen/trimmed.fq"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
