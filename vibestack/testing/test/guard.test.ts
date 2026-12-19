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

describe("shellWrites weasyprint", () => {
  it("counts the output file a documented weasyprint run writes", () => {
    const writes: [string, string[]][] = [
      ["weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint - gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint https://example.com/page gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -s print.css -a notes.txt in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint in.html -e utf-8 gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint in.html gen/out.pdf -m print -u https://example.com/", ["/repo/gen/out.pdf"]],
      ["weasyprint --stylesheet=print.css --attachment=notes.txt in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint --pdf-variant=pdf/a-3b --pdf-version=1.7 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint --pdf-forms --pdf-tags --uncompressed-pdf --custom-metadata in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -p --presentational-hints --optimize-images --full-fonts --hinting in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -j 80 -D 300 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint --jpeg-quality=0 --dpi=72.5 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -t 30 --allowed-protocols=https,file --no-http-redirects --fail-on-http-errors in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint --output-intent=srgb --xmp-metadata=meta.xml in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint --attachment-relationship=Source -a notes.txt in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -sprint.css in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -pe utf-8 in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["/usr/bin/weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["npx weasyprint in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["cd gen && weasyprint ../in.html out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint -- -in.html gen/out.pdf", ["/repo/gen/out.pdf"]],
      ["weasyprint in.html /tmp/out.pdf", ["/tmp/out.pdf"]],
    ];
    for (const [command, want] of writes) expect(shellWrites(command, "/repo")).toEqual(want);
  });

  it("claims nothing for stdout, info, version, a cache folder or unrecognized forms", () => {
    const negatives: string[] = [
      "weasyprint in.html -",
      "weasyprint in.html",
      "weasyprint",
      "weasyprint in.html gen/out.pdf extra.pdf",
      "weasyprint -i in.html gen/out.pdf",
      "weasyprint --info in.html gen/out.pdf",
      "weasyprint --version in.html gen/out.pdf",
      "weasyprint -h in.html gen/out.pdf",
      "weasyprint --help in.html gen/out.pdf",
      "weasyprint --bogus in.html gen/out.pdf",
      "weasyprint -z in.html gen/out.pdf",
      "weasyprint -s",
      "weasyprint --stylesheet",
      "weasyprint --pdf-variant=pdf/a-9z in.html gen/out.pdf",
      "weasyprint --pdf-variant=PDF/A-3B in.html gen/out.pdf",
      "weasyprint -j 96 in.html gen/out.pdf",
      "weasyprint -j -1 in.html gen/out.pdf",
      "weasyprint -j 80.5 in.html gen/out.pdf",
      "weasyprint -D 0 in.html gen/out.pdf",
      "weasyprint -D -72 in.html gen/out.pdf",
      "weasyprint -t 0 in.html gen/out.pdf",
      "weasyprint -t abc in.html gen/out.pdf",
      "weasyprint --pdf-version=abc in.html gen/out.pdf",
      "weasyprint --output-intent=9bad in.html gen/out.pdf",
      "weasyprint -c cache in.html gen/out.pdf",
      "weasyprint --cache-folder=cache in.html gen/out.pdf",
      "weasyprint in.html $OUT",
      "weasyprint in.html ~/out.pdf",
      "weasyprint in.html 'gen/*.pdf'",
      "weasyprint in.html gen/",
      "weasyprint in.html ..",
      "weasyprint in.html /dev/null",
      "weasyprint in.html /dev/stdout",
      "weasyprint $IN gen/out.pdf",
      "weasyprint --presentational-hints=yes in.html gen/out.pdf",
      "weasyprint -p=yes in.html gen/out.pdf",
      "weasyprint --stylesheet= in.html gen/out.pdf",
      "weasyprint -e= utf-8 in.html gen/out.pdf",
    ];
    for (const command of negatives) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
