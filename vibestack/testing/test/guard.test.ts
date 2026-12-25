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

describe("shellWrites bibliography-genealogy", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("gramps -O FamilyTree -e gen/tree.ged", "/repo")).toEqual(["/repo/gen/tree.ged"]);
    expect(shellWrites("gramps --open=FamilyTree --export=gen/tree.ged", "/repo")).toEqual(["/repo/gen/tree.ged"]);
    expect(shellWrites("biber --output-file=gen/paper.bbl paper", "/repo")).toEqual(["/repo/gen/paper.bbl"]);
    expect(shellWrites("biber --output-directory gen paper", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bibtool -o gen/clean.bib refs.bib", "/repo")).toEqual(["/repo/gen/clean.bib"]);
    expect(shellWrites("jabref -o gen/refs.bib,bibtex refs.bib", "/repo")).toEqual(["/repo/gen/refs.bib"]);
    expect(shellWrites("bibtex-tidy refs.bib --output=gen/tidy.bib", "/repo")).toEqual(["/repo/gen/tidy.bib"]);
    expect(shellWrites("bibtex2html -o gen/refs.html refs.bib", "/repo")).toEqual(["/repo/gen/refs.html"]);
    expect(shellWrites("cd gen && bibtool -o clean.bib ../refs.bib", "/repo")).toEqual(["/repo/gen/clean.bib"]);
    expect(shellWrites("sudo biber --output-file gen/paper.bbl paper", "/repo")).toEqual(["/repo/gen/paper.bbl"]);
    expect(shellWrites("biber --help", "/repo")).toEqual([]);
    expect(shellWrites("gramps -O FamilyTree", "/repo")).toEqual([]);
    expect(shellWrites("bibtool -o - refs.bib", "/repo")).toEqual([]);
    expect(shellWrites("bibtool -o /dev/null refs.bib", "/repo")).toEqual([]);
    expect(shellWrites("jabref -o https://example.com/refs.bib refs.bib", "/repo")).toEqual([]);
    expect(shellWrites("bibtex-tidy refs.bib --output=$OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
