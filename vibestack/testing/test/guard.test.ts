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

describe("shellWrites media and document converters", () => {
  it("counts the file an ffmpeg, ImageMagick, pandoc, LibreOffice, typst, LaTeX, qpdf, ghostscript, graphviz, plantuml or image optimizer conversion writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["echo x >> gen/f", ["/repo/gen/f"]],
    ["ffmpeg -i in.mp4 gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["ffmpeg -y -i in.mp4 -vf scale=640:-1 -c:v libx264 -crf 23 gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["ffmpeg -i in.mp4 -vn -c:a libmp3lame -b:a 128k gen/out.mp3", ["/repo/gen/out.mp3"]],
    ["ffmpeg -i a.mp4 -i b.mp3 -map 0:v -map 1:a -shortest gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["ffmpeg -ss 10 -i in.mp4 -t 5 -frames:v 1 gen/frame.png", ["/repo/gen/frame.png"]],
    ["ffmpeg -i in.mp4 gen/a.mp4 gen/b.webm", ["/repo/gen/a.mp4", "/repo/gen/b.webm"]],
    ["ffmpeg -i in.mp4 -f null -", []],
    ["ffmpeg -i in.mp4 -f mp4 pipe:1", []],
    ["ffmpeg -i in.mp4 rtmp://example.com/live", []],
    ["ffmpeg -i in.mp4 -progress gen/progress.txt gen/out.mp4", ["/repo/gen/out.mp4", "/repo/gen/progress.txt"]],
    ["ffmpeg -version", []],
    ["ffmpeg -formats", []],
    ["ffprobe -show_format in.mp4", []],
    ["avconv -i in.avi gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["ffmpeg -i in.mp4 -- gen/-out.mp4", ["/repo/gen/-out.mp4"]],
    ["ffmpeg -i in.mp4 gen/out-%03d.png", ["/repo/gen/out-%03d.png"]],
    ["ffmpeg -i in.mp4 $DEST", []],
    ["HandBrakeCLI -i in.mkv -o gen/out.mp4 --preset Fast", ["/repo/gen/out.mp4"]],
    ["HandBrakeCLI --input in.mkv --output=gen/out.m4v -Z Normal", ["/repo/gen/out.m4v"]],
    ["HandBrakeCLI --preset-list", []],
    ["mkvmerge -o gen/out.mkv in.mp4 subs.srt", ["/repo/gen/out.mkv"]],
    ["mkvmerge --output gen/out.mkv --title Movie in.mp4", ["/repo/gen/out.mkv"]],
    ["mkvmerge -i in.mkv", []],
    ["mkvpropedit gen/movie.mkv --edit info --set title=New", ["/repo/gen/movie.mkv"]],
    ["mkvpropedit movie.mkv", []],
    ["MP4Box -add in.h264 -new gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["MP4Box in.mp4 -out gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["MP4Box -info in.mp4", []],
    ["sox in.wav gen/out.mp3", ["/repo/gen/out.mp3"]],
    ["sox in.wav gen/out.wav trim 0 10 gain -3", ["/repo/gen/out.wav"]],
    ["sox -n gen/tone.wav synth 3 sine 440", ["/repo/gen/tone.wav"]],
    ["sox in.wav -t mp3 gen/out.mp3 rate 44100", ["/repo/gen/out.mp3"]],
    ["sox --help", []],
    ["sox in.wav gen/out.wav spectrogram -o gen/spec.png", ["/repo/gen/out.wav", "/repo/gen/spec.png"]],
    ["lame in.wav gen/out.mp3", ["/repo/gen/out.mp3"]],
    ["lame -V2 --tt Title in.wav", ["/repo/in.mp3"]],
    ["lame --decode in.mp3 gen/out.wav", ["/repo/gen/out.wav"]],
    ["lame --out-dir gen in.wav", ["/repo/gen/in.mp3"]],
    ["opusenc --bitrate 96 in.wav gen/out.opus", ["/repo/gen/out.opus"]],
    ["opusenc in.wav -", []],
    ["oggenc -q 5 -o gen/out.ogg in.wav", ["/repo/gen/out.ogg"]],
    ["oggenc in.wav", ["/repo/in.ogg"]],
    ["oggdec -o gen/out.wav in.ogg", ["/repo/gen/out.wav"]],
    ["flac in.wav", ["/repo/in.flac"]],
    ["flac -o gen/out.flac in.wav", ["/repo/gen/out.flac"]],
    ["flac --output-prefix=gen/ in.wav other.wav", ["/repo/gen/in.flac", "/repo/gen/other.flac"]],
    ["flac -d in.flac", ["/repo/in.wav"]],
    ["flac -t in.flac", []],
    ["flac -c in.wav", []],
    ["metaflac --set-tag=TITLE=New gen/song.flac", ["/repo/gen/song.flac"]],
    ["metaflac --show-tag=TITLE song.flac", []],
    ["convert in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["magick in.png -resize 50% -strip gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["magick convert in.png -quality 80 gen/out.webp", ["/repo/gen/out.webp"]],
    ["magick in.png -write gen/thumb.png gen/out.png", ["/repo/gen/thumb.png", "/repo/gen/out.png"]],
    ["convert in.png png:gen/out", ["/repo/gen/out"]],
    ["convert in.png info:", []],
    ["convert in.png -", []],
    ["magick identify in.png", []],
    ["identify in.png", []],
    ["magick -version", []],
    ["gm convert in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["gm identify in.png", []],
    ["mogrify -resize 50% gen/a.png gen/b.png", ["/repo/gen/a.png", "/repo/gen/b.png"]],
    ["mogrify -format jpg -path gen in.png", ["/repo/gen/in.jpg"]],
    ["mogrify -format webp photos/in.png", ["/repo/photos/in.webp"]],
    ["magick mogrify -strip gen/a.png", ["/repo/gen/a.png"]],
    ["cwebp -q 80 in.png -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["cwebp -lossless in.png -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["dwebp in.webp -o gen/out.png", ["/repo/gen/out.png"]],
    ["gif2webp in.gif -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["webpmux -set icc profile.icc in.webp -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["avifenc -q 60 in.png gen/out.avif", ["/repo/gen/out.avif"]],
    ["avifdec in.avif gen/out.png", ["/repo/gen/out.png"]],
    ["cjxl in.png gen/out.jxl", ["/repo/gen/out.jxl"]],
    ["djxl in.jxl gen/out.png", ["/repo/gen/out.png"]],
    ["heif-convert in.heic gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["zopflipng in.png gen/out.png", ["/repo/gen/out.png"]],
    ["jpegtran -copy none -outfile gen/out.jpg in.jpg", ["/repo/gen/out.jpg"]],
    ["jpegtran -optimize in.jpg", []],
    ["rsvg-convert -w 512 in.svg -o gen/out.png", ["/repo/gen/out.png"]],
    ["rsvg-convert in.svg", []],
    ["optipng -o2 gen/a.png", ["/repo/gen/a.png"]],
    ["optipng -out gen/out.png in.png", ["/repo/gen/out.png"]],
    ["optipng -dir gen in.png", ["/repo/gen/in.png"]],
    ["optipng -simulate in.png", []],
    ["oxipng -o 4 gen/a.png", ["/repo/gen/a.png"]],
    ["oxipng --out gen/out.png in.png", ["/repo/gen/out.png"]],
    ["oxipng -P gen/a.png", []],
    ["oxipng -d gen/a.png", []],
    ["oxipng --stdout in.png", []],
    ["jpegoptim --strip-all gen/a.jpg", ["/repo/gen/a.jpg"]],
    ["jpegoptim -d gen -m80 in.jpg", ["/repo/gen/in.jpg"]],
    ["jpegoptim --noaction in.jpg", []],
    ["jpegoptim -n .studio/photo.jpg", []],
    ["jpegoptim -qn .studio/photo.jpg", []],
    ["pngquant --quality 65-80 in.png", ["/repo/in-fs8.png"]],
    ["pngquant --ext .png --force gen/a.png", ["/repo/gen/a.png"]],
    ["pngquant -o gen/out.png in.png", ["/repo/gen/out.png"]],
    ["pngquant --floyd -o gen/out.png in.png", ["/repo/gen/out.png"]],
    ["pngquant --floyd=0.5 in.png", ["/repo/in-fs8.png"]],
    ["gifsicle -O3 in.gif -o gen/out.gif", ["/repo/gen/out.gif"]],
    ["gifsicle -b gen/a.gif", ["/repo/gen/a.gif"]],
    ["gifsicle --info in.gif", []],
    ["gifsicle --optimize --lossy --dither --loopcount in.gif -o gen/out.gif", ["/repo/gen/out.gif"]],
    ["gifsicle --optimize=3 -b gen/a.gif", ["/repo/gen/a.gif"]],
    ["svgo gen/icon.svg", ["/repo/gen/icon.svg"]],
    ["svgo -i in.svg -o gen/out.svg", ["/repo/gen/out.svg"]],
    ["svgo -f gen/icons", ["/repo/gen/icons"]],
    ["exiftool -Title=New gen/photo.jpg", ["/repo/gen/photo.jpg"]],
    ["exiftool -overwrite_original -Artist=Me gen/photo.jpg", ["/repo/gen/photo.jpg"]],
    ["exiftool -o gen/out.jpg -Title=New in.jpg", ["/repo/gen/out.jpg"]],
    ["exiftool -Title photo.jpg", []],
    ["exiftool -json photo.jpg", []],
    ["exiftool -w gen/%f.txt photo.jpg", ["/repo/gen/photo.txt"]],
    ["exiftool -w txt gen/photo.jpg", ["/repo/gen/photo.txt"]],
    ["exiftool -textOut+! %d%f.txt gen/photo.jpg", ["/repo/gen/photo.txt"]],
    ["exiftool -W gen/%f_%t.txt photo.jpg", ["/repo/gen/photo_%t.txt"]],
    ["exiftool -tagOut gen/%F.txt photo.jpg", ["/repo/gen/photo.jpg.txt"]],
    ["exiftool -Wext txt -W gen/%f_%t.txt photo.jpg", ["/repo/gen/photo_%t.txt"]],
    ["exiftool -Title=New -w gen/%f.txt photo.jpg", ["/repo/gen/photo.txt", "/repo/photo.jpg"]],
    ["exiftool -o gen/ -Title=New in.jpg", ["/repo/gen/in.jpg"]],
    ["exiftool -o gen/%f_new.%e -Title=New in.jpg", ["/repo/gen/in_new.jpg"]],
    ["exiftool -FileName=gen/%f.%e photo.jpg", ["/repo/gen/photo.jpg", "/repo/photo.jpg"]],
    ["exiftool -Directory=gen photo.jpg", ["/repo/gen/photo.jpg", "/repo/photo.jpg"]],
    ["pandoc doc.md -o gen/doc.html", ["/repo/gen/doc.html"]],
    ["pandoc -f markdown -t html --toc doc.md --output=gen/doc.html", ["/repo/gen/doc.html"]],
    ["pandoc doc.md", []],
    ["pandoc doc.md -o -", []],
    ["pandoc --extract-media gen/media doc.md -o gen/doc.docx", ["/repo/gen/doc.docx", "/repo/gen/media"]],
    ["pandoc --version", []],
    ["pandoc doc.md --mathjax -o gen/out.html", ["/repo/gen/out.html"]],
    ["pandoc doc.md --mathjax=https://example.com/MathJax.js -o gen/out.html", ["/repo/gen/out.html"]],
    ["pandoc doc.md --katex --webtex -o gen/out.html", ["/repo/gen/out.html"]],
    ["libreoffice --headless --convert-to pdf doc.docx", ["/repo/doc.pdf"]],
    ["soffice --headless --convert-to pdf --outdir gen doc.docx other.odt", ["/repo/gen/doc.pdf", "/repo/gen/other.pdf"]],
    ["libreoffice --convert-to txt:Text doc.docx", ["/repo/doc.txt"]],
    ["libreoffice doc.docx", []],
    ["typst compile doc.typ", ["/repo/doc.pdf"]],
    ["typst compile doc.typ gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["typst watch --format png doc.typ", ["/repo/doc.png"]],
    ["typst query doc.typ '<x>'", []],
    ["pdflatex doc.tex", ["/repo/doc.pdf", "/repo/doc.aux", "/repo/doc.log"]],
    ["pdflatex -output-directory=gen -interaction=nonstopmode doc.tex", ["/repo/gen/doc.pdf", "/repo/gen/doc.aux", "/repo/gen/doc.log"]],
    ["xelatex -jobname=paper doc.tex", ["/repo/paper.pdf", "/repo/paper.aux", "/repo/paper.log"]],
    ["latex doc.tex", ["/repo/doc.dvi", "/repo/doc.aux", "/repo/doc.log"]],
    ["pdflatex -draftmode doc.tex", ["/repo/doc.aux", "/repo/doc.log"]],
    ["latexmk -pdf doc.tex", ["/repo/doc.pdf"]],
    ["latexmk -output-directory=gen -pdf doc.tex", ["/repo/gen/doc.pdf"]],
    ["latexmk -C doc.tex", []],
    ["asciidoctor doc.adoc", ["/repo/doc.html"]],
    ["asciidoctor -D gen docs/doc.adoc", ["/repo/gen/doc.html"]],
    ["asciidoctor -o gen/out.html doc.adoc", ["/repo/gen/out.html"]],
    ["rst2html doc.rst gen/doc.html", ["/repo/gen/doc.html"]],
    ["rst2html doc.rst", []],
    ["wkhtmltopdf --page-size A4 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["wkhtmltoimage in.html gen/out.png", ["/repo/gen/out.png"]],
    ["weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["weasyprint -s style.css in.html -", []],
    ["qpdf in.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["qpdf --decrypt in.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["qpdf --empty --pages a.pdf 1 b.pdf 2 -- gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["qpdf --check in.pdf", []],
    ["qpdf --replace-input gen/doc.pdf", ["/repo/gen/doc.pdf"]],
    ["gs -dBATCH -dNOPAUSE -sDEVICE=pdfwrite -sOutputFile=gen/out.pdf in.pdf", ["/repo/gen/out.pdf"]],
    ["gs -o gen/out.pdf -sDEVICE=pdfwrite in.pdf", ["/repo/gen/out.pdf"]],
    ["pdftk in.pdf cat 1-2 output gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["pdftk in.pdf output -", []],
    ["pdfunite a.pdf b.pdf gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["pdfseparate in.pdf gen/page-%d.pdf", ["/repo/gen/page-%d.pdf"]],
    ["pdftoppm -png -r 150 in.pdf gen/page", ["/repo/gen/page"]],
    ["pdftocairo -svg in.pdf gen/out", ["/repo/gen/out"]],
    ["pdfimages -png in.pdf gen/img", ["/repo/gen/img"]],
    ["pdfimages -list in.pdf", []],
    ["dot -Tpng graph.dot -o gen/graph.png", ["/repo/gen/graph.png"]],
    ["dot -Tsvg -O graph.dot", ["/repo/graph.dot.svg"]],
    ["dot graph.dot", []],
    ["neato -Tpdf -o gen/graph.pdf graph.dot", ["/repo/gen/graph.pdf"]],
    ["inkscape in.svg --export-filename=gen/out.png", ["/repo/gen/out.png"]],
    ["inkscape in.svg -o gen/out.pdf --export-type=pdf", ["/repo/gen/out.pdf"]],
    ["inkscape --query-all in.svg", []],
    ["plantuml diagram.puml", ["/repo/diagram.png"]],
    ["plantuml -o gen -tsvg docs/diagram.puml", ["/repo/gen/diagram.svg"]],
    ["plantuml -checkonly diagram.puml", []],
    ["plantuml -pipe < diagram.puml", []],
    ["mmdc -i diagram.mmd -o gen/diagram.svg", ["/repo/gen/diagram.svg"]],
    ["mmdc -i diagram.mmd -o gen/diagram.png -t dark", ["/repo/gen/diagram.png"]],
    ["pnpm exec svgo gen/icon.svg", ["/repo/gen/icon.svg"]],
    ["npx mmdc -i d.mmd -o gen/d.svg", ["/repo/gen/d.svg"]],
    ["uv run weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
    ["sudo ffmpeg -i in.mp4 gen/out.mp4", ["/repo/gen/out.mp4"]],
    ["cd gen && pandoc ../doc.md -o doc.html", ["/repo/gen/doc.html"]],
    ["ffmpeg -i in.mp4 gen/out.mp4 && echo done > gen/done.txt", ["/repo/gen/out.mp4", "/repo/gen/done.txt"]],
    ["pnpm run convert", []],
    ["yarn run convert in.png out.jpg", []],
    ["echo ffmpeg -i in.mp4 gen/out.mp4", []],
    ["ls gen", []],
    ["cat doc.md", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
