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

describe("shellWrites document conversion, typesetting or PDF tools", () => {
  it("counts the file a document conversion, typesetting or PDF tool writes", () => {
    expect(shellWrites("pandoc in.md -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pandoc --from markdown in.md --output=gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("pandoc in.md -o gen/out.html --log gen/pandoc.log", "/repo")).toEqual(["/repo/gen/out.html", "/repo/gen/pandoc.log"]);
    expect(shellWrites("soffice --headless --convert-to pdf --outdir gen a.docx", "/repo")).toEqual(["/repo/gen/a.pdf"]);
    expect(shellWrites("libreoffice --headless --convert-to=docx --outdir gen a.odt b.odt", "/repo")).toEqual(["/repo/gen/a.docx", "/repo/gen/b.docx"]);
    expect(shellWrites("pdflatex -output-directory gen paper.tex", "/repo")).toEqual(["/repo/gen/paper.pdf"]);
    expect(shellWrites("xelatex --jobname=gen/paper paper.tex", "/repo")).toEqual(["/repo/gen/paper.pdf"]);
    expect(shellWrites("tectonic --outdir gen paper.tex", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typst compile paper.typ gen/paper.pdf", "/repo")).toEqual(["/repo/gen/paper.pdf"]);
    expect(shellWrites("typst compile paper.typ", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("wkhtmltopdf in.html gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("weasyprint in.html gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("qpdf in.pdf gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("asciidoctor -o gen/out.html in.adoc", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("rst2html in.rst gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("gs -sDEVICE=pdfwrite -sOutputFile=gen/out.pdf in.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("sudo pandoc in.md -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("cd gen && pandoc in.md -o out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("pandoc --help", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o -", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o https://example.com/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o $OUT/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("soffice a.docx", "/repo")).toEqual([]);
    expect(shellWrites("typst watch paper.typ", "/repo")).toEqual([]);
    expect(shellWrites("gs -sDEVICE=pdfwrite in.pdf", "/repo")).toEqual([]);
  });
});
