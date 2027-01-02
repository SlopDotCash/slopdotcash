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

describe("shellWrites document-conversion", () => {
  it("counts the file a document conversion, typesetting or PDF tool writes, and only that file", () => {
    expect(shellWrites("libreoffice --headless --convert-to pdf --outdir gen document.docx", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("soffice --headless --convert-to xlsx --outdir gen document.csv", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("typst compile document.typ gen/document.pdf", "/repo")).toEqual(["/repo/gen/document.pdf"]);
    expect(shellWrites("latexmk -pdf -outdir=gen document.tex", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pdflatex -output-directory gen document.tex", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("xelatex -output-directory=gen document.tex", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tectonic document.tex --outdir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("wkhtmltopdf https://example.com gen/page.pdf", "/repo")).toEqual(["/repo/gen/page.pdf"]);
    expect(shellWrites("weasyprint document.html gen/document.pdf", "/repo")).toEqual(["/repo/gen/document.pdf"]);
    expect(shellWrites("prince document.html -o gen/document.pdf", "/repo")).toEqual(["/repo/gen/document.pdf"]);
    expect(shellWrites("mdbook build --dest-dir gen/book", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("mkdocs build -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("hugo --destination gen/public", "/repo")).toEqual(["/repo/gen/public"]);
    expect(shellWrites("jekyll build -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("asciidoctor -o gen/document.html document.adoc", "/repo")).toEqual(["/repo/gen/document.html"]);
    expect(shellWrites("rst2html document.rst gen/document.html", "/repo")).toEqual(["/repo/gen/document.html"]);
    expect(shellWrites("sphinx-build docs gen/html", "/repo")).toEqual(["/repo/gen/html"]);
    expect(shellWrites("ebook-convert book.epub gen/book.mobi", "/repo")).toEqual(["/repo/gen/book.mobi"]);
    expect(shellWrites("pdfunite a.pdf b.pdf gen/merged.pdf", "/repo")).toEqual(["/repo/gen/merged.pdf"]);
    expect(shellWrites("qpdf in.pdf gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("gs -sDEVICE=pdfwrite -sOutputFile=gen/out.pdf in.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("mutool convert -o gen/out.pdf in.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pdftk in.pdf output gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("cpdf in.pdf -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("cd gen && typst compile ../document.typ document.pdf", "/repo")).toEqual(["/repo/gen/document.pdf"]);
    expect(shellWrites("typst compile document.typ", "/repo")).toEqual([]);
    expect(shellWrites("hugo server", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --outdir -", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --outdir /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --outdir https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --outdir $OUT", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
