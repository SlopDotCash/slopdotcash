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

describe("shellWrites GATK tools", () => {
  it("counts what a GATK tool writes", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -R ref.fa -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk Mutect2 -I tumor.bam -R ref.fa --output gen/somatic.vcf.gz", "/repo")).toEqual(["/repo/gen/somatic.vcf.gz"]);
    expect(shellWrites("gatk MarkDuplicates -I in.bam -O gen/dedup.bam -M gen/metrics.txt", "/repo")).toEqual(["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]);
    expect(shellWrites("gatk BaseRecalibrator -I in.bam -R ref.fa --known-sites sites.vcf -O gen/recal.table", "/repo")).toEqual(["/repo/gen/recal.table"]);
    expect(shellWrites("gatk ApplyBQSR -I in.bam -R ref.fa --bqsr-recal-file recal.table -O gen/recal.bam", "/repo")).toEqual(["/repo/gen/recal.bam"]);
    expect(shellWrites("gatk GenomicsDBImport -V calls.g.vcf.gz --genomicsdb-workspace-path gen/workspace", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("gatk GenotypeGVCFs -R ref.fa -V gendb://workspace -O gen/genotyped.vcf.gz", "/repo")).toEqual(["/repo/gen/genotyped.vcf.gz"]);
    expect(shellWrites("gatk SelectVariants -V in.vcf.gz --select-type-to-include SNP -O gen/snps.vcf.gz", "/repo")).toEqual(["/repo/gen/snps.vcf.gz"]);
    expect(shellWrites("gatk CollectSequencingArtifactMetrics -I in.bam -R ref.fa -O gen/artifacts", "/repo")).toEqual(["/repo/gen/artifacts"]);
    expect(shellWrites("picard MarkDuplicates I=in.bam O=gen/dedup.bam M=gen/metrics.txt", "/repo")).toEqual(["/repo/gen/dedup.bam", "/repo/gen/metrics.txt"]);
    expect(shellWrites("sudo gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("cd gen && gatk HaplotypeCaller -I in.bam -O calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("gatk --list", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -R ref.fa", "/repo")).toEqual([]);
    expect(shellWrites("gatk --help", "/repo")).toEqual([]);
    expect(shellWrites("picard MarkDuplicates I=in.bam", "/repo")).toEqual([]);
  });
});
