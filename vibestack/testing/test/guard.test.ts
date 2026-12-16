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

describe("shellWrites soffice", () => {
  it("counts the file each --convert-to conversion writes, in --outdir or the working directory", () => {
    expect(shellWrites("soffice --headless --convert-to pdf --outdir gen docs/report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("libreoffice --convert-to pdf docs/report.docx", "/repo")).toEqual(["/repo/report.pdf"]);
    expect(shellWrites("soffice --convert-to pdf --outdir gen a.docx b.odt", "/repo")).toEqual(["/repo/gen/a.pdf", "/repo/gen/b.pdf"]);
    expect(shellWrites("cd spec && soffice --convert-to json --outdir . lock.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("takes the format before any filter name and the last --convert-to and --outdir", () => {
    expect(shellWrites("soffice --convert-to pdf:writer_pdf_Export --outdir gen report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
    expect(shellWrites("soffice --convert-to 'txt:Text (encoded):UTF8' --outdir gen report.docx", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("soffice --convert-to pdf --convert-to odt --outdir gen --outdir test/traces report.docx", "/repo")).toEqual(["/repo/test/traces/report.odt"]);
    expect(shellWrites("soffice --convert-to pdf --outdir gen --convert-images-to jpg report.docx", "/repo")).toEqual(["/repo/gen/report.pdf"]);
  });

  it("keeps all but the last extension of the converted file's name", () => {
    expect(shellWrites("soffice --convert-to pdf --outdir gen notes.md.txt", "/repo")).toEqual(["/repo/gen/notes.md.pdf"]);
    expect(shellWrites("soffice --convert-to pdf --outdir gen plain", "/repo")).toEqual(["/repo/gen/plain.pdf"]);
    expect(shellWrites("soffice --convert-to pdf --outdir gen .hidden.txt", "/repo")).toEqual(["/repo/gen/.hidden.pdf"]);
  });

  it("does not count files LibreOffice does not convert", () => {
    expect(shellWrites("soffice --headless report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --cat report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice report.docx --convert-to pdf --outdir gen", "/repo")).toEqual([]);
    expect(shellWrites("soffice --convert-to=pdf --outdir gen report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --outdir gen --convert-to pdf report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --convert-to pdf --outdir gen --cat report.docx", "/repo")).toEqual([]);
    expect(shellWrites("soffice --help", "/repo")).toEqual([]);
    expect(shellWrites("soffice --version", "/repo")).toEqual([]);
  });
});
