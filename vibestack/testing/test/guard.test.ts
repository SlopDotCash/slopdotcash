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

describe("shellWrites ebook-publishing", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("kindlegen book.opf -o gen/book.mobi", "/repo")).toEqual(["/repo/gen/book.mobi"]);
    expect(shellWrites("kepubify -o gen book.epub", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("kepubify --output gen book.epub", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("kcc-c2e -o gen comic.cbz", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("calibredb export --to-dir gen 42", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("calibredb export --to-dir=gen --single-dir 42 43", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ebook-meta book.epub --to-opf gen/metadata.opf", "/repo")).toEqual(["/repo/gen/metadata.opf"]);
    expect(shellWrites("fetch-ebook-metadata -t Dune -a Herbert -o gen/metadata.opf", "/repo")).toEqual(["/repo/gen/metadata.opf"]);
    expect(shellWrites("fetch-ebook-metadata -t Dune -a Herbert --opf gen/metadata.opf --cover gen/cover.jpg", "/repo")).toEqual(["/repo/gen/metadata.opf", "/repo/gen/cover.jpg"]);
    expect(shellWrites("kindleunpack book.mobi gen/unpacked", "/repo")).toEqual(["/repo/gen/unpacked"]);
    expect(shellWrites("cd gen && kindlegen ../book.opf -o book.mobi", "/repo")).toEqual(["/repo/gen/book.mobi"]);
    expect(shellWrites("sudo kepubify -o gen book.epub", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("kindlegen --help", "/repo")).toEqual([]);
    expect(shellWrites("ebook-meta book.epub", "/repo")).toEqual([]);
    expect(shellWrites("kindlegen book.opf -o -", "/repo")).toEqual([]);
    expect(shellWrites("kepubify -o /dev/null book.epub", "/repo")).toEqual([]);
    expect(shellWrites("calibredb export --to-dir https://example.com/out 42", "/repo")).toEqual([]);
    expect(shellWrites("kcc-c2e -o $OUT comic.cbz", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
