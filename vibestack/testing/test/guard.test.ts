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
  it("counts the file a GATK tool writes to its output option", () => {
    expect(shellWrites("gatk HaplotypeCaller -R ref.fa -I in.bam -O gen/calls.vcf.gz", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk Mutect2 -R ref.fa -I tumor.bam --output gen/somatic.vcf.gz", "/repo")).toEqual(["/repo/gen/somatic.vcf.gz"]);
    expect(shellWrites("gatk FilterMutectCalls -V in.vcf.gz --output=gen/filtered.vcf.gz", "/repo")).toEqual(["/repo/gen/filtered.vcf.gz"]);
    expect(shellWrites("gatk PrintReads -I in.bam -O=gen/out.bam", "/repo")).toEqual(["/repo/gen/out.bam"]);
    expect(shellWrites("gatk --java-options '-Xmx4g' CollectReadCounts -I in.bam -L targets.interval_list -O gen/counts.hdf5", "/repo")).toEqual(["/repo/gen/counts.hdf5"]);
  });

  it("counts prefixed, secondary, metrics and workspace outputs", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O calls.vcf.gz --bam-output gen/reads.bam", "/repo")).toEqual(["/repo/calls.vcf.gz", "/repo/gen/reads.bam"]);
    expect(shellWrites("gatk Mutect2 -I tumor.bam -O somatic.vcf.gz --f1r2-tar-gz gen/f1r2.tar.gz", "/repo")).toEqual(["/repo/somatic.vcf.gz", "/repo/gen/f1r2.tar.gz"]);
    expect(shellWrites("gatk ModelSegments --allelic-counts counts.tsv --output-prefix gen/model", "/repo")).toEqual(["/repo/gen/model"]);
    expect(shellWrites("gatk GenomicsDBImport --genomicsdb-workspace-path gen/db -V in.vcf.gz", "/repo")).toEqual(["/repo/gen/db"]);
    expect(shellWrites("gatk GenomicsDBImport --genomicsdb-workspace-path gen/db -V in.vcf.gz --output-dir gen/imported", "/repo")).toEqual(["/repo/gen/db", "/repo/gen/imported"]);
  });

  it("counts the index IndexFeatureFile writes beside its input by default", () => {
    expect(shellWrites("gatk IndexFeatureFile -I gen/sites.vcf.gz", "/repo")).toEqual(["/repo/gen/sites.vcf.gz.tbi"]);
    expect(shellWrites("gatk IndexFeatureFile --input gen/sites.vcf", "/repo")).toEqual(["/repo/gen/sites.vcf.idx"]);
    expect(shellWrites("gatk IndexFeatureFile -I gen/regions.bed.gz", "/repo")).toEqual(["/repo/gen/regions.bed.gz.tbi"]);
    expect(shellWrites("gatk IndexFeatureFile -I sites.vcf.gz -O gen/sites.tbi", "/repo")).toEqual(["/repo/gen/sites.tbi"]);
  });

  it("counts the dictionary CreateSequenceDictionary writes beside its reference by default", () => {
    expect(shellWrites("gatk CreateSequenceDictionary -R gen/ref.fa", "/repo")).toEqual(["/repo/gen/ref.dict"]);
    expect(shellWrites("gatk CreateSequenceDictionary --reference gen/ref.fasta", "/repo")).toEqual(["/repo/gen/ref.dict"]);
    expect(shellWrites("gatk CreateSequenceDictionary -R ref.fa -O gen/ref.dict", "/repo")).toEqual(["/repo/gen/ref.dict"]);
  });

  it("counts the sidecar index an explicit index flag asks for", () => {
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz --create-output-variant-index true", "/repo")).toEqual(["/repo/gen/calls.vcf.gz", "/repo/gen/calls.vcf.gz.tbi"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf --create-output-variant-index", "/repo")).toEqual(["/repo/gen/calls.vcf", "/repo/gen/calls.vcf.idx"]);
    expect(shellWrites("gatk PrintReads -I in.bam -O gen/out.bam --create-output-bam-index true", "/repo")).toEqual(["/repo/gen/out.bam", "/repo/gen/out.bai"]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz --create-output-variant-index false", "/repo")).toEqual(["/repo/gen/calls.vcf.gz"]);
    expect(shellWrites("gatk PrintReads -I in.bam -O gen/out.bam --create-output-bam-index false", "/repo")).toEqual(["/repo/gen/out.bam"]);
  });

  it("does not count GATK inputs, resources or non-file output settings", () => {
    expect(shellWrites("gatk HaplotypeCaller -R gen/ref.fa -I gen/in.bam --dbsnp gen/sites.vcf.gz", "/repo")).toEqual([]);
    expect(shellWrites("gatk Mutect2 -I tumor.bam --germline-resource gen/af.vcf.gz --panel-of-normals gen/pon.vcf.gz", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam --output-mode EMIT_ALL_CONFIDENT_SITES", "/repo")).toEqual([]);
    expect(shellWrites("gatk --help", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller --help", "/repo")).toEqual([]);
  });

  it("does not count stdout, cloud or another tool's output option", () => {
    expect(shellWrites("gatk PrintReads -I in.bam -O -", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gs://bucket/calls.vcf.gz", "/repo")).toEqual([]);
    expect(shellWrites("samtools view -o gen/out.bam in.bam", "/repo")).toEqual([]);
    expect(shellWrites("gatk HaplotypeCaller -I in.bam -O gen/calls.vcf.gz > log.txt", "/repo")).toEqual(["/repo/log.txt", "/repo/gen/calls.vcf.gz"]);
  });
});
