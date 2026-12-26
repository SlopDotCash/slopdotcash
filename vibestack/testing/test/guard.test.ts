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

describe("shellWrites notebook-data-app", () => {
  it("counts the file a notebook or data-app tool writes, and only that file", () => {
    expect(shellWrites("jupyter nbconvert --to html notebook.ipynb --output gen/notebook.html", "/repo")).toEqual(["/repo/gen/notebook.html"]);
    expect(shellWrites("jupyter nbconvert --to script notebook.ipynb --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jupyter nbconvert --inplace --execute notebook.ipynb", "/repo")).toEqual(["/repo/notebook.ipynb"]);
    expect(shellWrites("jupytext --to py notebook.ipynb -o gen/notebook.py", "/repo")).toEqual(["/repo/gen/notebook.py"]);
    expect(shellWrites("papermill input.ipynb gen/output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
    expect(shellWrites("quarto render document.qmd --output gen/document.html", "/repo")).toEqual(["/repo/gen/document.html"]);
    expect(shellWrites("quarto render document.qmd --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual(["/repo/gen/notebook.html"]);
    expect(shellWrites("jupyter-book build book --path-output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("panel convert app.py --to pyodide-worker --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("nbconvert --to pdf notebook.ipynb --output gen/notebook.pdf", "/repo")).toEqual(["/repo/gen/notebook.pdf"]);
    expect(shellWrites("cd gen && papermill ../input.ipynb output.ipynb", "/repo")).toEqual(["/repo/gen/output.ipynb"]);
    expect(shellWrites("sudo jupytext --to py notebook.ipynb -o gen/notebook.py", "/repo")).toEqual(["/repo/gen/notebook.py"]);
    expect(shellWrites("jupyter notebook", "/repo")).toEqual([]);
    expect(shellWrites("marimo edit notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("jupyter --output -", "/repo")).toEqual([]);
    expect(shellWrites("jupyter --output /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("jupyter --output https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("jupyter --output $OUT", "/repo")).toEqual([]);
    expect(shellWrites("jupyter --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
