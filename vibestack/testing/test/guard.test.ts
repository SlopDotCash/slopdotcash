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

describe("shellWrites notebook or data-app tools", () => {
  it("counts the file a notebook or data-app tool writes", () => {
    expect(shellWrites("jupyter nbconvert --to html --output gen/report.html analysis.ipynb", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("jupyter nbconvert --to pdf --output-dir gen analysis.ipynb", "/repo")).toEqual(["/repo/gen/analysis.pdf"]);
    expect(shellWrites("jupyter nbconvert --to markdown notebooks/analysis.ipynb", "/repo")).toEqual(["/repo/notebooks/analysis.md"]);
    expect(shellWrites("jupyter execute --output gen/executed.ipynb analysis.ipynb", "/repo")).toEqual(["/repo/gen/executed.ipynb"]);
    expect(shellWrites("papermill gen/input.ipynb gen/output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
    expect(shellWrites("papermill -p alpha 0.5 input.ipynb gen/output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
    expect(shellWrites("quarto render report.qmd --output gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("quarto render report.qmd --output-dir gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual(["/repo/gen/notebook.html"]);
    expect(shellWrites("jupytext --to py --output gen/notebook.py notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.py"]);
    expect(shellWrites("jupytext --to py notebooks/analysis.ipynb", "/repo")).toEqual(["/repo/notebooks/analysis.py"]);
    expect(shellWrites("sudo papermill input.ipynb gen/output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
    expect(shellWrites("cd gen && papermill input.ipynb output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("jupyter notebook", "/repo")).toEqual([]);
    expect(shellWrites("jupyter nbconvert --to html --stdout analysis.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("papermill --help", "/repo")).toEqual([]);
    expect(shellWrites("quarto preview report.qmd", "/repo")).toEqual([]);
    expect(shellWrites("marimo --help", "/repo")).toEqual([]);
    expect(shellWrites("jupytext --to py --output - notebook.ipynb", "/repo")).toEqual([]);
  });
});
