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

describe("shellWrites scanning and OCR tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a scanning or OCR tool writes, and nothing for query, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("scanimage --format=png --output-file gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("scanimage -d scanner --format tiff -o gen/scan.tiff", "/repo")).toEqual(["/repo/gen/scan.tiff"]);
    expect(shellWrites("scanimage --batch=gen/page-%04d.png --batch-count 3 --format png", "/repo")).toEqual(["/repo/gen/page-%04d.png"]);
    expect(shellWrites("scanimage -b gen/page-%d.pnm --resolution 300", "/repo")).toEqual(["/repo/gen/page-%d.pnm"]);
    expect(shellWrites("scanimage --format=png", "/repo")).toEqual([]);
    expect(shellWrites("scanimage -L", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --list-devices", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --batch --format png", "/repo")).toEqual([]);
    expect(shellWrites("scanimage -o $SCAN", "/repo")).toEqual([]);
    expect(shellWrites("scanadf -o gen/page-%04d.pnm -d scanner", "/repo")).toEqual(["/repo/gen/page-%04d.pnm"]);
    expect(shellWrites("scanadf --output-file gen/page-%04d.pnm --start-count 1 --end-count 4", "/repo")).toEqual(["/repo/gen/page-%04d.pnm"]);
    expect(shellWrites("scanadf -L", "/repo")).toEqual([]);
    expect(shellWrites("xsane --save --no-mode-selection --force-filename gen/scan.png scanner", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("xsane -s -n -N gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("xsane --viewer scanner", "/repo")).toEqual([]);
    expect(shellWrites("gscan2pdf --device scanner --log=gen/gscan2pdf.log", "/repo")).toEqual(["/repo/gen/gscan2pdf.log"]);
    expect(shellWrites("gscan2pdf --import=scan.pdf", "/repo")).toEqual([]);
    expect(shellWrites("naps2 console -o gen/scan.pdf -p profile --ocrlang eng", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("naps2.console --output gen/scan.pdf -i page1.png", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("naps2 -o gen/combined.pdf -i page1.png", "/repo")).toEqual(["/repo/gen/combined.pdf"]);
    expect(shellWrites("naps2 console -p profile", "/repo")).toEqual([]);
    expect(shellWrites("unpaper --layout single scan.pnm gen/clean.pnm", "/repo")).toEqual(["/repo/gen/clean.pnm"]);
    expect(shellWrites("unpaper -l double in1.pnm in2.pnm gen/out1.pnm gen/out2.pnm", "/repo")).toEqual(["/repo/gen/out2.pnm"]);
    expect(shellWrites("unpaper --help", "/repo")).toEqual([]);
    expect(shellWrites("ocrad -o gen/scan.txt scan.pnm", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("ocrad --format=utf8 --export=gen/scan.orf -o gen/scan.txt scan.png", "/repo")).toEqual(["/repo/gen/scan.orf","/repo/gen/scan.txt"]);
    expect(shellWrites("ocrad scan.pnm", "/repo")).toEqual([]);
    expect(shellWrites("gocr -i scan.pnm -o gen/scan.txt", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("gocr -f UTF8 -e gen/errors.txt scan.pnm", "/repo")).toEqual(["/repo/gen/errors.txt"]);
    expect(shellWrites("gocr scan.pnm", "/repo")).toEqual([]);
    expect(shellWrites("cuneiform -l eng -f hocr -o gen/scan.hocr scan.png", "/repo")).toEqual(["/repo/gen/scan.hocr"]);
    expect(shellWrites("cuneiform -l eng scan.png", "/repo")).toEqual([]);
    expect(shellWrites("pdfsandwich -lang eng -o gen/scan_ocr.pdf scan.pdf", "/repo")).toEqual(["/repo/gen/scan_ocr.pdf"]);
    expect(shellWrites("pdfsandwich -nthreads 4 -rgb scan.pdf", "/repo")).toEqual([]);
    expect(shellWrites("hocr2pdf -i scan.tiff -o gen/scan.pdf", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("hocr2pdf --input scan.tiff --output=gen/scan.pdf --resolution 300", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("ocrfeeder-cli -i scan1.png -f PDF -o gen/scan.pdf", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("ocrfeeder-cli --images=scan1.png --format=ODT --output=gen/scan.odt --engine GOCR", "/repo")).toEqual(["/repo/gen/scan.odt"]);
    expect(shellWrites("calamari-train --files line.png --output_dir gen/model", "/repo")).toEqual(["/repo/gen/model"]);
    expect(shellWrites("calamari-train --files line.png --early_stopping_best_model_output_dir=gen/best", "/repo")).toEqual(["/repo/gen/best"]);
    expect(shellWrites("calamari-cross-fold-train --files line.png --best_models_dir gen/best", "/repo")).toEqual(["/repo/gen/best"]);
    expect(shellWrites("calamari-cross-fold-train --files line.png --best_models_dir=gen/best --temporary_dir=gen/tmp", "/repo")).toEqual(["/repo/gen/best","/repo/gen/tmp"]);
    expect(shellWrites("paddleocr ocr -i scan.png --save_path gen/results --lang en", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("paddleocr pp_structurev3 -i scan.png --save_path=gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("paddleocr --image_dir scan.png --type structure --recovery=true --output=gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("paddleocr --image_dir scan.png --use_angle_cls true --lang en", "/repo")).toEqual([]);
    expect(shellWrites("ocropus-nlbin scan.png -o gen/book", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("ocropus-hocr book/0001.bin.png -o gen/book.html", "/repo")).toEqual(["/repo/gen/book.html"]);
    expect(shellWrites("ocropus-rtrain -o gen/model line.bin.png", "/repo")).toEqual(["/repo/gen/model"]);
    expect(shellWrites("ocropus-gtedit html -o gen/page.html line.png", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("ocropus-gtedit extract -o gen/lines page.html", "/repo")).toEqual(["/repo/gen/lines"]);
    expect(shellWrites("ocrd workspace init gen/workspace", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("ocrd workspace -d gen/workspace init", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("ocrd workspace --directory gen/workspace clone https://example.com/mets.xml", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("ocrd workspace clone https://example.com/mets.xml gen/workspace", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("ocrd workspace find", "/repo")).toEqual([]);
    expect(shellWrites("ocrd workspace list-group", "/repo")).toEqual([]);
    expect(shellWrites("pdfocr -hocr scan.hocr -pdf scan.pdf -output gen/scan_searchable.pdf", "/repo")).toEqual(["/repo/gen/scan_searchable.pdf"]);
    expect(shellWrites("pdfocr -pdf scan.pdf -check-ocr", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 scanimage --format=png -o gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("sudo scanadf -o gen/page-%04d.pnm", "/repo")).toEqual(["/repo/gen/page-%04d.pnm"]);
    expect(shellWrites("uv run paddleocr ocr -i scan.png --save_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("scanimage --format=png -o gen/scan.png > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/scan.png"]);
    expect(shellWrites("ocrad scan.pnm | tee gen/scan.txt", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("scanimage --format=png -o gen/scan.png && ocrad -o gen/scan.txt gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png","/repo/gen/scan.txt"]);
    expect(shellWrites("tesseract scan.png gen/scan", "/repo")).toEqual([]);
    expect(shellWrites("ocrmypdf scan.pdf gen/scan_ocr.pdf", "/repo")).toEqual([]);
    expect(shellWrites("easyocr -l en -f scan.png", "/repo")).toEqual([]);
    expect(shellWrites("kraken -i scan.png gen/scan.txt ocr", "/repo")).toEqual([]);
    expect(shellWrites("surya_ocr scan.png --output_dir gen/results", "/repo")).toEqual([]);
    expect(shellWrites("marker_single doc.pdf --output_dir gen/marker", "/repo")).toEqual([]);
    expect(shellWrites("enscript -o gen/doc.ps doc.txt", "/repo")).toEqual([]);
    expect(shellWrites("a2ps -o gen/doc.ps doc.txt", "/repo")).toEqual([]);
    expect(shellWrites("lp -d printer gen/doc.ps", "/repo")).toEqual([]);
    expect(shellWrites("lpr -P printer gen/doc.ps", "/repo")).toEqual([]);
    expect(shellWrites("cupsfilter -o media=A4 scan.pdf", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf gen/in.md", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -i gen/in.mp4 gen/out.mp4", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/file https://example.com/file", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo eval -o gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("httrack https://example.com -O gen/mirror", "/repo")).toEqual([]);
    expect(shellWrites("chef generate cookbook gen/cookbook", "/repo")).toEqual([]);
    expect(shellWrites("tmux save-buffer gen/buffer.txt", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --format=png -o -", "/repo")).toEqual([]);
    expect(shellWrites("ocrad -o gen/*.txt scan.pnm", "/repo")).toEqual([]);
  });
});
