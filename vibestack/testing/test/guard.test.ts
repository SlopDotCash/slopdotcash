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

describe("shellWrites document and static-site builders", () => {
  it("counts the output directory or file a builder names or derives", () => {
    expect(shellWrites("hugo -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("hugo --destination=gen/site -s docs", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("hugo", "/repo")).toEqual(["/repo/public"]);
    expect(shellWrites("hugo -s docs", "/repo")).toEqual(["/repo/docs/public"]);
    expect(shellWrites("jekyll build -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("jekyll build", "/repo")).toEqual(["/repo/_site"]);
    expect(shellWrites("mkdocs build -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("mkdocs build", "/repo")).toEqual(["/repo/site"]);
    expect(shellWrites("mdbook build -d gen/book", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("mdbook build docs", "/repo")).toEqual(["/repo/docs/book"]);
    expect(shellWrites("zola build -o gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("zola build --root docs", "/repo")).toEqual(["/repo/docs/public"]);
    expect(shellWrites("eleventy --output=gen/site --input=src", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("pnpm exec eleventy --output gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("vitepress build docs --outDir gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("vitepress build docs", "/repo")).toEqual(["/repo/docs/.vitepress/dist"]);
    expect(shellWrites("astro build --outDir gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("astro build", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("docusaurus build website --out-dir gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("docusaurus build", "/repo")).toEqual(["/repo/build"]);
    expect(shellWrites("gitbook build docs gen/book", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("honkit build", "/repo")).toEqual(["/repo/_book"]);
    expect(shellWrites("sphinx-build -b html docs gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("sphinx-build -b html -d gen/doctrees -w gen/warnings.txt docs gen/site", "/repo")).toEqual(["/repo/gen/doctrees", "/repo/gen/warnings.txt", "/repo/gen/site"]);
    expect(shellWrites("asciidoctor -o gen/guide.html docs/guide.adoc", "/repo")).toEqual(["/repo/gen/guide.html"]);
    expect(shellWrites("asciidoctor docs/guide.adoc", "/repo")).toEqual(["/repo/docs/guide.html"]);
    expect(shellWrites("asciidoctor -D gen docs/guide.adoc", "/repo")).toEqual(["/repo/gen/guide.html"]);
    expect(shellWrites("asciidoctor -b docbook5 docs/guide.adoc", "/repo")).toEqual(["/repo/docs/guide.xml"]);
    expect(shellWrites("typst compile docs/paper.typ gen/paper.pdf", "/repo")).toEqual(["/repo/gen/paper.pdf"]);
    expect(shellWrites("typst compile docs/paper.typ", "/repo")).toEqual(["/repo/docs/paper.pdf"]);
    expect(shellWrites("typst compile -f png docs/paper.typ", "/repo")).toEqual(["/repo/docs/paper.png"]);
    expect(shellWrites("pdflatex -output-directory=gen docs/paper.tex", "/repo")).toEqual(["/repo/gen", "/repo/gen/paper.pdf"]);
    expect(shellWrites("pdflatex -interaction=nonstopmode docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("xelatex -jobname=gen/final docs/paper.tex", "/repo")).toEqual(["/repo/gen/final.pdf"]);
    expect(shellWrites("latex docs/paper.tex", "/repo")).toEqual(["/repo/paper.dvi"]);
    expect(shellWrites("latexmk -pdf -outdir=gen docs/paper.tex", "/repo")).toEqual(["/repo/gen", "/repo/gen/paper.pdf"]);
    expect(shellWrites("tectonic -o gen docs/paper.tex", "/repo")).toEqual(["/repo/gen", "/repo/gen/paper.pdf"]);
    expect(shellWrites("tectonic docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("libreoffice --headless --convert-to pdf --outdir gen docs/report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("soffice --headless --convert-to pdf:writer_pdf_Export docs/report.docx", "/repo")).toEqual(["/repo/report.pdf"]);
    expect(shellWrites("libreoffice --headless --convert-to xlsx --outdir gen a.ods b.ods", "/repo")).toEqual(["/repo/gen/a.xlsx", "/repo/gen/b.xlsx"]);
    expect(shellWrites("unoconv -f pdf -o gen/report.pdf docs/report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("unoconv docs/report.docx", "/repo")).toEqual(["/repo/docs/report.pdf"]);
    expect(shellWrites("abiword -t pdf -o gen/report.pdf docs/report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("ssconvert data/table.xlsx gen/table.csv", "/repo")).toEqual(["/repo/gen/table.csv"]);
    expect(shellWrites("quarto render docs/report.qmd --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("quarto render docs/report.qmd", "/repo")).toEqual(["/repo/docs/report.html"]);
    expect(shellWrites("quarto render docs/report.qmd --to pdf --output gen/report.pdf", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("jupyter nbconvert --to html --output-dir gen docs/nb.ipynb", "/repo")).toEqual(["/repo/gen/nb.html"]);
    expect(shellWrites("jupyter nbconvert --to script docs/nb.ipynb", "/repo")).toEqual(["/repo/docs/nb.py"]);
    expect(shellWrites("weasyprint -s print.css docs/page.html gen/page.pdf", "/repo")).toEqual(["/repo/gen/page.pdf"]);
    expect(shellWrites("wkhtmltopdf --page-size A4 docs/page.html gen/page.pdf", "/repo")).toEqual(["/repo/gen/page.pdf"]);
    expect(shellWrites("prince docs/page.html -o gen/page.pdf", "/repo")).toEqual(["/repo/gen/page.pdf"]);
    expect(shellWrites("prince docs/page.html", "/repo")).toEqual(["/repo/docs/page.pdf"]);
    expect(shellWrites("makeinfo -o gen/manual.info docs/manual.texi", "/repo")).toEqual(["/repo/gen/manual.info"]);
    expect(shellWrites("texi2pdf docs/manual.texi", "/repo")).toEqual(["/repo/docs/manual.pdf"]);
    expect(shellWrites("rst2html docs/readme.rst gen/readme.html", "/repo")).toEqual(["/repo/gen/readme.html"]);
    expect(shellWrites("sudo hugo -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("cd docs && mkdocs build -d ../gen/site", "/repo")).toEqual(["/repo/gen/site"]);
  });

  it("does not count serving, checking, version or stdout forms", () => {
    expect(shellWrites("hugo server", "/repo")).toEqual([]);
    expect(shellWrites("hugo version", "/repo")).toEqual([]);
    expect(shellWrites("hugo new content/post.md", "/repo")).toEqual([]);
    expect(shellWrites("jekyll serve", "/repo")).toEqual([]);
    expect(shellWrites("jekyll doctor", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs serve", "/repo")).toEqual([]);
    expect(shellWrites("mdbook serve", "/repo")).toEqual([]);
    expect(shellWrites("mdbook test", "/repo")).toEqual([]);
    expect(shellWrites("zola check", "/repo")).toEqual([]);
    expect(shellWrites("zola serve", "/repo")).toEqual([]);
    expect(shellWrites("eleventy --version", "/repo")).toEqual([]);
    expect(shellWrites("vitepress dev docs", "/repo")).toEqual([]);
    expect(shellWrites("astro check", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus start", "/repo")).toEqual([]);
    expect(shellWrites("asciidoctor -o - docs/guide.adoc", "/repo")).toEqual([]);
    expect(shellWrites("typst query docs/paper.typ '<x>'", "/repo")).toEqual([]);
    expect(shellWrites("typst compile docs/paper.typ -", "/repo")).toEqual([]);
    expect(shellWrites("pdflatex --version", "/repo")).toEqual([]);
    expect(shellWrites("latexmk -c docs/paper.tex", "/repo")).toEqual([]);
    expect(shellWrites("libreoffice --headless --cat docs/report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --version", "/repo")).toEqual([]);
    expect(shellWrites("quarto check", "/repo")).toEqual([]);
    expect(shellWrites("jupyter nbconvert --to html --stdout docs/nb.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("jupyter notebook", "/repo")).toEqual([]);
    expect(shellWrites("sphinx-build -b html docs", "/repo")).toEqual([]);
    expect(shellWrites("rst2html docs/readme.rst -", "/repo")).toEqual([]);
    expect(shellWrites("ssconvert data/table.xlsx -", "/repo")).toEqual([]);
    expect(shellWrites("gitbook serve", "/repo")).toEqual([]);
  });

  it("does not let a boolean flag swallow the operand after it", () => {
    expect(shellWrites("pdflatex -shell-escape docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("pdflatex -recorder docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("pdflatex -shell-escape -output-directory=gen docs/paper.tex", "/repo")).toEqual(["/repo/gen", "/repo/gen/paper.pdf"]);
    expect(shellWrites("sphinx-build --nitpicky docs gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("sphinx-build -a docs gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("sphinx-build -a --nitpicky -b html docs gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("sphinx-build --warning-file gen/warnings.txt docs gen/site", "/repo")).toEqual(["/repo/gen/warnings.txt", "/repo/gen/site"]);
    expect(shellWrites("mdbook build --open docs", "/repo")).toEqual(["/repo/docs/book"]);
    expect(shellWrites("mdbook build -o docs", "/repo")).toEqual(["/repo/docs/book"]);
    expect(shellWrites("mdbook build --open -d gen/book docs", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("latexmk -xelatex docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("latexmk -pdflatex docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("latexmk -pdflatex='pdflatex -shell-escape' docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("latexmk -e '$pdf_mode=1' docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("latexmk -r docs/latexmkrc docs/paper.tex", "/repo")).toEqual(["/repo/paper.pdf"]);
    expect(shellWrites("astro build --host --outDir gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("libreoffice --headless --env:UserInstallation=file:///tmp/lo --convert-to pdf --outdir gen docs/report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
  });

  it("counts the output pandoc names, and nothing when it writes to stdout", () => {
    expect(shellWrites("pandoc docs/a.md -o gen/a.pdf", "/repo")).toEqual(["/repo/gen/a.pdf"]);
    expect(shellWrites("pandoc --output=gen/a.pdf docs/a.md", "/repo")).toEqual(["/repo/gen/a.pdf"]);
    expect(shellWrites("pandoc -f markdown -t pdf --template docs/t.tex -o gen/a.pdf docs/a.md", "/repo")).toEqual(["/repo/gen/a.pdf"]);
    expect(shellWrites("pandoc --standalone --toc -o gen/a.html docs/a.md", "/repo")).toEqual(["/repo/gen/a.html"]);
    expect(shellWrites("pandoc -so gen/a.html docs/a.md", "/repo")).toEqual(["/repo/gen/a.html"]);
    expect(shellWrites("pandoc docs/a.md --extract-media=gen/media -o gen/a.html", "/repo")).toEqual(["/repo/gen/media", "/repo/gen/a.html"]);
    expect(shellWrites("pandoc docs/a.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc docs/a.md -o -", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --output=- docs/a.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --version", "/repo")).toEqual([]);
  });
});
