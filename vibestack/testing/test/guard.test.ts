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
  it("counts document conversion outputs", () => {
    expect(shellWrites("pandoc in.md -o out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("pandoc --from markdown --to html in.md --output=out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("pandoc in.md -o out.html --extract-media media --log pandoc.log", "/repo")).toEqual(["/repo/out.html","/repo/media","/repo/pandoc.log"]);
    expect(shellWrites("pandoc in.md --log build.log", "/repo")).toEqual(["/repo/build.log"]);
    expect(shellWrites("soffice --headless --convert-to pdf --outdir out a.docx b.odt", "/repo")).toEqual(["/repo/out/a.pdf","/repo/out/b.pdf"]);
    expect(shellWrites("libreoffice --convert-to pdf:writer_pdf_Export a.docx", "/repo")).toEqual(["/repo/a.pdf"]);
    expect(shellWrites("soffice --convert-to=html a.docx", "/repo")).toEqual(["/repo/a.html"]);
    expect(shellWrites("typst compile in.typ out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("typst compile docs/in.typ", "/repo")).toEqual(["/repo/docs/in.pdf"]);
    expect(shellWrites("typst watch --format png in.typ", "/repo")).toEqual(["/repo/in.png"]);
    expect(shellWrites("typst compile in.typ out.pdf --deps deps.d", "/repo")).toEqual(["/repo/out.pdf","/repo/deps.d"]);
    expect(shellWrites("typst compile in.typ - --deps deps.d", "/repo")).toEqual(["/repo/deps.d"]);
    expect(shellWrites("tectonic main.tex", "/repo")).toEqual(["/repo/main.pdf"]);
    expect(shellWrites("tectonic -o build main.tex", "/repo")).toEqual(["/repo/build/main.pdf"]);
    expect(shellWrites("tectonic --outdir=build docs/main.tex", "/repo")).toEqual(["/repo/build/main.pdf"]);
    expect(shellWrites("pdflatex main.tex", "/repo")).toEqual(["/repo/main.pdf"]);
    expect(shellWrites("pdflatex docs/main.tex", "/repo")).toEqual(["/repo/main.pdf"]);
    expect(shellWrites("xelatex -output-directory=out -jobname=paper main.tex", "/repo")).toEqual(["/repo/out/paper.pdf"]);
    expect(shellWrites("lualatex -output-format=dvi main.tex", "/repo")).toEqual(["/repo/main.dvi"]);
    expect(shellWrites("latex main.tex", "/repo")).toEqual(["/repo/main.dvi"]);
    expect(shellWrites("pdflatex -draftmode -output-directory out main.tex", "/repo")).toEqual(["/repo/out/main.aux"]);
    expect(shellWrites("pdflatex -interaction=nonstopmode -synctex=1 main.tex", "/repo")).toEqual(["/repo/main.pdf","/repo/main.synctex.gz"]);
    expect(shellWrites("wkhtmltopdf --page-size A4 in.html out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("wkhtmltoimage https://example.com shot.png", "/repo")).toEqual(["/repo/shot.png"]);
  });

  it("counts document conversion outputs", () => {
    expect(shellWrites("weasyprint -s style.css in.html out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("asciidoctor doc.adoc", "/repo")).toEqual(["/repo/doc.html"]);
    expect(shellWrites("asciidoctor -b pdf -D out doc.adoc", "/repo")).toEqual(["/repo/out/doc.pdf"]);
    expect(shellWrites("asciidoctor-pdf -o book.pdf doc.adoc", "/repo")).toEqual(["/repo/book.pdf"]);
    expect(shellWrites("asciidoctor -D out docs/doc.adoc", "/repo")).toEqual(["/repo/out/doc.html"]);
    expect(shellWrites("asciidoctor --destination-dir out -b docbook doc.adoc", "/repo")).toEqual(["/repo/out/doc.xml"]);
    expect(shellWrites("ebook-convert --title Title in.epub out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("qpdf in.pdf out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("qpdf --password secret in.pdf out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("qpdf --replace-input in.pdf", "/repo")).toEqual(["/repo/in.pdf"]);
    expect(shellWrites("qpdf --empty --pages in.pdf 1-2 -- out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("qpdf in.pdf --split-pages=2 part-%d.pdf", "/repo")).toEqual(["/repo/part-%d.pdf"]);
    expect(shellWrites("pdftk in.pdf cat 1-2 output out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("pdftk A=a.pdf B=b.pdf cat A1 B1 output merged.pdf", "/repo")).toEqual(["/repo/merged.pdf"]);
    expect(shellWrites("pdfunite a.pdf b.pdf merged.pdf", "/repo")).toEqual(["/repo/merged.pdf"]);
    expect(shellWrites("pdfseparate -f 2 -l 5 in.pdf page-%d.pdf", "/repo")).toEqual(["/repo/page-%d.pdf"]);
    expect(shellWrites("pdftotext -layout in.pdf", "/repo")).toEqual(["/repo/in.txt"]);
    expect(shellWrites("pdftotext in.pdf out.txt", "/repo")).toEqual(["/repo/out.txt"]);
    expect(shellWrites("pdftotext docs/in.pdf", "/repo")).toEqual(["/repo/docs/in.txt"]);
    expect(shellWrites("pdftohtml -noframes in.pdf out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("pdftocairo -png -r 150 in.pdf page", "/repo")).toEqual(["/repo/page"]);
    expect(shellWrites("pdfimages -png in.pdf img", "/repo")).toEqual(["/repo/img"]);
    expect(shellWrites("mutool draw -F png -r 150 -o page.png in.pdf", "/repo")).toEqual(["/repo/page.png"]);
    expect(shellWrites("mutool merge -o merged.pdf a.pdf b.pdf", "/repo")).toEqual(["/repo/merged.pdf"]);
  });

  it("counts document conversion outputs", () => {
    expect(shellWrites("mutool clean -o clean.pdf in.pdf", "/repo")).toEqual(["/repo/clean.pdf"]);
    expect(shellWrites("mutool convert -o out.pdf in.xps", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("gs -sDEVICE=pdfwrite -dBATCH -dNOPAUSE -sOutputFile=out.pdf in.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("gs -o out.pdf in.ps", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("ghostscript -oout.pdf in.ps", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("rst2html in.rst out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("rst2latex --template template.txt in.rst out.tex", "/repo")).toEqual(["/repo/out.tex"]);
    expect(shellWrites("marp slides.md --pdf", "/repo")).toEqual(["/repo/slides.pdf"]);
    expect(shellWrites("marp -o slides.html slides.md", "/repo")).toEqual(["/repo/slides.html"]);
    expect(shellWrites("marp --theme theme.css slides.md", "/repo")).toEqual(["/repo/slides.html"]);
    expect(shellWrites("marp a.md b.md --pptx", "/repo")).toEqual(["/repo/a.pptx","/repo/b.pptx"]);
    expect(shellWrites("quarto render doc.qmd", "/repo")).toEqual(["/repo/doc.html"]);
    expect(shellWrites("quarto render doc.qmd --to pdf --output-dir out", "/repo")).toEqual(["/repo/out/doc.pdf"]);
    expect(shellWrites("quarto render --output custom.html doc.qmd", "/repo")).toEqual(["/repo/custom.html"]);
    expect(shellWrites("sphinx-build -b html source build", "/repo")).toEqual(["/repo/build"]);
    expect(shellWrites("sphinx-build -M html source build", "/repo")).toEqual(["/repo/build"]);
    expect(shellWrites("mkdocs build", "/repo")).toEqual(["/repo/site"]);
    expect(shellWrites("mkdocs build -d public -f mkdocs.yml", "/repo")).toEqual(["/repo/public"]);
    expect(shellWrites("hugo", "/repo")).toEqual(["/repo/public"]);
    expect(shellWrites("hugo -d dist -s site", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("hugo --destination=dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("sudo pandoc in.md -o out.pdf", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("cd docs && pandoc in.md -o out.pdf", "/repo")).toEqual(["/repo/docs/out.pdf"]);
    expect(shellWrites("pandoc in.md -o out.pdf > log.txt", "/repo")).toEqual(["/repo/log.txt","/repo/out.pdf"]);
  });

  it("does not count stdout, query, scheme, variable or neighbouring-tool runs", () => {
    expect(shellWrites("pandoc in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o -", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --help", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --version", "/repo")).toEqual([]);
    expect(shellWrites("soffice a.docx", "/repo")).toEqual([]);
    expect(shellWrites("typst query in.typ", "/repo")).toEqual([]);
    expect(shellWrites("typst compile --help", "/repo")).toEqual([]);
    expect(shellWrites("tectonic --help", "/repo")).toEqual([]);
    expect(shellWrites("pdflatex -version", "/repo")).toEqual([]);
    expect(shellWrites("wkhtmltopdf in.html", "/repo")).toEqual([]);
    expect(shellWrites("weasyprint in.html -", "/repo")).toEqual([]);
    expect(shellWrites("asciidoctor -o - doc.adoc", "/repo")).toEqual([]);
    expect(shellWrites("qpdf --check in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("qpdf --is-encrypted in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pdftk in.pdf dump_data", "/repo")).toEqual([]);
    expect(shellWrites("pdftotext in.pdf -", "/repo")).toEqual([]);
    expect(shellWrites("pdfimages -list in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("mutool show in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("mutool draw in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("gs in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("gs -sOutputFile=- in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("gs -o /dev/null in.pdf", "/repo")).toEqual([]);
    expect(shellWrites("rst2html in.rst", "/repo")).toEqual([]);
    expect(shellWrites("marp --version", "/repo")).toEqual([]);
    expect(shellWrites("quarto check", "/repo")).toEqual([]);
    expect(shellWrites("quarto render doc.qmd --output -", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs serve", "/repo")).toEqual([]);
    expect(shellWrites("hugo server", "/repo")).toEqual([]);
    expect(shellWrites("hugo version", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o https://example.com/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o `echo out.pdf`", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o ~other/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("curl https://example.com -o out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("tar -cf archive.tar docs", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build --version", "/repo")).toEqual([]);
    expect(shellWrites("ebook-convert --help", "/repo")).toEqual([]);
    expect(shellWrites("pdfunite a.pdf", "/repo")).toEqual([]);
    expect(shellWrites("typst compile $INPUT", "/repo")).toEqual([]);
    expect(shellWrites("soffice --convert-to pdf $INPUT.docx", "/repo")).toEqual([]);
  });
});

