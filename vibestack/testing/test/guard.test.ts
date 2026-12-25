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
    const cases: [string, string[]][] = [
      ["pandoc in.md -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["pandoc --output=gen/out.pdf in.md", ["/repo/gen/out.pdf"]],
      ["pandoc -ogen/out.pdf in.md", ["/repo/gen/out.pdf"]],
      ["pandoc --standalone in.md -o gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["pandoc in.md --extract-media gen/media -o gen/out.pdf", ["/repo/gen/out.pdf", "/repo/gen/media"]],
      ["pandoc in.md --log gen/pandoc.log -o out.pdf", ["/repo/out.pdf", "/repo/gen/pandoc.log"]],
      ["soffice --headless --convert-to pdf --outdir gen in.docx", ["/repo/gen/in.pdf"]],
      ["soffice --convert-to docx in.odt", ["/repo/in.docx"]],
      ["libreoffice --convert-to pdf a.docx b.docx", ["/repo/a.pdf", "/repo/b.pdf"]],
      ["typst compile docs/main.typ", ["/repo/docs/main.pdf"]],
      ["typst compile main.typ gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["typst compile --format png main.typ", ["/repo/main.png"]],
      ["typst compile -f svg main.typ", ["/repo/main.svg"]],
      ["tectonic paper.tex", ["/repo/paper.pdf"]],
      ["tectonic --outdir gen paper.tex", ["/repo/gen/paper.pdf"]],
      ["tectonic -X compile paper.tex", ["/repo/paper.pdf"]],
      ["pdflatex main.tex", ["/repo/main.pdf"]],
      ["pdflatex -output-directory=gen main.tex", ["/repo/gen/main.pdf"]],
      ["pdflatex -jobname=draft main.tex", ["/repo/draft.pdf"]],
      ["xelatex -interaction=nonstopmode -halt-on-error main.tex", ["/repo/main.pdf"]],
      ["latex main.tex", ["/repo/main.dvi"]],
      ["wkhtmltopdf --page-size A4 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -s style.css in.html out.pdf", ["/repo/out.pdf"]],
      ["asciidoctor doc.adoc", ["/repo/doc.html"]],
      ["asciidoctor -D gen doc.adoc", ["/repo/gen/doc.html"]],
      ["asciidoctor -b docbook doc.adoc", ["/repo/doc.xml"]],
      ["asciidoctor -o gen/out.html doc.adoc", ["/repo/gen/out.html"]],
      ["ebook-convert in.epub gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["qpdf in.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["qpdf --password secret in.pdf out.pdf", ["/repo/out.pdf"]],
      ["qpdf --replace-input in.pdf", ["/repo/in.pdf"]],
      ["pdftk a.pdf b.pdf cat output gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["pdfunite a.pdf b.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["pdfseparate -f 1 -l 3 in.pdf gen/page-%d.pdf", ["/repo/gen/page-%d.pdf"]],
      ["mutool draw -o gen/out.png in.pdf", ["/repo/gen/out.png"]],
      ["mutool clean in.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["gs -sDEVICE=pdfwrite -sOutputFile=gen/out.pdf in.ps", ["/repo/gen/out.pdf"]],
      ["gs -o gen/out.pdf in.ps", ["/repo/gen/out.pdf"]],
      ["rst2html in.rst gen/out.html", ["/repo/gen/out.html"]],
      ["rst2html --stylesheet style.css in.rst out.html", ["/repo/out.html"]],
      ["cd gen && pandoc ../in.md -o out.pdf", ["/repo/gen/out.pdf"]],
      ["sudo pandoc in.md -o gen/out.pdf", ["/repo/gen/out.pdf"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("does not count document runs that name no new file here", () => {
    const cases = [
      "pandoc in.md",
      "pandoc in.md -o -",
      "pandoc --help -o gen/out.pdf",
      "pandoc in.md -o https://example.com/out.pdf",
      "soffice in.docx",
      "soffice --cat in.docx",
      "typst query main.typ",
      "typst --version",
      "pdflatex -draftmode main.tex",
      "wkhtmltopdf in.html -",
      "asciidoctor -o - doc.adoc",
      "qpdf --check in.pdf",
      "pdftk a.pdf dump_data output -",
      "mutool show in.pdf",
      "gs in.ps",
      "rst2latex in.rst",
      "tar -cf gen/out.tar in.txt",
      "curl -o gen/f.zip https://example.com/f.zip",
      "echo x > gen/f",
    ];
    for (const command of cases.slice(0, -1)) expect(shellWrites(command, "/repo"), command).toEqual([]);
    expect(shellWrites(cases.at(-1)!, "/repo")).toEqual(["/repo/gen/f"]);
  });
});
