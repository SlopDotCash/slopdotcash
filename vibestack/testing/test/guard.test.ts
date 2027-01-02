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

describe("shellWrites emboss", () => {
  it("counts the file an EMBOSS sequence analysis tool writes, and only that file", () => {
    expect(shellWrites("seqret input.fasta gen/output.fasta", "/repo")).toEqual(["/repo/gen/output.fasta"]);
    expect(shellWrites("seqret input.fasta -outseq gen/output.fasta", "/repo")).toEqual(["/repo/gen/output.fasta"]);
    expect(shellWrites("needle a.fasta b.fasta -outfile gen/alignment.txt", "/repo")).toEqual(["/repo/gen/alignment.txt"]);
    expect(shellWrites("water a.fasta b.fasta -outfile gen/alignment.txt", "/repo")).toEqual(["/repo/gen/alignment.txt"]);
    expect(shellWrites("stretcher a.fasta b.fasta -outfile gen/alignment.txt", "/repo")).toEqual(["/repo/gen/alignment.txt"]);
    expect(shellWrites("matcher a.fasta b.fasta -outfile gen/alignment.txt", "/repo")).toEqual(["/repo/gen/alignment.txt"]);
    expect(shellWrites("pepstats proteins.fasta -outfile gen/stats.txt", "/repo")).toEqual(["/repo/gen/stats.txt"]);
    expect(shellWrites("compseq dna.fasta -outfile gen/composition.txt", "/repo")).toEqual(["/repo/gen/composition.txt"]);
    expect(shellWrites("wordcount dna.fasta -outfile gen/words.txt", "/repo")).toEqual(["/repo/gen/words.txt"]);
    expect(shellWrites("infoseq dna.fasta -outfile gen/info.txt", "/repo")).toEqual(["/repo/gen/info.txt"]);
    expect(shellWrites("revseq dna.fasta -outseq gen/reverse.fasta", "/repo")).toEqual(["/repo/gen/reverse.fasta"]);
    expect(shellWrites("transeq dna.fasta -outseq gen/protein.fasta", "/repo")).toEqual(["/repo/gen/protein.fasta"]);
    expect(shellWrites("backtranseq protein.fasta -outseq gen/dna.fasta", "/repo")).toEqual(["/repo/gen/dna.fasta"]);
    expect(shellWrites("extractseq dna.fasta -outseq gen/extract.fasta", "/repo")).toEqual(["/repo/gen/extract.fasta"]);
    expect(shellWrites("shuffleseq dna.fasta -outseq gen/shuffled.fasta", "/repo")).toEqual(["/repo/gen/shuffled.fasta"]);
    expect(shellWrites("prettyseq dna.fasta -outseq gen/pretty.fasta", "/repo")).toEqual(["/repo/gen/pretty.fasta"]);
    expect(shellWrites("cd gen && needle ../a.fasta ../b.fasta -outfile alignment.txt", "/repo")).toEqual(["/repo/gen/alignment.txt"]);
    expect(shellWrites("needle a.fasta b.fasta", "/repo")).toEqual([]);
    expect(shellWrites("wossname needle", "/repo")).toEqual([]);
    expect(shellWrites("seqret -outfile -", "/repo")).toEqual([]);
    expect(shellWrites("seqret -outfile /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("seqret -outfile https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("seqret -outfile $OUT", "/repo")).toEqual([]);
    expect(shellWrites("seqret --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
