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

describe("shellWrites notebook and data-app tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a notebook or data-app tool writes, and nothing for server, check, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual(["/repo/gen/notebook.html"]);
    expect(shellWrites("marimo export ipynb notebook.py --output gen/notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("marimo export md notebook.py -o gen/notebook.md", "/repo")).toEqual(["/repo/gen/notebook.md"]);
    expect(shellWrites("marimo export script notebook.py -o gen/notebook-script.py", "/repo")).toEqual(["/repo/gen/notebook-script.py"]);
    expect(shellWrites("marimo convert notebook.ipynb -o gen/notebook.py", "/repo")).toEqual(["/repo/gen/notebook.py"]);
    expect(shellWrites("marimo export html notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("marimo convert notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("marimo edit notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("marimo run notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("marimo check notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("myst init", "/repo")).toEqual(["/repo/myst.yml"]);
    expect(shellWrites("mystmd init --project", "/repo")).toEqual(["/repo/myst.yml"]);
    expect(shellWrites("myst build --html", "/repo")).toEqual([]);
    expect(shellWrites("myst build --pdf paper.md", "/repo")).toEqual([]);
    expect(shellWrites("myst start", "/repo")).toEqual([]);
    expect(shellWrites("jupyter-book build book --path-output gen/book", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("jb build book --path-output=gen/book --builder html", "/repo")).toEqual(["/repo/gen/book"]);
    expect(shellWrites("jupyter-book create gen/mybook", "/repo")).toEqual(["/repo/gen/mybook"]);
    expect(shellWrites("jupyter-book toc book --output-folder gen/toc", "/repo")).toEqual(["/repo/gen/toc"]);
    expect(shellWrites("jupyter-book build book", "/repo")).toEqual([]);
    expect(shellWrites("jupyter-book clean book --all", "/repo")).toEqual([]);
    expect(shellWrites("nbdev_clean gen/notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nbdev_clean gen/a.ipynb gen/b.ipynb", "/repo")).toEqual(["/repo/gen/a.ipynb","/repo/gen/b.ipynb"]);
    expect(shellWrites("nbdev_changelog", "/repo")).toEqual(["/repo/CHANGELOG.md"]);
    expect(shellWrites("nbdev_readme", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("nbdev_export", "/repo")).toEqual([]);
    expect(shellWrites("nbdev_docs", "/repo")).toEqual([]);
    expect(shellWrites("nbdev_test", "/repo")).toEqual([]);
    expect(shellWrites("nbstripout gen/notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nbstripout --keep-output gen/a.ipynb gen/b.ipynb", "/repo")).toEqual(["/repo/gen/a.ipynb","/repo/gen/b.ipynb"]);
    expect(shellWrites("nbstripout --dry-run gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("nbstripout --verify gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("nbstripout -t gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("nb-clean clean gen/notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nb-clean clean --preserve-cell-outputs gen/a.ipynb gen/b.ipynb", "/repo")).toEqual(["/repo/gen/a.ipynb","/repo/gen/b.ipynb"]);
    expect(shellWrites("nb-clean check gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("nb-clean add-filter", "/repo")).toEqual([]);
    expect(shellWrites("papermill notebook.ipynb gen/out.ipynb", "/repo")).toEqual(["/repo/gen/out.ipynb"]);
    expect(shellWrites("papermill notebook.ipynb gen/out.ipynb -p region eu -k python3", "/repo")).toEqual(["/repo/gen/out.ipynb"]);
    expect(shellWrites("papermill notebook.ipynb gen/out.ipynb --prepare-only", "/repo")).toEqual(["/repo/gen/out.ipynb"]);
    expect(shellWrites("papermill notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("panel convert app.py --to pyodide-worker --out gen/panel", "/repo")).toEqual(["/repo/gen/panel"]);
    expect(shellWrites("panel convert notebook.ipynb --to pyscript --out=gen/panel", "/repo")).toEqual(["/repo/gen/panel"]);
    expect(shellWrites("panel convert app.py --to pyodide-worker", "/repo")).toEqual([]);
    expect(shellWrites("panel serve app.py", "/repo")).toEqual([]);
    expect(shellWrites("observable build", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("observable preview", "/repo")).toEqual([]);
    expect(shellWrites("observable create", "/repo")).toEqual([]);
    expect(shellWrites("observable deploy", "/repo")).toEqual([]);
    expect(shellWrites("dagster project scaffold --name my-project", "/repo")).toEqual(["/repo/my-project"]);
    expect(shellWrites("dagster project from-example --name my-project --example assets", "/repo")).toEqual(["/repo/my-project"]);
    expect(shellWrites("dagster dev", "/repo")).toEqual([]);
    expect(shellWrites("kedro new --name my-project --tools lint,test", "/repo")).toEqual(["/repo/my-project"]);
    expect(shellWrites("kedro new --starter spaceflights --name my-project", "/repo")).toEqual(["/repo/my-project"]);
    expect(shellWrites("kedro run", "/repo")).toEqual([]);
    expect(shellWrites("kedro viz run", "/repo")).toEqual([]);
    expect(shellWrites("dlt init github duckdb", "/repo")).toEqual(["/repo/.dlt/config.toml"]);
    expect(shellWrites("dlt init -l", "/repo")).toEqual([]);
    expect(shellWrites("dlt pipeline info", "/repo")).toEqual([]);
    expect(shellWrites("reflex init --name myapp --template blank", "/repo")).toEqual(["/repo/rxconfig.py"]);
    expect(shellWrites("reflex export", "/repo")).toEqual(["/repo/frontend.zip","/repo/backend.zip"]);
    expect(shellWrites("reflex export --frontend-only", "/repo")).toEqual([]);
    expect(shellWrites("reflex export --no-zip", "/repo")).toEqual([]);
    expect(shellWrites("reflex run --env prod", "/repo")).toEqual([]);
    expect(shellWrites("reflex compile", "/repo")).toEqual([]);
    expect(shellWrites("bokeh json app.py --output gen/app.json", "/repo")).toEqual(["/repo/gen/app.json"]);
    expect(shellWrites("bokeh build --build-dir gen/bokeh", "/repo")).toEqual(["/repo/gen/bokeh"]);
    expect(shellWrites("bokeh json app.py", "/repo")).toEqual([]);
    expect(shellWrites("bokeh serve app.py", "/repo")).toEqual([]);
    expect(shellWrites("bokeh info", "/repo")).toEqual([]);
    expect(shellWrites("lightdash generate-exposures --output gen/exposures.yml", "/repo")).toEqual(["/repo/gen/exposures.yml"]);
    expect(shellWrites("lightdash generate -s orders", "/repo")).toEqual([]);
    expect(shellWrites("lightdash compile --project-dir dbt", "/repo")).toEqual([]);
    expect(shellWrites("lightdash validate", "/repo")).toEqual([]);
    expect(shellWrites("great_expectations init", "/repo")).toEqual(["/repo/great_expectations"]);
    expect(shellWrites("great_expectations checkpoint run my_checkpoint", "/repo")).toEqual([]);
    expect(shellWrites("great_expectations datasource list", "/repo")).toEqual([]);
    expect(shellWrites("nbqa black gen/notebook.ipynb --nbqa-mutate", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nbqa isort gen/notebook.ipynb --nbqa-mutate", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nbqa pyupgrade gen/notebook.ipynb --py36-plus --nbqa-mutate", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("nbqa black gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("nbqa flake8 gen/notebook.ipynb --nbqa-mutate", "/repo")).toEqual([]);
    expect(shellWrites("nbqa mypy gen/notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("ipynb-py-convert notebook.ipynb gen/notebook.py", "/repo")).toEqual(["/repo/gen/notebook.py"]);
    expect(shellWrites("ipynb-py-convert notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 papermill notebook.ipynb gen/out.ipynb", "/repo")).toEqual(["/repo/gen/out.ipynb"]);
    expect(shellWrites("sudo nbstripout gen/notebook.ipynb", "/repo")).toEqual(["/repo/gen/notebook.ipynb"]);
    expect(shellWrites("npx observable build", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("uv run marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual(["/repo/gen/notebook.html"]);
    expect(shellWrites("python -m papermill notebook.ipynb gen/out.ipynb", "/repo")).toEqual(["/repo/gen/out.ipynb"]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/notebook.html"]);
    expect(shellWrites("papermill notebook.ipynb gen/out.ipynb | tee gen/tee.log", "/repo")).toEqual(["/repo/gen/out.ipynb","/repo/gen/tee.log"]);
    expect(shellWrites("nbstripout gen/a.ipynb && nb-clean clean gen/b.ipynb", "/repo")).toEqual(["/repo/gen/a.ipynb","/repo/gen/b.ipynb"]);
    expect(shellWrites("jupyter nbconvert --to html --output gen/notebook.html notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("quarto render notebook.qmd --output gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("jupytext --to py notebook.ipynb -o gen/notebook.py", "/repo")).toEqual([]);
    expect(shellWrites("voila notebook.ipynb", "/repo")).toEqual([]);
    expect(shellWrites("streamlit run app.py", "/repo")).toEqual([]);
    expect(shellWrites("gradio app.py", "/repo")).toEqual([]);
    expect(shellWrites("shiny run app.py", "/repo")).toEqual([]);
    expect(shellWrites("evidence build", "/repo")).toEqual([]);
    expect(shellWrites("rill start", "/repo")).toEqual([]);
    expect(shellWrites("sqlmesh plan", "/repo")).toEqual([]);
    expect(shellWrites("soda scan -d warehouse -c config.yml checks.yml", "/repo")).toEqual([]);
    expect(shellWrites("dataform compile", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf gen/in.md", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --format=png -o gen/scan.png", "/repo")).toEqual([]);
    expect(shellWrites("ansifilter -i session.txt -o gen/session.txt", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("papermill notebook.ipynb gen/*.ipynb", "/repo")).toEqual([]);
  });
});
