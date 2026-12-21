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

describe("shellWrites presentation and slideshow tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a presentation or slideshow tool writes, as shellWrites is specified to count every file a shell command line writes", () => {
    const cases: [string, string[]][] = [
    ["marp gen/deck.md", ["/repo/gen/deck.html"]],
    ["marp --pdf gen/deck.md", ["/repo/gen/deck.pdf"]],
    ["marp --pptx gen/deck.md", ["/repo/gen/deck.pptx"]],
    ["marp --image gen/deck.md", ["/repo/gen/deck.png"]],
    ["marp -o gen/out.pdf gen/deck.md", ["/repo/gen/out.pdf"]],
    ["marp --output=gen/out.html gen/deck.md", ["/repo/gen/out.html"]],
    ["marp --theme gaia gen/deck.md", ["/repo/gen/deck.html"]],
    ["marp --config-file gen/marp.yml gen/deck.md", ["/repo/gen/deck.html"]],
    ["marp -I gen/decks -o gen/site", ["/repo/gen/site"]],
    ["marp -I gen/decks", ["/repo"]],
    ["marp --server gen/deck.md", []],
    ["marp --help", []],
    ["marp --version", []],
    ["marp", []],
    ["marp -o - gen/deck.md", []],
    ["marp-cli gen/deck.md", ["/repo/gen/deck.html"]],
    ["slidev build gen/slides.md --out gen/dist", ["/repo/gen/dist"]],
    ["slidev build gen/slides.md", ["/repo/dist"]],
    ["slidev build --base /talks/ gen/slides.md --out=gen/dist", ["/repo/gen/dist"]],
    ["slidev export gen/slides.md --output gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["slidev export gen/slides.md", ["/repo/slides-export.pdf"]],
    ["slidev export --format pptx gen/slides.md", ["/repo/slides-export.pptx"]],
    ["slidev export --format png gen/slides.md", ["/repo/slides-export"]],
    ["slidev export --format md --output gen/deck.md gen/slides.md", ["/repo/gen/deck.md"]],
    ["slidev format gen/slides.md", ["/repo/gen/slides.md"]],
    ["slidev format", ["/repo/slides.md"]],
    ["slidev theme eject", ["/repo/theme"]],
    ["slidev gen/slides.md", []],
    ["slidev --help", []],
    ["slidev build --help", []],
    ["reveal-md gen/deck.md --static gen/site", ["/repo/gen/site"]],
    ["reveal-md gen/deck.md --static", ["/repo/_static"]],
    ["reveal-md gen/deck.md --print gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["reveal-md gen/deck.md --theme black", []],
    ["reveal-md gen/deck.md", []],
    ["reveal-md --help", []],
    ["decktape gen/deck.html gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["decktape --slides 1-5 --size 1280x720 gen/deck.html gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["decktape https://example.com/deck gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["decktape gen/deck.html", []],
    ["decktape --help", []],
    ["landslide gen/deck.md", ["/repo/presentation.html"]],
    ["landslide gen/deck.md -d gen/deck.html", ["/repo/gen/deck.html"]],
    ["landslide --destination=gen/deck.html gen/deck.md", ["/repo/gen/deck.html"]],
    ["landslide -t gen/theme gen/deck.md -d gen/deck.html", ["/repo/gen/deck.html"]],
    ["landslide --help", []],
    ["cleaver gen/deck.md", ["/repo/gen/deck.html"]],
    ["cleaver -o gen/out.html gen/deck.md", ["/repo/gen/out.html"]],
    ["cleaver --watch gen/deck.md", ["/repo/gen/deck.html"]],
    ["cleaver --help", []],
    ["hovercraft gen/deck.rst gen/site", ["/repo/gen/site"]],
    ["hovercraft -t gen/template gen/deck.rst gen/site", ["/repo/gen/site"]],
    ["hovercraft gen/deck.rst", []],
    ["hovercraft --help", []],
    ["rst2s5 gen/deck.rst gen/deck.html", ["/repo/gen/deck.html"]],
    ["rst2s5 gen/deck.rst", []],
    ["rst2s5.py gen/deck.rst gen/deck.html", ["/repo/gen/deck.html"]],
    ["pdfpc gen/deck.pdf", ["/repo/gen/deck.pdfpc"]],
    ["pdfpc -d 30 gen/deck.pdf", ["/repo/gen/deck.pdfpc"]],
    ["pdfpc --help", []],
    ["presenterm --export-pdf gen/deck.md", ["/repo/gen/deck.pdf"]],
    ["presenterm --export-html gen/deck.md", ["/repo/gen/deck.html"]],
    ["presenterm gen/deck.md", []],
    ["presenterm --validate-snippets gen/deck.md", []],
    ["presenterm --help", []],
    ["impress gen/deck.odp", ["/repo/gen/deck.odp"]],
    ["impress", ["/repo"]],
    ["impress --help", []],
    ["simpress gen/deck.odp", ["/repo/gen/deck.odp"]],
    ["calligrastage gen/deck.odp", ["/repo/gen/deck.odp"]],
    ["kpresenter gen/deck.odp", ["/repo/gen/deck.odp"]],
    ["ease gen/deck.ease", ["/repo/gen/deck.ease"]],
    ["pinpoint gen/deck.pinpoint", ["/repo"]],
    ["impressive gen/deck.pdf", ["/repo"]],
    ["keyjnote gen/deck.pdf", ["/repo"]],
    ["pympress gen/deck.pdf", ["/repo"]],
    ["dspdfviewer gen/deck.pdf", ["/repo"]],
    ["mdp gen/deck.md", []],
    ["patat gen/deck.md", []],
    ["sent gen/deck.txt", []],
    ["slides gen/deck.md", []],
    ["lookatme gen/deck.md", []],
    ["present gen/deck.slide", []],
    ["tpp gen/deck.tpp", []],
    ["mdp --help", []],
    ["sudo marp gen/deck.md", ["/repo/gen/deck.html"]],
    ["timeout 30 marp --pdf gen/deck.md", ["/repo/gen/deck.pdf"]],
    ["pnpm exec slidev build gen/slides.md --out gen/dist", ["/repo/gen/dist"]],
    ["npx @marp-team/marp-cli gen/deck.md", ["/repo/gen/deck.html"]],
    ["npx @slidev/cli export gen/slides.md --output gen/deck.pdf", ["/repo/gen/deck.pdf"]],
    ["uvx hovercraft gen/deck.rst gen/site", ["/repo/gen/site"]],
    ["busybox impress gen/deck.odp", ["/repo/gen/deck.odp"]],
    ["go run example.com/presenterm --export-pdf gen/deck.md", ["/repo/gen/deck.pdf"]],
    ["marp gen/deck.md > gen/log.txt", ["/repo/gen/log.txt", "/repo/gen/deck.html"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["constructor gen/deck.md", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
