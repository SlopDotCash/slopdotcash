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


describe("shellWrites pdftotext", () => {
  it("counts the text file a pdftotext run writes", () => {
    expect(shellWrites("pdftotext in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext in.pdf", "/repo")).toEqual(["/repo/in.txt"]);
    expect(shellWrites("pdftotext gen/in.pdf", "/repo")).toEqual(["/repo/gen/in.txt"]);
    expect(shellWrites("pdftotext gen/in.PDF", "/repo")).toEqual(["/repo/gen/in.txt"]);
    expect(shellWrites("pdftotext -layout in.pdf gen/out.txt", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("pdftotext -raw in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -f 1 -l 3 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -f 2 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -r 150 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -r 72.5 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -x 0 -y 10 -W 200 -H 100 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -fixed 12 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -fixed 0.5 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -remove-hyphens all in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -remove-hyphens soft in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -remove-hyphens none in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -nodiag in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -htmlmeta in.pdf out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("pdftotext -bbox in.pdf out.xhtml", "/repo")).toEqual(["/repo/out.xhtml"]);
    expect(shellWrites("pdftotext -bbox-layout -cropbox in.pdf out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("pdftotext -tsv in.pdf out.tsv", "/repo")).toEqual(["/repo/out.tsv"]);
    expect(shellWrites("pdftotext -colspacing 0.7 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -enc UTF-8 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -enc Latin1 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -eol unix in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -eol dos in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -eol mac in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -nopgbrk in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -urls in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -opw secret1 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -upw secret1 in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext -q in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext in.pdf -layout out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext - in.txt", "/repo")).toEqual(["/repo/in.txt"]);
    expect(shellWrites("pdftotext 'my file.pdf' 'out file.txt'", "/repo")).toEqual(["/repo/out file.txt"]);
    expect(shellWrites("pdftotext in.pdf /tmp/out.txt", "/repo")).toEqual(["/tmp/out.txt"]);
    expect(shellWrites("pdftotext in.pdf out.TXT", "/repo")).toEqual(["/repo/out.TXT"]);
    expect(shellWrites("/usr/bin/pdftotext in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("npx pdftotext in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("cd gen && pdftotext ../in.pdf out.txt", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("cd gen && pdftotext ../in.pdf", "/repo")).toEqual(["/repo/in.txt"]);
  });

  it("counts nothing for stdout, print-only, unknown or invalid pdftotext forms", () => {
    expect(shellWrites("pdftotext", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -h", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -help in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext --help in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -v in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -listenc in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf -", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.txt out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext https://example.com/in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext $IN.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext ~/in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext '*.pdf' out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf $OUT.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf ~/out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf 'out*.txt'", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf gen/", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf out.md", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -htmlmeta in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -tsv in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -bbox in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -htmlmeta in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf out.txt extra.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -bogus in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext --layout in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f 0 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f -1 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f abc in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f 3 -l 2 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -r 0 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -r abc in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -x -1 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -W abc in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -fixed 0 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -remove-hyphens some in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -colspacing abc in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -enc '$ENC' in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -eol windows in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -opw '$PW' in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -f2 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -enc=UTF-8 in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -layout -raw in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -urls -bbox in.pdf out.xhtml", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -cropbox in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -htmlmeta -tsv in.pdf out.html", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext -- in.pdf out.txt", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in", "/repo")).toEqual([]);
    expect(shellWrites("echo pdftotext in.pdf out.txt", "/repo")).toEqual([]);
  });
});
