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

describe("shellWrites ucsc", () => {
  it("counts the file a UCSC Genome Browser utility writes, and only that file", () => {
    expect(shellWrites("bedToBigBed in.bed chrom.sizes gen/out.bb", "/repo")).toEqual(["/repo/gen/out.bb"]);
    expect(shellWrites("bigBedToBed in.bb gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("bedGraphToBigWig in.bedGraph chrom.sizes gen/out.bw", "/repo")).toEqual(["/repo/gen/out.bw"]);
    expect(shellWrites("bigWigToBedGraph in.bw gen/out.bedGraph", "/repo")).toEqual(["/repo/gen/out.bedGraph"]);
    expect(shellWrites("wigToBigWig in.wig chrom.sizes gen/out.bw", "/repo")).toEqual(["/repo/gen/out.bw"]);
    expect(shellWrites("faToTwoBit in.fa gen/out.2bit", "/repo")).toEqual(["/repo/gen/out.2bit"]);
    expect(shellWrites("twoBitToFa in.2bit gen/out.fa", "/repo")).toEqual(["/repo/gen/out.fa"]);
    expect(shellWrites("liftOver in.bed chain.over gen/out.bed gen/unmapped.bed", "/repo")).toEqual(["/repo/gen/out.bed", "/repo/gen/unmapped.bed"]);
    expect(shellWrites("blat database.fa query.fa gen/out.psl", "/repo")).toEqual(["/repo/gen/out.psl"]);
    expect(shellWrites("bedSort in.bed gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("bedClip in.bed chrom.sizes gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("genePredToBed in.genePred gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("gtfToGenePred in.gtf gen/out.genePred", "/repo")).toEqual(["/repo/gen/out.genePred"]);
    expect(shellWrites("genePredToGtf file in.genePred gen/out.gtf", "/repo")).toEqual(["/repo/gen/out.gtf"]);
    expect(shellWrites("chainSort in.chain gen/out.chain", "/repo")).toEqual(["/repo/gen/out.chain"]);
    expect(shellWrites("netToBed in.net gen/out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("faSplit sequence in.fa 10 gen/chunk", "/repo")).toEqual(["/repo/gen/chunk"]);
    expect(shellWrites("twoBitInfo in.2bit gen/info.txt", "/repo")).toEqual(["/repo/gen/info.txt"]);
    expect(shellWrites("cd gen && bedSort ../in.bed out.bed", "/repo")).toEqual(["/repo/gen/out.bed"]);
    expect(shellWrites("bedToBigBed in.bed chrom.sizes", "/repo")).toEqual([]);
    expect(shellWrites("bigBedInfo in.bb", "/repo")).toEqual([]);
    expect(shellWrites("bedToBigBed input input -", "/repo")).toEqual([]);
    expect(shellWrites("bedToBigBed input input /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("bedToBigBed input input https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("bedToBigBed input input $OUT", "/repo")).toEqual([]);
    expect(shellWrites("bedToBigBed --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
