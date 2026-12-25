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

describe("shellWrites EMBOSS sequence analysis tools", () => {
  it("counts the file a EMBOSS sequence analysis tool writes", () => {
    expect(shellWrites("cons in.msf -outseq gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("cons -sequence in.msf -outseq fasta::gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("descseq in.fa gen/desc.fa", "/repo")).toEqual(["/repo/gen/desc.fa"]);
    expect(shellWrites("seqret in.fa gen/out.fa", "/repo")).toEqual(["/repo/gen/out.fa"]);
    expect(shellWrites("revseq -sequence in.fa -outseq gen/rev.fa", "/repo")).toEqual(["/repo/gen/rev.fa"]);
    expect(shellWrites("transeq in.fa gen/prot.fa", "/repo")).toEqual(["/repo/gen/prot.fa"]);
    expect(shellWrites("needle -asequence a.fa -bsequence b.fa -outfile gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("water a.fa b.fa -outfile gen/align.txt", "/repo")).toEqual(["/repo/gen/align.txt"]);
    expect(shellWrites("getorf in.fa -outseq gen/orfs.fa", "/repo")).toEqual(["/repo/gen/orfs.fa"]);
    expect(shellWrites("restrict in.fa -outfile gen/sites.txt", "/repo")).toEqual(["/repo/gen/sites.txt"]);
    expect(shellWrites("pepstats in.fa -outfile gen/stats.txt", "/repo")).toEqual(["/repo/gen/stats.txt"]);
    expect(shellWrites("extractseq in.fa -outseq gen/part.fa", "/repo")).toEqual(["/repo/gen/part.fa"]);
    expect(shellWrites("sudo cons in.msf -outseq gen/cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
    expect(shellWrites("cd gen && cons in.msf -outseq cons.fa", "/repo")).toEqual(["/repo/gen/cons.fa"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("cons --help", "/repo")).toEqual([]);
    expect(shellWrites("cons -help", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf -outseq stdout", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf -outseq -", "/repo")).toEqual([]);
    expect(shellWrites("embossversion", "/repo")).toEqual([]);
    expect(shellWrites("wossname", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf", "/repo")).toEqual([]);
    expect(shellWrites("cons in.msf -outseq $OUT/cons.fa", "/repo")).toEqual([]);
  });
});
