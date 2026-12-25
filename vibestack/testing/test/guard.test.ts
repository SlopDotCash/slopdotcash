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

describe("shellWrites GATK tools", () => {
  it("counts the output option of a GATK tool", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -Ogen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam --output gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam --output=gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("sudo gatk Mutect2 -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("cd sub && gatk Mutect2 -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/sub/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk --java-options -Xmx4g HaplotypeCaller -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk --tmp-dir /tmp HaplotypeCaller -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
  });

  it("counts the long output options GATK tools name", () => {
    expect(shellWrites("gatk CollectHsMetrics -I in.bam --output gen/metrics.txt", "/repo")).toEqual(["/repo/gen/metrics.txt"]);
    expect(shellWrites("gatk MarkDuplicates -I in.bam --metrics-file gen/metrics.txt -O gen/dedup.bam", "/repo")).toEqual(["/repo/gen/metrics.txt", "/repo/gen/dedup.bam"]);
    expect(shellWrites("gatk Mutect2 -I in.bam --f1r2-tar-gz gen/f1r2.tar.gz -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/f1r2.tar.gz", "/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk GenomicsDBImport --genomicsdb-workspace-path gen/workspace -V in.vcf.gz", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("gatk ApplyBQSR -I in.bam --bam-output gen/recal.bam", "/repo")).toEqual(["/repo/gen/recal.bam"]);
    expect(shellWrites("gatk SplitIntervals -R ref.fa --output-dir gen/intervals", "/repo")).toEqual(["/repo/gen/intervals"]);
    expect(shellWrites("gatk ModelSegments --output-prefix gen/model --allelic-counts gen/counts.tsv", "/repo")).toEqual(["/repo/gen/model", "/repo/gen/counts.tsv"]);
  });

  it("counts the sidecar index an explicit index flag writes", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz --create-output-variant-index true", "/repo")).toEqual(["/repo/gen/calls.vcf.gz", "/repo/gen/calls.vcf.gz.tbi"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf --create-output-variant-index=true", "/repo")).toEqual(["/repo/gen/calls.vcf", "/repo/gen/calls.vcf.idx"]);
    expect(shellWrites("gatk PrintReads -I in.bam -O gen/out.bam --create-output-bam-index true", "/repo")).toEqual(["/repo/gen/out.bam", "/repo/gen/out.bai"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz --create-output-variant-index false", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk PrintReads -I in.bam -O gen/out.bam --create-output-bam-index false", "/repo")).toEqual(["/repo/gen/out.bam"]);
  });

  it("counts the output a GATK tool writes beside its input", () => {
    expect(shellWrites("gatk IndexFeatureFile -I gen/sites.vcf.gz", "/repo")).toEqual(["/repo/gen/sites.vcf.gz.tbi"]);
    expect(shellWrites("gatk IndexFeatureFile -I gen/sites.vcf", "/repo")).toEqual(["/repo/gen/sites.vcf.idx"]);
    expect(shellWrites("gatk CreateSequenceDictionary -R gen/ref.fa", "/repo")).toEqual(["/repo/gen/ref.dict"]);
    expect(shellWrites("gatk CreateSequenceDictionary --reference gen/ref.fasta", "/repo")).toEqual(["/repo/gen/ref.dict"]);
    expect(shellWrites("gatk BuildBamIndex -I gen/in.bam", "/repo")).toEqual(["/repo/gen/in.bai"]);
    expect(shellWrites("gatk IndexFeatureFile -I gen/sites.vcf.gz -O gen/sites.tbi", "/repo")).toEqual(["/repo/gen/sites.tbi"]);
  });

  it("does not count inputs, resources or output settings", () => {
    expect(shellWrites("gatk HaplotypeCaller -I gen/in.bam -R gen/ref.fa -V gen/known.vcf.gz", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam --output-mode EMIT_ALL_CONFIDENT_SITES", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam --bam-output-mode CALLED_HAPLOTYPES", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller --help", "/repo")).toEqual([]);
    expect(shellWrites("gatk --help", "/repo")).toEqual([]);
    expect(shellWrites("gatk --list", "/repo")).toEqual([]);
  });

  it("does not count stdout, cloud, variable or other-home outputs", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O -", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gs://bucket/calls.vcf.gz", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O $OUT", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O ~other/calls.vcf.gz", "/repo")).toEqual([]);
  });

  it("does not count another tool's output option", () => {
    expect(shellWrites("samtools view -o gen/out.bam in.bam", "/repo")).toEqual([]);
    expect(shellWrites("bcftools call -o gen/calls.vcf in.bcf", "/repo")).toEqual([]);
    expect(shellWrites("tar -czf gen/bundle.tgz src", "/repo")).toEqual([]);
    expect(shellWrites("gatk haplotypecaller -O gen/calls.vcf.gz", "/repo")).toEqual([]);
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
