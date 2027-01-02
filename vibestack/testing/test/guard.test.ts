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

describe("shellWrites gatk", () => {
  it("counts the file a GATK tool writes, and only that file", () => {
    expect(shellWrites("gatk HaplotypeCaller -R ref.fa -I in.bam -O gen/out.g.vcf.gz", "/repo")).toEqual(["/repo/gen/out.g.vcf.gz"]);
    expect(shellWrites("gatk Mutect2 -R ref.fa -I tumor.bam --output gen/somatic.vcf.gz", "/repo")).toEqual(["/repo/gen/somatic.vcf.gz"]);
    expect(shellWrites("gatk GenotypeGVCFs -R ref.fa -V cohort.g.vcf.gz -O gen/genotyped.vcf.gz", "/repo")).toEqual(["/repo/gen/genotyped.vcf.gz"]);
    expect(shellWrites("gatk BaseRecalibrator -I in.bam -R ref.fa --known-sites sites.vcf -O gen/recal.table", "/repo")).toEqual(["/repo/gen/recal.table"]);
    expect(shellWrites("gatk ApplyBQSR -I in.bam --bqsr-recal-file recal.table -O gen/recal.bam", "/repo")).toEqual(["/repo/gen/recal.bam"]);
    expect(shellWrites("gatk MarkDuplicatesSpark -I in.bam -O gen/dedup.bam", "/repo")).toEqual(["/repo/gen/dedup.bam"]);
    expect(shellWrites("gatk CollectInsertSizeMetrics -I in.bam -O gen/metrics.txt -H gen/histogram.pdf", "/repo")).toEqual(["/repo/gen/metrics.txt", "/repo/gen/histogram.pdf"]);
    expect(shellWrites("gatk FilterMutectCalls -V in.vcf.gz -O gen/filtered.vcf.gz", "/repo")).toEqual(["/repo/gen/filtered.vcf.gz"]);
    expect(shellWrites("gatk SelectVariants -V in.vcf.gz --select-type-to-include SNP -O gen/snps.vcf.gz", "/repo")).toEqual(["/repo/gen/snps.vcf.gz"]);
    expect(shellWrites("gatk CreateSequenceDictionary -R ref.fa -O gen/ref.dict", "/repo")).toEqual(["/repo/gen/ref.dict"]);
    expect(shellWrites("gatk --java-options -Xmx4g HaplotypeCaller -I in.bam -O gen/out.vcf.gz", "/repo")).toEqual(["/repo/gen/out.vcf.gz"]);
    expect(shellWrites("picard MarkDuplicates I=in.bam O=gen/dedup.bam M=gen/metrics.txt", "/repo")).toEqual(["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]);
    expect(shellWrites("picard SortSam I=in.bam O=gen/sorted.bam SORT_ORDER=coordinate", "/repo")).toEqual(["/repo/gen/sorted.bam"]);
    expect(shellWrites("cd gen && gatk HaplotypeCaller -I ../in.bam -O out.vcf.gz", "/repo")).toEqual(["/repo/gen/out.vcf.gz"]);
    expect(shellWrites("sudo gatk VariantFiltration -V in.vcf.gz -O gen/filtered.vcf.gz", "/repo")).toEqual(["/repo/gen/filtered.vcf.gz"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam", "/repo")).toEqual([]);
    expect(shellWrites("picard ValidateSamFile I=in.bam MODE=SUMMARY", "/repo")).toEqual([]);
    expect(shellWrites("gatk -O -", "/repo")).toEqual([]);
    expect(shellWrites("gatk -O /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("gatk -O https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("gatk -O $OUT", "/repo")).toEqual([]);
    expect(shellWrites("gatk --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
