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

describe("shellWrites scanning-ocr", () => {
  it("counts the file a scanning or OCR tool writes, and only that file", () => {
    expect(shellWrites("scanimage --format=png --output-file gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("tesseract scan.png gen/text", "/repo")).toEqual(["/repo/gen/text"]);
    expect(shellWrites("ocrmypdf scan.pdf gen/searchable.pdf", "/repo")).toEqual(["/repo/gen/searchable.pdf"]);
    expect(shellWrites("gocr -o gen/text.txt scan.pnm", "/repo")).toEqual(["/repo/gen/text.txt"]);
    expect(shellWrites("cuneiform -o gen/text.txt scan.png", "/repo")).toEqual(["/repo/gen/text.txt"]);
    expect(shellWrites("naps2 console -o gen/scan.pdf", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("scantailor-cli scan.png gen/pages", "/repo")).toEqual(["/repo/gen/pages"]);
    expect(shellWrites("unpaper scan.ppm gen/clean.ppm", "/repo")).toEqual(["/repo/gen/clean.ppm"]);
    expect(shellWrites("pdfsandwich -o gen/searchable.pdf scan.pdf", "/repo")).toEqual(["/repo/gen/searchable.pdf"]);
    expect(shellWrites("qrencode -o gen/qr.png https://example.com", "/repo")).toEqual(["/repo/gen/qr.png"]);
    expect(shellWrites("barcode -o gen/barcode.ps -b 123456789012", "/repo")).toEqual(["/repo/gen/barcode.ps"]);
    expect(shellWrites("img2pdf scan.jpg -o gen/scan.pdf", "/repo")).toEqual(["/repo/gen/scan.pdf"]);
    expect(shellWrites("cd gen && tesseract ../scan.png text", "/repo")).toEqual(["/repo/gen/text"]);
    expect(shellWrites("sudo scanimage --output-file gen/scan.png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("tesseract scan.png stdout", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --list-devices", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --output-file -", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --output-file /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --output-file https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --output-file $OUT", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
