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

describe("shellWrites document tools", () => {
  it("counts the file a document conversion, typesetting or PDF tool writes", () => {
    expect(shellWrites("pandoc in.md -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pandoc --output=gen/out.html in.md", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("pandoc in.md -ogen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pandoc in.md --extract-media=gen/media --log gen/pandoc.log -o out.pdf", "/repo")).toEqual(["/repo/out.pdf", "/repo/gen/media", "/repo/gen/pandoc.log"]);
    expect(shellWrites("cd gen && pandoc ../in.md -o out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("sudo pandoc in.md -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("soffice --headless --convert-to pdf --outdir gen in.docx", "/repo")).toEqual(["/repo/gen/in.pdf"]);
    expect(shellWrites("soffice --convert-to pdf:writer_pdf_Export --outdir gen a.docx b.odt", "/repo")).toEqual(["/repo/gen/a.pdf", "/repo/gen/b.pdf"]);
    expect(shellWrites("libreoffice --convert-to docx --outdir gen in.odt", "/repo")).toEqual(["/repo/gen/in.docx"]);
    expect(shellWrites("typst compile in.typ gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("typst compile gen/in.typ", "/repo")).toEqual(["/repo/gen/in.pdf"]);
    expect(shellWrites("typst watch in.typ gen/out.pdf --deps gen/deps.json", "/repo")).toEqual(["/repo/gen/out.pdf", "/repo/gen/deps.json"]);
    expect(shellWrites("tectonic --outdir gen main.tex", "/repo")).toEqual(["/repo/gen/main.pdf"]);
    expect(shellWrites("cd gen && tectonic ../main.tex", "/repo")).toEqual(["/repo/gen/main.pdf"]);
    expect(shellWrites("pdflatex -output-directory=gen main.tex", "/repo")).toEqual(["/repo/gen/main.pdf"]);
    expect(shellWrites("pdflatex -output-directory gen -jobname=out main.tex", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pdflatex -draftmode -output-directory=gen main.tex", "/repo")).toEqual(["/repo/gen/main.aux"]);
    expect(shellWrites("xelatex -synctex=1 -output-directory=gen main.tex", "/repo")).toEqual(["/repo/gen/main.pdf", "/repo/gen/main.synctex.gz"]);
    expect(shellWrites("latex -output-directory=gen main.tex", "/repo")).toEqual(["/repo/gen/main.dvi"]);
    expect(shellWrites("wkhtmltopdf --page-size A4 in.html gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("weasyprint in.html gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("asciidoctor -D gen in.adoc", "/repo")).toEqual(["/repo/gen/in.html"]);
    expect(shellWrites("asciidoctor -D gen -o out.html in.adoc", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("asciidoctor-pdf -o gen/out.pdf in.adoc", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("ebook-convert in.epub gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("qpdf --linearize in.pdf gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("qpdf --replace-input gen/in.pdf", "/repo")).toEqual(["/repo/gen/in.pdf"]);
    expect(shellWrites("pdftk in.pdf cat 1-2 output gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pdfunite a.pdf b.pdf gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("pdfseparate in.pdf gen/page-%d.pdf", "/repo")).toEqual(["/repo/gen/page-%d.pdf"]);
    expect(shellWrites("pdftocairo -png -r 150 in.pdf gen/page", "/repo")).toEqual(["/repo/gen/page"]);
    expect(shellWrites("pdfimages -png in.pdf gen/img", "/repo")).toEqual(["/repo/gen/img"]);
    expect(shellWrites("pdftotext in.pdf gen/out.txt", "/repo")).toEqual(["/repo/gen/out.txt"]);
    expect(shellWrites("pdftotext gen/in.pdf", "/repo")).toEqual(["/repo/gen/in.txt"]);
    expect(shellWrites("mutool draw -o gen/out.png in.pdf", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("mutool clean in.pdf gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("mutool merge -o gen/out.pdf a.pdf b.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("gs -sDEVICE=pdfwrite -o gen/out.pdf in.ps", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("ghostscript -sOutputFile=gen/out.pdf -sDEVICE=pdfwrite in.ps", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("rst2html in.rst gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("rst2latex --output=gen/out.tex in.rst", "/repo")).toEqual(["/repo/gen/out.tex"]);
    expect(shellWrites("marp --pdf in.md -o gen/out.pdf", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("quarto render in.qmd --output-dir gen --output out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("quarto render in.qmd --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sphinx-build -b html docs gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hugo -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("makeinfo --html -o gen/manual in.texi", "/repo")).toEqual(["/repo/gen/manual"]);
    expect(shellWrites("texi2pdf --build-dir gen/build -o gen/out.pdf in.texi", "/repo")).toEqual(["/repo/gen/out.pdf", "/repo/gen/build"]);
    expect(shellWrites("dblatex -o gen/out.pdf in.xml", "/repo")).toEqual(["/repo/gen/out.pdf"]);
    expect(shellWrites("enscript -o gen/out.ps in.txt", "/repo")).toEqual(["/repo/gen/out.ps"]);
  });

  it("does not count document runs that name no new local file", () => {
    expect(shellWrites("pandoc in.md -o -", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --help", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --list-output-formats", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o https://example.com/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("soffice in.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --cat in.docx", "/repo")).toEqual([]);
    expect(shellWrites("typst query in.typ '<x>'", "/repo")).toEqual([]);
    expect(shellWrites("typst fonts", "/repo")).toEqual([]);
    expect(shellWrites("qpdf --check in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("qpdf --is-encrypted in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pdftk in.pdf dump_data output -", "/repo")).toEqual([]);
    expect(shellWrites("weasyprint in.html -", "/repo")).toEqual([]);
    expect(shellWrites("gs -sDEVICE=nullpage in.ps", "/repo")).toEqual([]);
    expect(shellWrites("hugo server", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs serve", "/repo")).toEqual([]);
    expect(shellWrites("quarto check", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/f.zip https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
