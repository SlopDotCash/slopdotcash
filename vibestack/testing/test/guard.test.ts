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

describe("shellWrites UCSC Genome Browser utilitys", () => {
  it("counts the file a UCSC Genome Browser utility writes", () => {
    expect(shellWrites("blat genome.2bit query.fa gen/hits.psl", "/repo")).toEqual(["/repo/gen/hits.psl"]);
    expect(shellWrites("blat -t=dnax -q=prot genome.2bit query.fa gen/hits.psl", "/repo")).toEqual(["/repo/gen/hits.psl"]);
    expect(shellWrites("gfClient localhost 17779 genome.2bit query.fa gen/hits.psl", "/repo")).toEqual(["/repo/gen/hits.psl"]);
    expect(shellWrites("pslSort dirs gen/sorted.psl tmp pslDir", "/repo")).toEqual(["/repo/gen/sorted.psl"]);
    expect(shellWrites("pslFilter in.psl gen/filtered.psl", "/repo")).toEqual(["/repo/gen/filtered.psl"]);
    expect(shellWrites("faToTwoBit in.fa gen/genome.2bit", "/repo")).toEqual(["/repo/gen/genome.2bit"]);
    expect(shellWrites("twoBitToFa genome.2bit gen/genome.fa", "/repo")).toEqual(["/repo/gen/genome.fa"]);
    expect(shellWrites("bedToBigBed in.bed chrom.sizes gen/out.bb", "/repo")).toEqual(["/repo/gen/out.bb"]);
    expect(shellWrites("wigToBigWig in.wig chrom.sizes gen/out.bw", "/repo")).toEqual(["/repo/gen/out.bw"]);
    expect(shellWrites("bigBedToBed in.bb gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("liftOver in.bed hg19ToHg38.over.chain gen/out.bed gen/unmapped.bed", "/repo")).toEqual(["/repo/gen/out.bed", "/repo/gen/unmapped.bed"]);
    expect(shellWrites("genePredToBed in.gp gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("bedClip in.bed chrom.sizes gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("pslCat -out=gen/all.psl a.psl b.psl", "/repo")).toEqual(["/repo/gen/all.psl"]);
    expect(shellWrites("sudo blat genome.2bit query.fa gen/hits.psl", "/repo")).toEqual(["/repo/gen/hits.psl"]);
    expect(shellWrites("cd gen && blat genome.2bit query.fa hits.psl", "/repo")).toEqual(["/repo/gen/hits.psl"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("blat --help", "/repo")).toEqual([]);
    expect(shellWrites("blat genome.2bit query.fa", "/repo")).toEqual([]);
    expect(shellWrites("blat genome.2bit query.fa -", "/repo")).toEqual([]);
    expect(shellWrites("blat genome.2bit query.fa /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("faSize genome.fa", "/repo")).toEqual([]);
    expect(shellWrites("blat genome.2bit query.fa $OUT/hits.psl", "/repo")).toEqual([]);
  });
});
