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

describe("shellWrites bibtex", () => {
  it("counts the bibliography and log a bibtex run writes by the aux basename", () => {
    const pair = (stem: string) => [`/repo/${stem}.bbl`, `/repo/${stem}.blg`];
    expect(shellWrites("bibtex main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("bibtex main.aux", "/repo")).toEqual(pair("main"));
    expect(shellWrites("bibtex gen/main.aux", "/repo")).toEqual(pair("main"));
    expect(shellWrites("bibtex -terse main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("bibtex -min-crossrefs=5 main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("bibtex -terse -min-crossrefs=5 gen/main.aux", "/repo")).toEqual(pair("main"));
    expect(shellWrites("npx bibtex gen/main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("pnpm exec bibtex main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("/usr/bin/bibtex main", "/repo")).toEqual(pair("main"));
    expect(shellWrites("cd gen && bibtex main", "/repo")).toEqual(["/repo/gen/main.bbl", "/repo/gen/main.blg"]);
    expect(shellWrites("bibtex my.paper.aux", "/repo")).toEqual(pair("my.paper"));
  });

  it("does not count help, version, or undocumented bibtex forms", () => {
    for (const line of [
      "bibtex -help",
      "bibtex --help",
      "bibtex -version",
      "bibtex --version",
      "bibtex",
      "bibtex main other",
      "bibtex main -terse",
      "bibtex -- main",
      "bibtex --terse main",
      "bibtex -min-crossrefs 5 main",
      "bibtex -min-crossrefs= main",
      "bibtex -min-crossrefs=x main",
      "bibtex -unknown main",
      "bibtex main.tex",
      "bibtex .aux",
      "bibtex 'gen/*.aux'",
      "bibtex $JOB",
      "echo bibtex main",
    ]) {
      expect(shellWrites(line, "/repo")).toEqual([]);
    }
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
